import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { ADMIN, startServer } from './helpers.js';

test('startup and shutdown produce single-line JSON records without credentials', async () => {
	const server = await startServer();
	await server.stop();
	const logs = server.output().trim().split('\n').map((line) => JSON.parse(line));
	assert.deepEqual(logs.map((log) => log.message), ['Listening', 'Shutting down']);
	assert.equal(logs[0].port, server.port);
	assert.ok(logs.every((log) => log.level === 'info' && Number.isFinite(Date.parse(log.time))));
	assert.ok(!server.output().includes(ADMIN));
});

test('fatal startup errors reach stderr before exit', () => {
	const result = spawnSync(process.execPath, ['src/index.js'], { env: {}, encoding: 'utf8' });
	assert.equal(result.status, 1);
	assert.equal(result.stdout, '');
	const log = JSON.parse(result.stderr);
	assert.equal(log.level, 'error');
	assert.match(log.reason, /ADMIN_PASSWORD/);
});
