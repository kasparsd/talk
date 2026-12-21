import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join as joinPath } from 'node:path';
import { after, before, describe, test } from 'node:test';
import {
	ADMIN,
	PASSWORD,
	capabilities,
	connect,
	dataDir,
	join,
	login,
	opusParameters,
	seed,
	startServer,
} from './helpers.js';

const from = (ip) => ({ headers: { 'x-forwarded-for': ip } });
const room = (rooms, name) => rooms.find((entry) => entry.name === name);
const mic = { kind: 'audio', source: 'mic', paused: false, rtpParameters: opusParameters() };

// Creates a room and returns its passwords: the default one, then one per label.
async function create(admin, name, ...labels) {
	let { rooms } = await admin.ok('createRoom', { room: name });
	for (const label of labels) ({ rooms } = await admin.ok('addPassword', { room: name, label }));
	return room(rooms, name).passwords;
}

describe('administration', () => {
	let server, admin;
	before(async () => {
		server = await startServer({ TRUST_PROXY: '1' });
		admin = await login(server);
	});
	after(() => server.stop());

	test('admin methods need a login, and a socket is never both', async () => {
		const stranger = await connect(server);
		for (const method of ['adminRooms', 'suggest', 'createRoom', 'deleteRoom', 'addPassword', 'removePassword']) {
			assert.equal(await stranger.code(method, { room: 'sneaky', label: 'x' }), 'not_joined', method);
		}
		const [{ password }] = await create(admin, 'both');
		const kid = await join(server, 'both', 'Kid', password);
		assert.equal(await kid.code('createRoom', { room: 'sneaky' }), 'not_joined');
		assert.equal(await kid.code('adminLogin', { password: ADMIN }), 'bad_request');
		assert.equal(await admin.code('join', { password, room: 'both', name: 'x' }), 'bad_request');
		assert.equal(await admin.code('adminLogin', { password: ADMIN }), 'bad_request');
		assert.equal(await admin.code('createTransport', { direction: 'send' }), 'not_joined');
		assert.equal(room((await admin.ok('adminRooms')).rooms, 'sneaky'), undefined);
		await kid.close();
	});

	test('wrong admin password closes, and five lock the address out', async () => {
		const attempt = async (password, ip) => {
			const client = await connect(server, from(ip));
			const error = await client.code('adminLogin', { password });
			if (error) await client.closed;
			else await client.close();
			return error;
		};
		const ip = '198.51.100.7';
		for (const password of [ADMIN.toLowerCase(), ` ${ADMIN}`, '', 'x', 'y']) {
			assert.equal(await attempt(password, ip), 'bad_password');
		}
		assert.equal(await attempt(ADMIN, ip), 'locked_out');
		assert.equal(await attempt(ADMIN, '198.51.100.8'), undefined);
		// Joining is counted separately.
		const client = await connect(server, from(ip));
		assert.equal(await client.code('join', { password: 'wrong-password', room: 'none', name: 'x' }), 'bad_password');

		// A failed login leaves nothing usable behind, even for messages already sent.
		const sneaky = await connect(server, from('198.51.100.9'));
		sneaky.request('adminLogin', { password: 'wrong' });
		sneaky.request('createRoom', { room: 'sneaky' });
		await sneaky.closed;
		assert.equal(room((await admin.ok('adminRooms')).rooms, 'sneaky'), undefined);
	});

	test('rooms and passwords: create, list, validate, delete', async () => {
		let { rooms } = await admin.ok('createRoom', { room: ' Zoo ' });
		assert.equal(await admin.code('createRoom', { room: 'zoo' }), 'exists');
		assert.equal(await admin.code('createRoom', { room: '__proto__' }), 'bad_request');
		assert.equal(await admin.code('createRoom', { room: 7 }), 'bad_request');
		await admin.ok('createRoom', { room: 'constructor' });
		({ rooms } = await admin.ok('adminRooms'));
		const names = rooms.map((entry) => entry.name);
		assert.deepEqual(names, [...names].sort());

		const [family] = room(rooms, 'zoo').passwords;
		assert.equal(family.label, 'Family');
		assert.match(family.password, /^[a-z]+-[a-z]+-[a-z]+-\d\d$/);
		assert.deepEqual(room(rooms, 'zoo').people, []);

		({ rooms } = await admin.ok('addPassword', { room: 'zoo', label: ' Smiths ', password: ' Purple-Hippo ' }));
		const added = room(rooms, 'zoo').passwords[1];
		assert.equal(added.label, 'Smiths');
		assert.equal(added.password, 'purple-hippo');
		assert.equal(await admin.code('addPassword', { room: 'zoo', label: 'x', password: 'PURPLE-HIPPO' }), 'exists');
		for (const data of [
			{ label: '  ' },
			{ label: 'a'.repeat(31) },
			{ label: 'a\nb' },
			{ label: 'x', password: 'short' },
			{ label: 'x', password: 'a'.repeat(65) },
			{ label: 'x', password: 'abcd\u0000efgh' },
			{ label: 'x', password: null },
			{ label: 'x', room: 'nowhere' },
		]) {
			assert.equal(await admin.code('addPassword', { room: 'zoo', ...data }), 'bad_request', JSON.stringify(data));
		}
		assert.equal(await admin.code('removePassword', { room: 'zoo', passwordId: 'nope' }), 'bad_request');
		assert.equal(await admin.code('removePassword', { room: 'constructor', passwordId: family.id }), 'bad_request');
		assert.equal(await admin.code('deleteRoom', { room: 'nowhere' }), 'bad_request');

		for (let i = 2; i < 20; i++) await admin.ok('addPassword', { room: 'zoo', label: `n${i}` });
		assert.equal(await admin.code('addPassword', { room: 'zoo', label: 'over' }), 'limit');
		({ rooms } = await admin.ok('adminRooms'));
		for (let i = rooms.length; i < 50; i++) await admin.ok('createRoom', { room: `filler-${i}` });
		assert.equal(await admin.code('createRoom', { room: 'over' }), 'limit');

		for (const { name } of (await admin.ok('adminRooms')).rooms) await admin.ok('deleteRoom', { room: name });
		assert.deepEqual((await admin.ok('adminRooms')).rooms, []);
	});

	test('suggestions can be used as they are, and createRoom takes a password', async () => {
		const { room: name, password } = await admin.ok('suggest');
		assert.match(name, /^[a-z]+-[a-z]+$/);
		assert.ok(name.length <= 32);
		assert.match(password, /^[a-z]+-[a-z]+-[a-z]+-\d\d$/);
		assert.equal(room((await admin.ok('adminRooms')).rooms, name), undefined);

		const { rooms } = await admin.ok('createRoom', { room: name, password });
		assert.deepEqual(room(rooms, name).passwords.map((entry) => [entry.label, entry.password]), [['Family', password]]);
		assert.notEqual((await admin.ok('suggest')).room, name);

		const custom = await admin.ok('createRoom', { room: 'custom', password: ' Purple-Hippo ' });
		assert.equal(room(custom.rooms, 'custom').passwords[0].password, 'purple-hippo');
		for (const bad of ['short', 'a'.repeat(65), null, 7]) {
			assert.equal(await admin.code('createRoom', { room: 'refused', password: bad }), 'bad_request', String(bad));
		}
		assert.equal(room((await admin.ok('adminRooms')).rooms, 'refused'), undefined);
		await admin.ok('deleteRoom', { room: name });
		await admin.ok('deleteRoom', { room: 'custom' });
	});

	test('a room without passwords cannot be joined', async () => {
		const [{ id, password }] = await create(admin, 'empty');
		await admin.ok('removePassword', { room: 'empty', passwordId: id });
		for (const attempt of [password, '']) {
			const client = await connect(server, from('198.51.100.20'));
			assert.equal(await client.code('join', { password: attempt, room: 'empty', name: 'x' }), 'bad_password');
		}
	});

	test('a room remembers when someone was last in it', async () => {
		const [family] = await create(admin, 'hall');
		assert.equal(room((await admin.ok('adminRooms')).rooms, 'hall').lastActive, null);
		const before = Date.now();
		const ann = await join(server, 'hall', 'Ann', family.password);
		const joined = room((await admin.ok('adminRooms')).rooms, 'hall').lastActive;
		assert.ok(joined >= before);
		ann.close();
		await ann.closed;
		await new Promise((resolve) => setTimeout(resolve, 50));
		assert.ok(room((await admin.ok('adminRooms')).rooms, 'hall').lastActive >= joined);
	});

	test('revoking a password removes only the people who used it', async () => {
		const [family, smiths] = await create(admin, 'den', 'Smiths');
		const [other] = await create(admin, 'other');
		const ann = await join(server, 'den', 'Ann', family.password);
		const sam = await join(server, 'den', 'Sam', smiths.password);
		const oli = await join(server, 'other', 'Oli', other.password);
		await sam.ok('createTransport', { direction: 'send' });
		await sam.ok('produce', mic);
		await ann.ok('createTransport', { direction: 'recv' });
		await ann.ok('ready', { rtpCapabilities: capabilities });
		const { consumerId } = await ann.next('newConsumer');
		assert.deepEqual(room((await admin.ok('adminRooms')).rooms, 'den').people, ['Ann', 'Sam']);

		const { rooms } = await admin.ok('removePassword', { room: 'den', passwordId: smiths.id });
		assert.deepEqual(room(rooms, 'den').people, ['Ann']);
		assert.deepEqual(room(rooms, 'other').people, ['Oli']);
		assert.equal(await sam.closed, 4001);
		assert.deepEqual(await ann.next('peerLeft'), { id: sam.peerId });
		assert.deepEqual(await ann.next('consumerClosed'), { consumerId });
		const again = await connect(server);
		assert.equal(await again.code('join', { password: smiths.password, room: 'den', name: 'Sam' }), 'bad_password');

		await admin.ok('deleteRoom', { room: 'den' });
		assert.equal(await ann.closed, 4001);
		await oli.ok('createTransport', { direction: 'send' });
		await oli.close();
	});

	test('revoking while a join or media request is in flight leaves nobody behind', async () => {
		await create(admin, 'race');
		for (let i = 0; i < 10; i++) {
			const added = await admin.ok('addPassword', { room: 'race', label: `r${i}` });
			const { id, password } = room(added.rooms, 'race').passwords.at(-1);
			const kid = await connect(server, from(`198.51.100.${30 + i}`));
			const joining = kid.request('join', { password, room: 'race', name: 'Kid' });
			if (i % 2) {
				await joining;
				kid.request('createTransport', { direction: 'send' });
				kid.request('createTransport', { direction: 'recv' });
				kid.request('produce', mic);
				kid.request('ready', { rtpCapabilities: capabilities });
			}
			const { rooms } = await admin.ok('removePassword', { room: 'race', passwordId: id });
			assert.deepEqual(room(rooms, 'race').people, []);
			assert.ok([4001, 1008].includes(await kid.closed));
		}
		assert.deepEqual(room((await admin.ok('adminRooms')).rooms, 'race').people, []);
		assert.equal(server.child.exitCode, null);
	});
});

