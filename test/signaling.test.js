import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import WebSocket from 'ws';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { PASSWORD, capabilities, connect, dtlsParameters, join, login, opusParameters, seed, startServer } from './helpers.js';

const from = (ip) => ({ headers: { 'x-forwarded-for': `203.0.113.9, ${ip}` } });
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

describe('signaling', () => {
	let server;
	before(async () => {
		const DATA_DIR = seed('names', 'other', 'hall', 'lock', 'full', 'rush', 'ghost', 'ice', 'media', 'churn', 'ok', 'mute', 'elsewhere', 'screens', 'screens2');
		server = await startServer({ DATA_DIR, MAX_PEERS: '3', TRUST_PROXY: '1', REVISION: 'ABC1234def' });
	});
	after(() => server.stop());

	test('join, peerJoined and peerLeft', async () => {
		const ann = await join(server, ' Hall ', ' Ann ');
		assert.deepEqual(ann.peers, []);
		assert.deepEqual(ann.server, { version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version, revision: 'abc1234def' });
		assert.ok(ann.routerRtpCapabilities.codecs.some((c) => c.mimeType === 'audio/opus'));
		assert.ok(ann.routerRtpCapabilities.codecs.some((c) => c.mimeType === 'video/VP8'));
		const bob = await join(server, 'hall', 'Bob');
		assert.deepEqual(bob.peers, [{ id: ann.peerId, name: 'Ann', face: 0 }]);
		assert.deepEqual(await ann.next('peerJoined'), { id: bob.peerId, name: 'Bob', face: 0, rejoin: false });
		await bob.close();
		assert.deepEqual(await ann.next('peerLeft'), { id: bob.peerId });
		await ann.close();
	});

	test('cameraScore is null without a camera, and only for people in a room', async () => {
		const ann = await join(server, 'hall', 'Ann');
		assert.deepEqual(await ann.ok('cameraScore'), { score: null });
		await ann.ok('createTransport', { direction: 'send' });
		assert.deepEqual(await ann.ok('cameraScore'), { score: null });
		const stranger = await connect(server);
		assert.equal(await stranger.code('cameraScore'), 'not_joined');
	});

	test('rename is validated and tells the others in the room', async () => {
		const stranger = await connect(server);
		assert.equal(await stranger.code('rename', { name: 'x' }), 'not_joined');
		const ann = await join(server, 'names', 'Ann');
		const bob = await join(server, 'names', 'Bob');
		const eve = await join(server, 'other', 'Eve');
		for (const data of [{}, { name: 7 }, { name: '  ' }, { name: 'a'.repeat(21) }, { name: 'a\u0007b' }]) {
			assert.equal(await ann.code('rename', data), 'bad_request', JSON.stringify(data));
		}
		assert.deepEqual(await ann.ok('rename', { name: ' Anna ' }), { name: 'Anna', face: 0 });
		assert.deepEqual(await bob.next('peerRenamed'), { peerId: ann.peerId, name: 'Anna', face: 0 });
		assert.equal(await ann.code('rename', { name: 'Anna', face: 9 }), 'bad_request');
		assert.deepEqual(await ann.ok('rename', { name: 'Anna', face: 8 }), { name: 'Anna', face: 8 });
		assert.deepEqual(await bob.next('peerRenamed'), { peerId: ann.peerId, name: 'Anna', face: 8 });
		assert.deepEqual(bob.notifications, []);
		const cat = await join(server, 'names', 'Cat');
		assert.equal(cat.peers[0].name, 'Anna');
		for (const client of [ann, eve]) assert.ok(client.notifications.every((n) => n.method !== 'peerRenamed'));
		await Promise.all([stranger, ann, bob, eve, cat].map((client) => client.close()));
	});

	test('anyone can mute another person in the room, but not unmute them', async () => {
		const stranger = await connect(server);
		assert.equal(await stranger.code('mutePeer', { peerId: 'x' }), 'not_joined');
		const ann = await join(server, 'mute', 'Ann');
		const bob = await join(server, 'mute', 'Bob');
		const cat = await join(server, 'mute', 'Cat');
		const eve = await join(server, 'elsewhere', 'Eve');
		for (const peerId of [undefined, 7, 'nobody', bob.peerId, eve.peerId]) {
			assert.equal(await bob.code('mutePeer', { peerId }), 'bad_request', String(peerId));
		}
		// Without a mic there is nothing to mute.
		assert.deepEqual(await bob.ok('mutePeer', { peerId: ann.peerId }), {});

		await ann.ok('createTransport', { direction: 'send' });
		await cat.ok('createTransport', { direction: 'recv' });
		await cat.ok('ready', { rtpCapabilities: capabilities });
		const { producerId } = await ann.ok('produce', { kind: 'audio', source: 'mic', paused: false, rtpParameters: opusParameters() });
		const { consumerId } = await cat.next('newConsumer');

		await bob.ok('mutePeer', { peerId: ann.peerId });
		assert.deepEqual(await ann.next('mutedBy'), { peerId: bob.peerId, name: 'Bob' });
		assert.deepEqual(await cat.next('consumerPaused'), { consumerId });
		// Already muted: success, and nobody is told again.
		await cat.ok('mutePeer', { peerId: ann.peerId });
		assert.equal(await bob.code('resumeProducer', { producerId }), 'bad_request');
		await ann.ok('resumeProducer', { producerId });
		assert.deepEqual(await cat.next('consumerResumed'), { consumerId });
		assert.ok(ann.notifications.every((n) => n.method !== 'mutedBy'));
		await Promise.all([stranger, ann, bob, cat, eve].map((client) => client.close()));
	});

	test('one screen share per room, which others can stop', async () => {
		const ann = await join(server, 'screens', 'Ann');
		const bob = await join(server, 'screens', 'Bob');
		const eve = await join(server, 'screens2', 'Eve');
		for (const client of [ann, bob, eve]) await client.ok('createTransport', { direction: 'send' });
		await bob.ok('createTransport', { direction: 'recv' });
		const vp8 = { kind: 'video', mimeType: 'video/VP8', preferredPayloadType: 101, clockRate: 90000 };
		await bob.ok('ready', { rtpCapabilities: { ...capabilities, codecs: [...capabilities.codecs, vp8] } });
		const video = { codecs: [{ mimeType: 'video/VP8', payloadType: 101, clockRate: 90000 }], encodings: [{ ssrc: 33333333 }] };
		const share = (ssrc) => ({ kind: 'video', source: 'screen', paused: false, rtpParameters: { ...video, encodings: [{ ssrc }] } });

		assert.equal(await ann.code('produce', { ...share(1), kind: 'audio', rtpParameters: opusParameters() }), 'bad_request');
		// A failed attempt does not keep the screen.
		assert.equal(await ann.code('produce', { ...share(1), rtpParameters: {} }), 'bad_request');
		// Two at once: one gets it.
		const codes = await Promise.all([ann.code('produce', share(2)), bob.code('produce', share(3))]);
		assert.deepEqual([...codes].sort(), ['screen_taken', undefined]);
		const [sharer, other] = codes[0] ? [bob, ann] : [ann, bob];
		assert.equal(await eve.code('produce', share(4)), undefined, 'another room has its own');
		assert.equal(await eve.code('stopShare', { peerId: sharer.peerId }), 'bad_request');
		assert.equal(await sharer.code('stopShare', { peerId: sharer.peerId }), 'bad_request');

		await other.ok('stopShare', { peerId: sharer.peerId });
		assert.deepEqual(await sharer.next('shareStopped'), { peerId: other.peerId, name: other === ann ? 'Ann' : 'Bob' });
		// Nothing left to stop: success, and nobody is told.
		await other.ok('stopShare', { peerId: sharer.peerId });

		// Free again, and freed by closing the producer and by leaving.
		await wait(100);
		bob.notifications.length = 0;
		const { producerId } = await ann.ok('produce', share(5));
		const consumer = await bob.next('newConsumer');
		assert.equal(consumer.source, 'screen');
		assert.equal(consumer.producerId, producerId);
		const subscription = { consumerId: consumer.consumerId };
		await bob.ok('resumeConsumer', subscription);
		await bob.ok('pauseConsumer', subscription);
		assert.equal(await ann.code('pauseConsumer', subscription), 'bad_request');
		await bob.ok('resumeConsumer', subscription);
		assert.equal(await bob.code('produce', share(6)), 'screen_taken');
		await ann.ok('closeProducer', { producerId });
		assert.deepEqual(await bob.next('consumerClosed'), { consumerId: consumer.consumerId });
		await ann.ok('produce', share(7));
		await ann.close();
		await bob.next('peerLeft');
		await bob.ok('produce', share(8));
		await Promise.all([bob, eve].map((client) => client.close()));
	});

	test('wrong password or unknown room closes, and five lock the address out', async () => {
		const attempt = async (password, ip, room = 'lock') => {
			const client = await connect(server, from(ip));
			const error = await client.code('join', { password, room, name: 'x' });
			if (error) await client.closed;
			else await client.close();
			return error;
		};
		assert.equal(await attempt(PASSWORD, '198.51.100.1', 'no-such-room'), 'bad_password');
		for (const room of ['constructor', 'lock', 'lock', 'lock']) {
			assert.equal(await attempt('wrong-password', '198.51.100.1', room), 'bad_password');
		}
		assert.equal(await attempt(PASSWORD, '198.51.100.1'), 'locked_out');
		assert.equal(await attempt(` ${PASSWORD.toUpperCase()} `, '198.51.100.2'), undefined);
		// Joining and administration are counted separately.
		const admin = await login(server, from('198.51.100.1'));
		await admin.close();
	});

	test('room is full, then free again', async () => {
		const peers = [];
		for (let i = 0; i < 3; i++) peers.push(await join(server, 'full'));
		const extra = await connect(server);
		assert.equal(await extra.code('join', { password: PASSWORD, room: 'full', name: 'x' }), 'room_full');
		await extra.closed;
		await peers[0].close();
		await peers[1].next('peerLeft');
		peers.push(await join(server, 'full'));
		await Promise.all(peers.map((p) => p.close()));
	});

	test('only a returning tab can replace its live socket in a full room', async () => {
		const old = await join(server, 'full');
		const others = [await join(server, 'full'), await join(server, 'full')];
		const data = { password: PASSWORD, room: 'full', name: 'x', rejoin: true };
		const refused = async (resumeToken, password, code) => {
			const client = await connect(server);
			assert.equal(await client.code('join', { ...data, resumeToken, password }), code);
			await client.closed;
		};
		await refused(old.peerId, PASSWORD, 'room_full');
		await refused(old.resumeToken, 'wrong-password', 'bad_password');
		const next = await connect(server);
		const joined = await next.ok('join', { ...data, resumeToken: old.resumeToken });
		await old.closed;
		assert.equal(joined.peers.length, 2);
		assert.notEqual(joined.resumeToken, old.resumeToken);
		await refused(old.resumeToken, PASSWORD, 'room_full');
		await Promise.all([...others, next].map((p) => p.close()));
	});

	test('simultaneous joins respect the room limit', async () => {
		const clients = await Promise.all(Array.from({ length: 6 }, () => connect(server)));
		const results = await Promise.all(clients.map((c) => c.request('join', { password: PASSWORD, room: 'rush', name: 'x' })));
		assert.equal(results.filter((r) => r.ok).length, 3);
		assert.ok(results.filter((r) => !r.ok).every((r) => r.error.code === 'room_full'));
		await Promise.all(clients.map((c) => c.close()));
	});

	test('sockets closing mid-join leak nothing', async () => {
		// Join and vanish immediately, while the router is still being created.
		for (let i = 0; i < 10; i++) {
			const client = await connect(server);
			client.request('join', { password: PASSWORD, room: 'ghost', name: 'x' });
			client.ws.close();
			await client.closed;
		}
		await wait(200);
		const peers = [];
		for (let i = 0; i < 3; i++) peers.push(await join(server, 'ghost'));
		await Promise.all(peers.map((p) => p.close()));
	});

	test('transports: create, connect, restart ICE, ownership', async () => {
		const ann = await join(server, 'ice');
		const eve = await join(server, 'ice');
		const transport = await ann.ok('createTransport', { direction: 'send' });
		assert.ok(transport.id && transport.iceParameters && transport.dtlsParameters.fingerprints.length);
		assert.deepEqual([...new Set(transport.iceCandidates.map((c) => c.protocol))].sort(), ['tcp', 'udp']);
		assert.equal(await ann.code('createTransport', { direction: 'send' }), 'bad_request');

		const transportId = transport.id;
		assert.equal(await eve.code('connectTransport', { transportId, dtlsParameters }), 'bad_request');
		assert.equal(await eve.code('restartIce', { transportId }), 'bad_request');
		assert.equal(await ann.code('connectTransport', { transportId, dtlsParameters: { role: 'nope', fingerprints: [] } }), 'bad_request');
		await ann.ok('connectTransport', { transportId, dtlsParameters });
		assert.equal(await ann.code('connectTransport', { transportId, dtlsParameters }), 'bad_request');
		assert.ok((await ann.ok('restartIce', { transportId })).iceParameters.usernameFragment);
		await Promise.all([ann.close(), eve.close()]);
	});

	test('produce and consume', async () => {
		const ann = await join(server, 'media', 'Ann');
		const bob = await join(server, 'media', 'Bob');
		await ann.ok('createTransport', { direction: 'send' });
		assert.equal(await bob.code('ready', { rtpCapabilities: capabilities }), 'bad_request');
		await bob.ok('createTransport', { direction: 'recv' });
		const produce = { kind: 'audio', source: 'mic', paused: false, rtpParameters: opusParameters() };
		assert.equal(await bob.code('produce', produce), 'bad_request');
		const { producerId } = await ann.ok('produce', produce);
		assert.equal(await ann.code('produce', produce), 'bad_request');

		// Existing producer is delivered after `ready`.
		await bob.ok('ready', { rtpCapabilities: capabilities });
		const consumer = await bob.next('newConsumer');
		assert.equal(consumer.peerId, ann.peerId);
		assert.equal(consumer.producerId, producerId);
		assert.equal(consumer.kind, 'audio');
		assert.equal(consumer.source, 'mic');
		assert.equal(consumer.paused, false);
		assert.ok(consumer.rtpParameters.codecs.length);
		const { consumerId } = consumer;

		await bob.ok('resumeConsumer', { consumerId });
		await bob.ok('pauseConsumer', { consumerId });
		await bob.ok('resumeConsumer', { consumerId });
		assert.equal(await ann.code('pauseConsumer', { consumerId }), 'bad_request');
		assert.equal(await ann.code('resumeConsumer', { consumerId }), 'bad_request');
		for (const method of ['pauseProducer', 'resumeProducer', 'closeProducer']) {
			assert.equal(await bob.code(method, { producerId }), 'bad_request', method);
		}
		await ann.ok('pauseProducer', { producerId });
		assert.deepEqual(await bob.next('consumerPaused'), { consumerId });
		await ann.ok('resumeProducer', { producerId });
		assert.deepEqual(await bob.next('consumerResumed'), { consumerId });
		await ann.ok('closeProducer', { producerId });
		assert.deepEqual(await bob.next('consumerClosed'), { consumerId });

		// New producer is delivered to an already ready listener; leaving closes it.
		await ann.ok('produce', { ...produce, paused: true, rtpParameters: opusParameters(22222222) });
		const second = await bob.next('newConsumer');
		assert.equal(second.paused, true);
		await ann.close();
		assert.deepEqual(await bob.next('consumerClosed'), { consumerId: second.consumerId });
		assert.equal(bob.notifications.filter((n) => n.method === 'newConsumer').length, 0);
		await bob.close();
	});

	test('leaving while consumers are being created is harmless', async () => {
		const ann = await join(server, 'churn');
		await ann.ok('createTransport', { direction: 'send' });
		await ann.ok('produce', { kind: 'audio', source: 'mic', paused: false, rtpParameters: opusParameters() });
		for (let i = 0; i < 10; i++) {
			const bob = await join(server, 'churn');
			bob.request('createTransport', { direction: 'recv' });
			bob.request('ready', { rtpCapabilities: capabilities });
			if (i % 2) await wait(i);
			await bob.close();
		}
		const bob = await join(server, 'churn');
		assert.equal(bob.peers.length, 1);
		await Promise.all([ann.close(), bob.close()]);
		assert.equal(server.child.exitCode, null);
	});

	test('invalid requests get errors and never leak details', async () => {
		const client = await connect(server);
		assert.equal(await client.code('createTransport', { direction: 'send' }), 'not_joined');
		for (const data of [
			{},
			{ password: PASSWORD, room: 'bad room!', name: 'x' },
			{ password: PASSWORD, room: 'a'.repeat(33), name: 'x' },
			{ password: PASSWORD, room: 'ok', name: '   ' },
			{ password: PASSWORD, room: 'ok', name: 'a'.repeat(21) },
			{ password: PASSWORD, room: 'ok', name: 'a\u0007b' },
			{ password: 12345678, room: 'ok', name: 'x' },
			[],
			null,
		]) {
			assert.equal(await client.code('join', data), 'bad_request', JSON.stringify(data));
		}
		for (const method of ['nope', 'toString', '__proto__', 'constructor', 7]) {
			assert.equal(await client.code(method, {}), 'bad_request', String(method));
		}
		await client.ok('join', { password: PASSWORD, room: 'ok', name: 'x' });
		assert.equal(await client.code('join', { password: PASSWORD, room: 'ok', name: 'x' }), 'bad_request');
		assert.equal(await client.code('createTransport', { direction: 'up' }), 'bad_request');
		await client.ok('createTransport', { direction: 'send' });
		await client.ok('createTransport', { direction: 'recv' });
		assert.equal(await client.code('ready', { rtpCapabilities: 'x' }), 'bad_request');
		const produce = { kind: 'audio', source: 'mic', paused: false };
		assert.equal(await client.code('produce', { ...produce, source: 'cam', rtpParameters: opusParameters() }), 'bad_request');
		for (const rtpParameters of [null, {}, { codecs: 'x' }, { codecs: [{ mimeType: 'audio/PCMU' }] }]) {
			const response = await client.request('produce', { ...produce, rtpParameters });
			assert.equal(response.error.code, 'bad_request', JSON.stringify(rtpParameters));
			assert.match(response.error.message, /^(Invalid request|Invalid parameters)$/);
		}
		await client.close();
	});

	test('garbage and oversized frames close the socket', async () => {
		for (const frame of ['not json', '"text"', '{"method":"join"}', Buffer.from('{"id":1}'), 'x'.repeat(70_000)]) {
			const client = await connect(server);
			client.ws.send(frame);
			await client.closed;
		}
		assert.equal((await fetch(`${server.url}/healthz`)).status, 200);
	});

	test('origin must match host, and only /ws upgrades', async () => {
		const status = async (path, origin) => {
			const ws = new WebSocket(`ws://127.0.0.1:${server.port}${path}`, origin ? { origin } : {});
			const result = await Promise.race([
				once(ws, 'open').then(() => 101),
				once(ws, 'unexpected-response').then(([, res]) => res.statusCode),
			]);
			ws.on('error', () => {});
			ws.terminate();
			return result;
		};
		assert.equal(await status('/ws', `http://127.0.0.1:${server.port}`), 101);
		assert.equal(await status('/ws', 'https://evil.example'), 403);
		assert.equal(await status('/ws', 'null'), 403);
		assert.equal(await status('/other'), 404);
	});

	test('a socket that never authenticates is closed after 10 s, an admin is not', async () => {
		const admin = await login(server);
		const client = await connect(server);
		const started = Date.now();
		await client.closed;
		assert.ok(Date.now() - started >= 9000);
		await wait(200);
		await admin.ok('adminRooms');
		await admin.close();
	});
});

describe('process', () => {
	test('refuses to start without an admin password', async () => {
		await assert.rejects(startServer({ ADMIN_PASSWORD: 'too-short' }), /ADMIN_PASSWORD/);
	});

	test('SIGTERM and SIGINT shut down cleanly', async () => {
		for (const signal of ['SIGTERM', 'SIGINT']) {
			const server = await startServer({ DATA_DIR: seed('bye') });
			const client = await join(server, 'bye');
			server.child.kill(signal);
			assert.equal(await server.exited, 0);
			assert.equal(await client.closed, 1001);
		}
	});

	test('exits non-zero when the mediasoup worker dies', { skip: process.platform === 'win32' }, async () => {
		const server = await startServer();
		const { execFileSync } = await import('node:child_process');
		const [pid] = execFileSync('pgrep', ['-P', String(server.child.pid)]).toString().trim().split('\n');
		process.kill(Number(pid), 'SIGKILL');
		assert.equal(await server.exited, 1);
	});
});
