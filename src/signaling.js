import { randomUUID, timingSafeEqual } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { warn } from './log.js';
import { Peer, RequestError } from './room.js';
import { digest, roomName } from './store.js';

const MAX_PAYLOAD = 64 * 1024;
const MAX_QUEUED = 100;
const JOIN_TIMEOUT = 10_000;
const PING_INTERVAL = 20_000;
const MAX_FAILURES = 5;
const LOCKOUT = 60_000;
const REVOKED = 4001;
const FATAL = new Set(['bad_password', 'locked_out', 'room_full']);

const invalid = (message = 'Invalid request') => new RequestError('bad_request', message);
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

function personName(value) {
	const name = typeof value === 'string' ? value.trim() : '';
	if (!name || [...name].length > 20 || /\p{Cc}/u.test(name)) throw invalid('Invalid name');
	return name;
}

function originAllowed(req) {
	const { origin, host } = req.headers;
	if (origin === undefined) return true;
	try {
		return new URL(origin).host === host?.toLowerCase();
	} catch {
		return false;
	}
}

// Locks an address out for a while after repeated wrong passwords.
// Which of the nine faces drawn from their name a person picked.
function personFace(value = 0) {
	if (!Number.isInteger(value) || value < 0 || value > 8) throw invalid('Invalid face');
	return value;
}

function createLockout() {
	const failures = new Map(); // ip → { count, expires }

	return {
		// Returns what check() found; a falsy result counts as a failure.
		attempt(ip, check) {
			let entry = failures.get(ip);
			if (entry && entry.expires <= Date.now()) entry = undefined;
			if (entry?.count >= MAX_FAILURES) throw new RequestError('locked_out', 'Too many wrong passwords, wait a minute');
			const result = check();
			if (result) {
				failures.delete(ip);
				return result;
			}
			failures.set(ip, { count: (entry?.count ?? 0) + 1, expires: Date.now() + LOCKOUT });
			throw new RequestError('bad_password', 'Wrong password');
		},

		prune() {
			for (const [ip, { expires }] of failures) {
				if (expires <= Date.now()) failures.delete(ip);
			}
		},
	};
}

