import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join as joinPath } from 'node:path';
import { after, before, describe, mock, test } from 'node:test';
import * as mediasoup from 'mediasoup';
import { loadConfig } from '../src/config.js';
import { createPush } from '../src/push.js';
import { createRooms } from '../src/room.js';
import { attachSignaling } from '../src/signaling.js';
import { createStore } from '../src/store.js';
import { ADMIN, PASSWORD, connect, dataDir, login, seed } from './helpers.js';

const endpoint = (id) => `https://fcm.googleapis.com/fcm/send/${id}`;
function subscription(id) {
	const keys = createECDH('prime256v1');
	return {
		endpoint: endpoint(id),
		keys: { p256dh: keys.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') },
	};
}
const settle = () => new Promise((resolve) => setImmediate(resolve));
const saved = (dir) => JSON.parse(readFileSync(joinPath(dir, 'push.json'), 'utf8'));

describe('notifications', () => {
	let worker, server, dir, port, signaling;
	const sent = [];
	let answer = async () => {};

	before(async () => {
		worker = await mediasoup.createWorker();
		dir = seed('hall', 'den', 'full');
		const push = createPush({
			dir,
			subject: 'https://talk.example.com',
			send: (to, payload, options) => {
				sent.push({ to, payload: JSON.parse(payload), options });
				return answer(to);
			},
		});
		server = http.createServer().listen(0, '127.0.0.1');
		await once(server, 'listening');
		port = server.address().port;
		signaling = attachSignaling(server, {
			rooms: createRooms({ worker, maxPeers: 8 }),
			store: createStore(dir),
			push,
			adminPassword: ADMIN,
		});
	});
	after(() => {
		signaling.close();
		server.close();
		worker.close();
	});

	async function enter(room, name, data = {}) {
		const client = await connect({ port });
		Object.assign(client, await client.ok('join', { password: PASSWORD, room, name, ...data }));
		// Joining is processed in order, so this waits until the join has notified.
		await client.code('nope');
		return client;
	}
	const told = () => sent.splice(0).map(({ to }) => to.endpoint.split('/').at(-1)).sort();

	test('subscribe needs a joined socket and a known push service', async () => {
		const stranger = await connect({ port });
		assert.equal(await stranger.code('subscribe', { subscription: subscription('x') }), 'not_joined');
		assert.equal(await stranger.code('unsubscribe', { endpoint: endpoint('x') }), 'not_joined');

		const kid = await enter('den', 'Kid');
		const good = subscription('x');
		for (const url of [
			'http://fcm.googleapis.com/a',
			'https://fcm.googleapis.com:8443/a',
			'https://user@fcm.googleapis.com/a',
			'https://fcm.googleapis.com.evil.example/a',
			'https://push.apple.com.evil.example/a',
			'https://evilpush.apple.com/a',
			'https://127.0.0.1/a',
			`https://fcm.googleapis.com/${'a'.repeat(1000)}`,
			'nonsense',
			7,
		]) {
			assert.equal(await kid.code('subscribe', { subscription: { ...good, endpoint: url } }), 'bad_request', String(url));
		}
		for (const keys of [undefined, {}, { ...good.keys, auth: 'short' }, { ...good.keys, p256dh: 5 }]) {
			assert.equal(await kid.code('subscribe', { subscription: { ...good, keys } }), 'bad_request');
		}
		assert.equal(await kid.code('subscribe', {}), 'bad_request');
		assert.equal(await kid.code('unsubscribe', {}), 'bad_request');
		for (const url of ['https://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/a', 'https://db5.notify.windows.com/?t=a']) {
			await kid.ok('subscribe', { subscription: { ...good, endpoint: url } });
			await kid.ok('unsubscribe', { endpoint: url });
		}
		assert.deepEqual(saved(dir).subscriptions, []);
		await kid.close();
	});

	test('a join tells absent devices, once per name in 5 minutes', async () => {
		const phone = subscription('phone');
		const tablet = subscription('tablet');
		const setup = await enter('hall', 'Setup', { rejoin: true });
		assert.match(setup.pushKey, /^[\w-]{87}$/);
		await setup.ok('subscribe', { subscription: phone });
		await setup.ok('subscribe', { subscription: phone });
		await setup.ok('subscribe', { subscription: tablet });
		assert.equal(saved(dir).subscriptions.length, 2);
		if (process.platform !== 'win32') assert.equal(statSync(joinPath(dir, 'push.json')).mode & 0o777, 0o600);
		await setup.close();

		const ann = await enter('hall', 'Ann');
		await enter('hall', 'Ann', { rejoin: true });
		const [first] = sent;
		assert.deepEqual(first.payload, { room: 'hall', name: 'Ann' });
		assert.equal(first.options.vapidDetails.publicKey, ann.pushKey);
		assert.equal(first.options.timeout, 10_000);
		assert.deepEqual(told(), ['phone', 'tablet']);

		await enter('hall', 'Ann');
		await enter('hall', 'Back', { rejoin: true });
		await enter('den', 'Ann');
		await ann.ok('rename', { name: 'Annie' });
		assert.deepEqual(told(), []);

		// The phone is in the room, by either way of saying so.
		await enter('hall', 'Bob', { pushEndpoint: phone.endpoint });
		assert.deepEqual(told(), ['tablet']);
		await ann.ok('subscribe', { subscription: tablet });
		await enter('hall', 'Cat');
		assert.deepEqual(told(), []);

		mock.timers.enable({ apis: ['Date'], now: Date.now() + 5 * 60_000 });
		const later = await enter('hall', 'Ann');
		mock.timers.reset();
		assert.deepEqual(told(), []); // both devices are still in the room
		signaling.close();
		await later.closed;
	});

	test('a hanging or failing push service does not hold up joins; gone devices are dropped', async () => {
		const setup = await enter('den', 'Setup', { rejoin: true });
		for (const id of ['gone', 'missing', 'broken', 'slow']) await setup.ok('subscribe', { subscription: subscription(id) });
		await setup.close();
		answer = async ({ endpoint: url }) => {
			const id = url.split('/').at(-1);
			if (id === 'slow') return new Promise(() => {});
			throw Object.assign(new Error(url), { statusCode: { gone: 410, missing: 404, broken: 500 }[id] });
		};
		const warn = mock.method(console, 'warn', () => {});
		const dee = await enter('den', 'Dee');
		await settle();
		warn.mock.restore();
		assert.deepEqual(told(), ['broken', 'gone', 'missing', 'slow']);
		assert.deepEqual(saved(dir).subscriptions.filter((s) => s.room === 'den').map((s) => s.endpoint), [endpoint('broken'), endpoint('slow')]);
		const logs = warn.mock.calls.map((call) => JSON.parse(call.arguments[0]));
		assert.ok(logs.some((log) => log.level === 'warn' && log.status === 500));
		assert.ok(!JSON.stringify(logs).includes('/fcm/'));
		answer = async () => {};
		await dee.close();
	});

	test('a room takes 50 devices', async () => {
		const kid = await enter('full', 'Kid');
		for (let i = 0; i < 50; i++) await kid.ok('subscribe', { subscription: subscription(`n${i}`) });
		assert.equal(await kid.code('subscribe', { subscription: subscription('over') }), 'limit');
		await kid.ok('subscribe', { subscription: subscription('n0') });
		await kid.close();
	});

	test('subscriptions go with their password or room', async () => {
		const admin = await login({ port });
		const { rooms } = await admin.ok('addPassword', { room: 'hall', label: 'Friends', password: 'friends-password' });
		const { id } = rooms.find((r) => r.name === 'hall').passwords.at(-1);
		const friend = await enter('hall', 'Friend', { password: 'friends-password', rejoin: true });
		await friend.ok('subscribe', { subscription: subscription('friend') });
		const count = (room) => saved(dir).subscriptions.filter((s) => s.room === room).length;
		assert.equal(count('hall'), 3);
		await admin.ok('removePassword', { room: 'hall', passwordId: id });
		assert.equal(count('hall'), 2);
		await admin.ok('deleteRoom', { room: 'hall' });
		assert.equal(count('hall'), 0);
		assert.equal(count('full'), 50);
		await admin.close();
	});
});

test('keys and subscriptions survive a restart; a damaged file is refused', () => {
	const dir = dataDir();
	const options = { dir, subject: 'https://talk.example.com' };
	const first = createPush(options);
	first.subscribe('hall', 'id', subscription('a'));
	const before = saved(dir);
	assert.equal(createPush(options).publicKey, first.publicKey);
	assert.deepEqual(saved(dir), before);

	writeFileSync(joinPath(dir, 'push.json'), '{"vapid":{"privateKey":"secret"');
	assert.throws(() => createPush(options), (error) => /push\.json is damaged/.test(error.message) && !error.message.includes('secret'));
});

test('the push subject is a public URL', () => {
	const subject = (env) => loadConfig({ ADMIN_PASSWORD: ADMIN, ...env }).pushSubject;
	assert.equal(subject({ ANNOUNCED_ADDRESS: 'talk.example.com' }), 'https://talk.example.com');
	assert.equal(subject({ PUSH_SUBJECT: 'mailto:a@example.com' }), 'mailto:a@example.com');
	for (const ANNOUNCED_ADDRESS of [undefined, '203.0.113.5', '2001:db8::1', 'localhost', 'talk.localhost', 'nas']) {
		assert.equal(subject({ ANNOUNCED_ADDRESS }), 'https://github.com/kasparsd/talk', String(ANNOUNCED_ADDRESS));
	}
	assert.throws(() => subject({ PUSH_SUBJECT: 'a@example.com' }), /PUSH_SUBJECT/);
});