describe('storage', () => {
	const read = (dir) => readFileSync(joinPath(dir, 'rooms.json'), 'utf8');

	test('rooms survive a restart, in a private file in a new folder', async () => {
		const DATA_DIR = joinPath(dataDir(), 'nested', 'data');
		let server = await startServer({ DATA_DIR });
		let admin = await login(server);
		assert.ok(!existsSync(joinPath(DATA_DIR, 'rooms.json')));
		await create(admin, 'keep', 'Smiths');
		await create(admin, 'gone');
		const { rooms } = await admin.ok('deleteRoom', { room: 'gone' });
		await server.stop();
		if (process.platform !== 'win32') assert.equal(statSync(joinPath(DATA_DIR, 'rooms.json')).mode & 0o777, 0o600);
		assert.ok(!read(DATA_DIR).includes(ADMIN));

		server = await startServer({ DATA_DIR });
		admin = await login(server);
		assert.deepEqual((await admin.ok('adminRooms')).rooms, rooms);
		const kid = await join(server, 'keep', 'Kid', rooms[0].passwords[1].password);
		await kid.close();
		await server.stop();
	});

	test('a damaged file stops the server and is left alone', async () => {
		const valid = JSON.parse(read(seed('ok'))).rooms[0];
		for (const content of [
			'',
			'{"rooms":[',
			`{"rooms":[{"name":"x","passwords":"${PASSWORD}"}]}`,
			'{}',
			'null',
			JSON.stringify({ rooms: [valid, valid] }),
			JSON.stringify({ rooms: [{ ...valid, name: 'Bad Name' }] }),
			JSON.stringify({ rooms: [{ ...valid, passwords: [{ id: 'a', label: 'b', password: 'short' }] }] }),
			JSON.stringify({ rooms: [{ ...valid, passwords: [null] }] }),
		]) {
			const DATA_DIR = dataDir();
			writeFileSync(joinPath(DATA_DIR, 'rooms.json'), content);
			await assert.rejects(startServer({ DATA_DIR }), (error) => {
				assert.match(error.message, /rooms\.json is damaged/);
				assert.ok(!error.message.includes(PASSWORD));
				return true;
			});
			assert.equal(read(DATA_DIR), content);
		}
	});
});