export function attachSignaling(server, { rooms, store, push, webRtcServer, adminPassword, trustProxy, build }) {
	const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_PAYLOAD });
	const expected = digest(adminPassword);
	const joinLockout = createLockout();
	const adminLockout = createLockout();

	// Someone else who is in the caller's room.
	function otherPerson(peer, peerId) {
		const other = [...peer.room.peers].find((p) => p.joined && p.id === peerId);
		if (!other || other === peer) throw invalid('Unknown person');
		return other;
	}

	function ownTransport(peer, transportId) {
		for (const transport of peer.transports.values()) {
			if (transport.id === transportId) return transport;
		}
		throw invalid('Unknown transport');
	}

	function ownProducer(peer, producerId) {
		for (const [source, producer] of peer.producers) {
			if (producer.id === producerId) return [source, producer];
		}
		throw invalid('Unknown producer');
	}

	// Each handler calls reply() itself, so it controls what is sent before and after the response.
	const handlers = {
		async join(peer, { password, room: requested, name, face, rejoin, resumeToken, pushEndpoint }, reply, session) {
			if (peer.room || session.admin) throw invalid('Already joined');
			if (typeof password !== 'string') throw invalid();
			const slug = roomName(requested);
			const displayName = personName(name);
			const picked = personFace(face);
			// No await between the check and enter(), so revoke() cannot miss this peer.
			const passwordId = joinLockout.attempt(session.ip, () => store.match(slug, password));

			// A broken connection can still occupy the last seat until the heartbeat expires.
			if (rejoin === true && typeof resumeToken === 'string') {
				for (const ws of wss.clients) {
					const old = ws.peer;
					if (old.resumeToken !== resumeToken || old.room?.name !== slug || old.passwordId !== passwordId) continue;
					old.closed = true;
					leave(old);
					ws.terminate();
					break;
				}
			}
			peer.resumeToken = randomUUID();
			peer.name = displayName;
			peer.face = picked;
			peer.pushEndpoint = typeof pushEndpoint === 'string' ? pushEndpoint : null;
			const room = rooms.enter(peer, slug);
			peer.passwordId = passwordId;
			try {
				await room.ready;
			} catch (error) {
				leave(peer);
				throw error;
			}
			if (peer.closed) return;

			const others = [...room.peers].filter((other) => other.joined).map(({ id, name, face }) => ({ id, name, face }));
			session.authenticated();
			reply({ peerId: peer.id, resumeToken: peer.resumeToken, routerRtpCapabilities: room.router.rtpCapabilities, peers: others, pushKey: push.publicKey, server: build });
			peer.joined = true;
			markActive(slug);
			room.broadcast('peerJoined', { id: peer.id, name: peer.name, face: peer.face, rejoin: rejoin === true }, peer);
			// Not awaited: a slow push service must not hold up this socket.
			if (rejoin !== true) push.notify(slug, peer.name, new Set([...room.peers].map((other) => other.pushEndpoint)));
		},

		async rename(peer, { name, face }, reply) {
			// Both checked before either is stored.
			[peer.name, peer.face] = [personName(name), personFace(face)];
			const profile = { name: peer.name, face: peer.face };
			peer.room.broadcast('peerRenamed', { peerId: peer.id, ...profile }, peer);
			reply(profile);
		},

		// Anyone may silence anyone in their room; only the person themselves can unmute.
		async mutePeer(peer, { peerId }, reply) {
			const target = otherPerson(peer, peerId);
			const mic = target.producers.get('mic');
			if (mic && !mic.paused) {
				await mic.pause();
				target.notify('mutedBy', { peerId: peer.id, name: peer.name });
			}
			reply();
		},

		async stopShare(peer, { peerId }, reply) {
			const target = otherPerson(peer, peerId);
			if (peer.room.closeProducer(target, 'screen')) target.notify('shareStopped', { peerId: peer.id, name: peer.name });
			reply();
		},

		async subscribe(peer, { subscription }, reply) {
			peer.pushEndpoint = push.subscribe(peer.room.name, peer.passwordId, subscription);
			reply();
		},

		async unsubscribe(peer, { endpoint }, reply) {
			push.unsubscribe(peer.room.name, endpoint);
			reply();
		},

		async createTransport(peer, { direction }, reply) {
			if (direction !== 'send' && direction !== 'recv') throw invalid();
			if (peer.transports.has(direction)) throw invalid('Transport already exists');
			const transport = await peer.room.router.createWebRtcTransport({
				webRtcServer,
				enableUdp: true,
				enableTcp: true,
				preferUdp: true,
			});
			if (peer.closed) return transport.close();
			peer.transports.set(direction, transport);
			const { id, iceParameters, iceCandidates, dtlsParameters } = transport;
			reply({ id, iceParameters, iceCandidates, dtlsParameters });
		},

		async connectTransport(peer, { transportId, dtlsParameters }, reply) {
			const transport = ownTransport(peer, transportId);
			if (transport.appData.connected) throw invalid('Transport already connected');
			if (!isObject(dtlsParameters) || !Array.isArray(dtlsParameters.fingerprints)) throw invalid();
			await transport.connect({ dtlsParameters });
			transport.appData.connected = true;
			reply();
		},

		async ready(peer, { rtpCapabilities }, reply) {
			if (!peer.transports.has('recv')) throw invalid('Create the recv transport first');
			if (peer.rtpCapabilities) throw invalid('Already ready');
			if (!isObject(rtpCapabilities) || !Array.isArray(rtpCapabilities.codecs)) throw invalid();
			reply();
			peer.rtpCapabilities = rtpCapabilities;
			peer.room.consumeExisting(peer);
		},

		async produce(peer, { kind, rtpParameters, source, paused }, reply) {
			const expectedKind = source === 'mic' ? 'audio' : source === 'cam' || source === 'screen' ? 'video' : null;
			if (!expectedKind || kind !== expectedKind) throw invalid();
			if (!isObject(rtpParameters) || typeof paused !== 'boolean') throw invalid();
			if (!peer.transports.has('send')) throw invalid('Create the send transport first');
			if (peer.producers.has(source)) throw invalid('Already producing');
			const producer = await peer.room.addProducer(peer, { kind, rtpParameters, source, paused });
			reply({ producerId: producer.id });
		},

		async pauseProducer(peer, { producerId }, reply) {
			await ownProducer(peer, producerId)[1].pause();
			reply();
		},

		async resumeProducer(peer, { producerId }, reply) {
			await ownProducer(peer, producerId)[1].resume();
			reply();
		},

		async closeProducer(peer, { producerId }, reply) {
			peer.room.closeProducer(peer, ownProducer(peer, producerId)[0]);
			reply();
		},

		async pauseConsumer(peer, { consumerId }, reply) {
			const consumer = peer.consumers.get(consumerId);
			if (!consumer) throw invalid('Unknown consumer');
			await consumer.pause();
			reply();
		},

		async resumeConsumer(peer, { consumerId, low }, reply) {
			const consumer = peer.consumers.get(consumerId);
			if (!consumer) throw invalid('Unknown consumer');
			if (consumer.type === 'simulcast') await consumer.setPreferredLayers({ spatialLayer: low === true ? 0 : 1 });
			await consumer.resume();
			reply();
		},

		// How well the server receives this person's camera, from 0 to 10 (10: nothing lost), or null when it is
		// not sending one. Browsers that cannot estimate their own upload use it to tell a weak connection.
		async cameraScore(peer, _data, reply) {
			const streams = (await peer.producers.get('cam')?.getStats().catch(() => [])) ?? [];
			reply({ score: streams.length ? Math.min(...streams.map((stream) => stream.score)) : null });
		},

		async restartIce(peer, { transportId }, reply) {
			reply({ iceParameters: await ownTransport(peer, transportId).restartIce() });
		},
	};

	const adminRooms = async (reply) => reply({
		stats: await rooms.stats(),
		rooms: store.list().map(({ name, passwords, lastActive }) => ({ name, people: rooms.people(name), lastActive, passwords })),
	});

	// Only a write to disk: a failure must not stop anyone joining or leaving.
	function markActive(name) {
		try {
			store.markActive(name);
		} catch (error) {
			warn('Could not save room activity', { error: error.code ?? error.name });
		}
	}

	// Leaving a call counts as the room's last use.
	function leave(peer) {
		const name = peer.joined && peer.room?.name;
		rooms.leave(peer);
		if (name) markActive(name);
	}

	// Removes everyone whose password no longer exists. Marking the peer closed
	// makes requests still in flight drop whatever they were creating.
	function revoke() {
		for (const ws of wss.clients) {
			const { peer } = ws;
			if (!peer.room || store.has(peer.room.name, peer.passwordId)) continue;
			peer.closed = true;
			leave(peer);
			ws.close(REVOKED, 'access revoked');
		}
		push.prune(store.has);
	}

	// Available after adminLogin.
	const adminHandlers = {
		adminRooms(data, reply) {
			return adminRooms(reply);
		},
		suggest(data, reply) {
			reply(store.suggest());
		},
		createRoom({ room, password }, reply) {
			store.createRoom(room, password);
			return adminRooms(reply);
		},
		deleteRoom({ room }, reply) {
			store.deleteRoom(room);
			revoke();
			return adminRooms(reply);
		},
		addPassword({ room, label, password }, reply) {
			store.addPassword(room, label, password);
			return adminRooms(reply);
		},
		removePassword({ room, passwordId }, reply) {
			store.removePassword(room, passwordId);
			revoke();
			return adminRooms(reply);
		},
	};

	function adminLogin(peer, { password }, reply, session) {
		if (peer.room || session.admin) throw invalid('Already joined');
		if (typeof password !== 'string') throw invalid();
		adminLockout.attempt(session.ip, () => timingSafeEqual(digest(password), expected));
		session.admin = true;
		session.authenticated();
		return adminRooms(reply);
	}

	function dispatch(peer, method, data, reply, session) {
		if (typeof method !== 'string' || !isObject(data)) throw invalid();
		if (method === 'adminLogin') return adminLogin(peer, data, reply, session);
		if (Object.hasOwn(adminHandlers, method)) {
			if (!session.admin) throw new RequestError('not_joined', 'Log in first');
			return adminHandlers[method](data, reply);
		}
		if (!Object.hasOwn(handlers, method)) throw invalid();
		if (method !== 'join' && !peer.joined) throw new RequestError('not_joined', 'Join a room first');
		return handlers[method](peer, data, reply, session);
	}

	function onConnection(ws, req) {
		const forwarded = trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim();
		const ip = forwarded || req.socket.remoteAddress;
		const send = (message) => {
			if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
		};
		const peer = new Peer((method, data) => send({ method, data }));
		ws.peer = peer;
		const joinTimer = setTimeout(() => { rooms.recordConnectionFailure('connection_timeout_total'); ws.terminate(); }, JOIN_TIMEOUT);
		const session = { ip, admin: false, authenticated: () => clearTimeout(joinTimer) };
		let queue = Promise.resolve();
		let queued = 0;
		let rejected = false;

		async function handle({ id, method, data }) {
			if (peer.closed || rejected) return;
			const reply = (result = {}) => send({ id, ok: true, data: result });
			try {
				await dispatch(peer, method, data, reply, session);
			} catch (error) {
				if (peer.closed) return;
				if (method === 'join') rooms.recordConnectionFailure('connection_join_failures_total');
				if (method === 'createTransport' || method === 'connectTransport') rooms.recordConnectionFailure('connection_transport_failures_total');
				let { code, message } = error;
				if (!(error instanceof RequestError)) {
					// mediasoup rejects malformed client parameters with these two.
					const badInput = error.name === 'TypeError' || error.name === 'UnsupportedError';
					if (!badInput) warn('Signaling failed', { method, error: error.name });
					code = badInput ? 'bad_request' : 'internal';
					message = badInput ? 'Invalid parameters' : 'Something went wrong';
				}
				send({ id, ok: false, error: { code, message } });
				if (FATAL.has(code)) {
					rejected = true;
					ws.close(1008, code);
				}
			}
		}

		ws.isAlive = true;
		ws.on('pong', () => (ws.isAlive = true));
		ws.on('error', () => ws.terminate());

		ws.on('message', (raw, isBinary) => {
			let message;
			try {
				if (!isBinary) message = JSON.parse(raw);
			} catch {
				// handled below
			}
			// Without a usable id there is nothing to respond to.
			if (!isObject(message) || !Number.isSafeInteger(message.id)) return ws.close(1008, 'bad message');
			if (queued >= MAX_QUEUED) return ws.terminate();
			queued++;
			// One request at a time per socket, so handlers never race against each other.
			queue = queue.then(() => handle(message)).finally(() => queued--);
		});

		ws.on('close', () => {
			clearTimeout(joinTimer);
			peer.closed = true;
			leave(peer);
		});
	}

	server.on('upgrade', (req, socket, head) => {
		socket.on('error', () => socket.destroy());
		const status = req.url.split('?', 1)[0] !== '/ws' ? '404 Not Found' : originAllowed(req) ? null : '403 Forbidden';
		if (status === '403 Forbidden') rooms.recordConnectionFailure('connection_origin_rejections_total');
		if (status) return socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
		wss.handleUpgrade(req, socket, head, (ws) => onConnection(ws, req));
	});

	const heartbeat = setInterval(() => {
		for (const ws of wss.clients) {
			if (!ws.isAlive) {
				ws.terminate();
				continue;
			}
			ws.isAlive = false;
			ws.ping();
		}
		joinLockout.prune();
		adminLockout.prune();
	}, PING_INTERVAL);

	return {
		close() {
			clearInterval(heartbeat);
			for (const ws of wss.clients) ws.close(1001, 'server shutting down');
		},
	};
}
