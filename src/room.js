import { randomUUID } from 'node:crypto';
import { warn } from './log.js';
import { mediaStats, snapshot } from './stats.js';

const MEDIA_CODECS = [
	{ kind: 'audio', mimeType: 'audio/opus', clockRate: 48000, channels: 2 },
	{ kind: 'video', mimeType: 'video/VP8', clockRate: 90000 },
];

export class RequestError extends Error {
	constructor(code, message) {
		super(message);
		this.code = code;
	}
}

export class Peer {
	id = randomUUID();
	name = '';
	face = 0;
	room = null;
	passwordId = null; // what let them in
	pushEndpoint = null; // their device, if it takes notifications
	joined = false; // visible to others
	closed = false; // socket is gone or access was revoked
	rtpCapabilities = null;
	transports = new Map(); // direction → WebRtcTransport
	producers = new Map(); // source → Producer
	consumers = new Map(); // id → Consumer

	constructor(notify) {
		this.notify = notify;
	}
}

class Room {
	peers = new Set();
	router = null;
	audioLevels = null;
	sharer = null; // whose screen is shown: one at a time

	constructor(name, worker) {
		this.name = name;
		this.ready = this.#open(worker);
	}

	async #open(worker) {
		this.router = await worker.createRouter({ mediaCodecs: MEDIA_CODECS });
		this.audioLevels = await this.router.createAudioLevelObserver({ maxEntries: 4, threshold: -60, interval: 800 });
		this.audioLevels.on('volumes', (volumes) => {
			const speakers = volumes.map(({ producer }) => producer.appData.peerId);
			this.broadcast('activeSpeaker', { peerId: speakers[0], speakers });
		});
		this.audioLevels.on('silence', () => this.broadcast('activeSpeaker', { peerId: null }));
	}

	broadcast(method, data, except) {
		for (const peer of this.peers) {
			if (peer.joined && peer !== except) peer.notify(method, data);
		}
	}

	// Takes the screen before the first await, so two people cannot both get it.
	async addProducer(peer, options) {
		if (options.source !== 'screen') return this.#produce(peer, options);
		if (this.sharer) throw new RequestError('screen_taken', 'Someone else is sharing their screen');
		this.sharer = peer;
		try {
			return await this.#produce(peer, options);
		} catch (error) {
			if (this.sharer === peer) this.sharer = null;
			throw error;
		}
	}

	// Answers whether there was one.
	closeProducer(peer, source) {
		const producer = peer.producers.get(source);
		if (!producer) return false;
		producer.close();
		peer.producers.delete(source);
		if (source === 'screen') this.sharer = null;
		return true;
	}

	async #produce(peer, { kind, rtpParameters, source, paused }) {
		const transport = peer.transports.get('send');
		const producer = await transport.produce({ kind, rtpParameters, paused, appData: { peerId: peer.id, source } });
		if (kind === 'audio') await this.audioLevels.addProducer({ producerId: producer.id }).catch(() => {});
		if (peer.closed) throw new RequestError('not_joined', 'Connection closed');

		// Registering and fanning out in one synchronous step means every listener,
		// whether it became ready before or after, consumes this producer exactly once.
		peer.producers.set(source, producer);
		for (const other of this.peers) {
			if (other !== peer && other.rtpCapabilities) this.consume(other, peer, producer);
		}
		return producer;
	}

	// Called once per listener, after its `ready`.
	consumeExisting(peer) {
		for (const other of this.peers) {
			if (other === peer) continue;
			for (const producer of other.producers.values()) this.consume(peer, other, producer);
		}
	}

	async consume(peer, sender, producer) {
		try {
			const { rtpCapabilities } = peer;
			if (!this.router.canConsume({ producerId: producer.id, rtpCapabilities })) return;
			const consumer = await peer.transports.get('recv').consume({ producerId: producer.id, rtpCapabilities, paused: true });
			if (peer.closed || producer.closed || consumer.closed) return consumer.close();

			peer.consumers.set(consumer.id, consumer);
			consumer.on('producerclose', () => {
				peer.consumers.delete(consumer.id);
				peer.notify('consumerClosed', { consumerId: consumer.id });
			});
			consumer.on('producerpause', () => peer.notify('consumerPaused', { consumerId: consumer.id }));
			consumer.on('producerresume', () => peer.notify('consumerResumed', { consumerId: consumer.id }));
			peer.notify('newConsumer', {
				peerId: sender.id,
				consumerId: consumer.id,
				producerId: producer.id,
				kind: consumer.kind,
				source: producer.appData.source,
				rtpParameters: consumer.rtpParameters,
				paused: consumer.producerPaused,
			});
		} catch (error) {
			// Expected when either side leaves while the consumer is being created.
			if (!peer.closed && !producer.closed) warn('Media subscription failed', { error: error.name });
		}
	}
}

export function createRooms({ worker, maxPeers }) {
	const rooms = new Map();
	const media = mediaStats(worker, rooms);
	const failures = { connection_join_failures_total: 0, connection_transport_failures_total: 0, connection_timeout_total: 0, connection_origin_rejections_total: 0 };

	return {
		stats: async () => ({ ...await media(), ...snapshot(rooms.values()), ...failures }),
		recordConnectionFailure: (name) => { if (Object.hasOwn(failures, name)) failures[name]++; },

		// Names of the people in the call.
		people: (name) => [...(rooms.get(name)?.peers ?? [])].filter((peer) => peer.joined).map((peer) => peer.name),

		// Reserves a place synchronously, so the limits hold while the router is still being created.
		enter(peer, name) {
			let room = rooms.get(name);
			if (!room) {
				room = new Room(name, worker);
				rooms.set(name, room);
			} else if (room.peers.size >= maxPeers) {
				throw new RequestError('room_full', 'This room is full');
			}
			room.peers.add(peer);
			peer.room = room;
			return room;
		},

		leave(peer) {
			const { room } = peer;
			if (!room) return;
			peer.room = null;
			room.peers.delete(peer);
			if (room.sharer === peer) room.sharer = null;
			for (const transport of peer.transports.values()) transport.close();
			peer.transports.clear();
			peer.producers.clear();
			peer.consumers.clear();
			if (peer.joined) room.broadcast('peerLeft', { id: peer.id });
			peer.joined = false;

			if (room.peers.size === 0 && rooms.get(room.name) === room) {
				rooms.delete(room.name);
				const close = () => room.router?.close();
				room.ready.then(close, close);
			}
		},
	};
}
