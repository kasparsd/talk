import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADMIN, PASSWORD, connect, join, login, opusParameters, seed, startServer } from './helpers.js';
import { loadConfig } from '../src/config.js';

const token = 'monitoring-test-token';
const headers = { Authorization: `Bearer ${token}` };

test('monitoring is opt-in and uses a separate read-only credential', async (t) => {
	for (const METRICS_TOKEN of ['short', ADMIN, 'spaces are not allowed']) {
		assert.throws(() => loadConfig({ ADMIN_PASSWORD: ADMIN, METRICS_TOKEN }), /METRICS_TOKEN/);
	}
	const server = await startServer();
	t.after(() => server.stop());
	for (const path of ['/stats', '/metrics']) {
		assert.equal((await fetch(server.url + path, { headers })).status, 404);
	}
	assert.equal((await fetch(server.url + '/healthz')).status, 200);
});

test('admin, JSON and Prometheus agree on aggregate live counts', async (t) => {
	const server = await startServer({ DATA_DIR: seed('private-room'), METRICS_TOKEN: token });
	t.after(() => server.stop());
	for (const path of ['/stats', '/metrics']) {
		for (const auth of ['', ADMIN, PASSWORD]) {
			const res = await fetch(server.url + path + '?token=' + token, { headers: { Authorization: 'Bearer ' + auth } });
			assert.equal(res.status, 401);
			assert.equal(res.headers.get('www-authenticate'), 'Bearer');
		}
		const head = await fetch(server.url + path, { method: 'HEAD', headers });
		assert.equal(head.status, 200);
		assert.equal(head.headers.get('cache-control'), 'no-store');
		assert.equal(await head.text(), '');
	}

	const failed = await connect(server);
	assert.equal(await failed.code('join', { room: 'private-room', name: 'Kid', password: 'wrong-password' }), 'bad_password');
	const admin = await login(server);
	const kid = await join(server, 'private-room', 'PrivateName');
	await kid.ok('createTransport', { direction: 'send' });
	const { producerId } = await kid.ok('produce', { kind: 'audio', source: 'mic', paused: false, rtpParameters: opusParameters() });
	const stats = async () => (await fetch(server.url + '/stats', { headers })).json();
	const live = await stats();
	assert.equal(live.connection_join_failures_total, 1);
	assert.ok(live.node_heap_used_bytes > 0);
	assert.ok(live.node_heap_total_bytes >= live.node_heap_used_bytes);
	assert.ok(live.node_external_memory_bytes >= 0);
	assert.ok(live.worker_cpu_seconds_total >= 0);
	assert.ok(live.worker_peak_memory_bytes >= 0);
	assert.equal(live.media_send_bits_per_second, 0);
	assert.equal(live.media_receive_bits_per_second, 0);
	assert.equal(live.active_rooms, 1);
	assert.equal(live.participants, 1);
	assert.equal(live.microphones, 1);
	assert.equal((await admin.ok('adminRooms')).stats.microphones, 1);
	const response = await fetch(server.url + '/metrics', { headers });
	assert.match(response.headers.get('content-type'), /text\/plain; version=0.0.4/);
	const text = await response.text();
	assert.match(text, /# TYPE talk_node_cpu_seconds_total counter\n/);
	assert.match(text, /# TYPE talk_worker_cpu_seconds_total counter\n/);
	assert.match(text, /# TYPE talk_media_send_bits_per_second gauge\n/);
	assert.match(text, /talk_microphones 1\n/);
	assert.match(text, /# TYPE talk_connection_join_failures_total counter\ntalk_connection_join_failures_total 1\n/);
	for (const secret of ['private-room', 'PrivateName', kid.peerId, producerId, PASSWORD, ADMIN, token, '127.0.0.1']) {
		assert.ok(!text.includes(secret) && !JSON.stringify(live).includes(secret));
	}
	await kid.ok('pauseProducer', { producerId });
	assert.equal((await stats()).microphones, 0);
	await kid.close();
	await admin.close();
});
