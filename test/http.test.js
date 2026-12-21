import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { createRequestHandler } from '../src/http.js';

let dir, server, port;

before(async () => {
	dir = mkdtempSync(join(tmpdir(), 'talk-'));
	mkdirSync(join(dir, 'dist/assets'), { recursive: true });
	writeFileSync(join(dir, 'secret.txt'), 'secret');
	writeFileSync(join(dir, 'dist/index.html'), '<!doctype html>hello');
	writeFileSync(join(dir, 'dist/assets/app.js'), 'export {}');
	server = http.createServer(createRequestHandler(join(dir, 'dist'))).listen(0, '127.0.0.1');
	await once(server, 'listening');
	({ port } = server.address());
});

after(() => {
	server.close();
	rmSync(dir, { recursive: true });
});

// http.request sends the path untouched, unlike fetch, which normalises "..".
function get(path, method = 'GET') {
	return new Promise((resolve, reject) => {
		http
			.request({ host: '127.0.0.1', port, path, method }, (res) => {
				let body = '';
				res.on('data', (chunk) => (body += chunk));
				res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
			})
			.on('error', reject)
			.end();
	});
}

test('serves the build with types, caching and security headers', async () => {
	const index = await get('/?x=1');
	assert.equal(index.status, 200);
	assert.match(index.body, /hello/);
	assert.match(index.headers['content-type'], /^text\/html/);
	assert.match(index.headers['content-security-policy'], /default-src 'self'/);
	assert.equal(index.headers['x-content-type-options'], 'nosniff');
	assert.equal(index.headers['referrer-policy'], 'no-referrer');
	assert.equal(index.headers['cache-control'], 'no-cache');

	const asset = await get('/assets/app.js');
	assert.match(asset.headers['content-type'], /^text\/javascript/);
	assert.match(asset.headers['cache-control'], /immutable/);

	assert.equal((await get('/healthz')).body, 'ok');
	const head = await get('/', 'HEAD');
	assert.equal(head.status, 200);
	assert.equal(head.body, '');
	assert.equal((await get('/', 'POST')).status, 405);
});

test('serves the app for its own routes only', async () => {
	for (const path of ['/admin', '/admin?x=1', '/room/hall', '/room/a-1?x=/y', `/room/${'a'.repeat(32)}`]) {
		const response = await get(path);
		assert.equal(response.status, 200, path);
		assert.match(response.body, /hello/, path);
		assert.equal(response.headers['cache-control'], 'no-cache');
	}
	for (const path of [
		'/admin/',
		'/admin/x',
		'/Admin',
		'/room',
		'/room/',
		'/room/Hall',
		'/room/a_b',
		'/room/hall/',
		'/room/..',
		'/room/%61',
		`/room/${'a'.repeat(33)}`,
	]) {
		assert.equal((await get(path)).status, 404, path);
	}
});

test('rejects traversal and unknown paths', async () => {
	for (const path of [
		'/../secret.txt',
		'/%2e%2e/secret.txt',
		'/..%2fsecret.txt',
		'/assets/../../secret.txt',
		'/..\\secret.txt',
		'//etc/passwd',
		'/%00',
		'/%',
		'/assets',
		'/nope',
	]) {
		const response = await get(path);
		assert.equal(response.status, 404, path);
		assert.doesNotMatch(response.body, /secret/);
	}
});
