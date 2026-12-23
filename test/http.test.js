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
	writeFileSync(join(dir, 'dist/index.html'), '<!doctype html>hello <meta content="%ORIGIN%/og.png"><a href="%ORIGIN%/">');
	writeFileSync(join(dir, 'dist/sw.js'), '');
	writeFileSync(join(dir, 'dist/manifest.webmanifest'), '{}');
	writeFileSync(join(dir, 'dist/icon.png'), '');
	writeFileSync(join(dir, 'dist/assets/app.js'), 'export {}');
	writeFileSync(join(dir, 'dist/assets/app.css'), 'body {}\n'.repeat(500));
	server = http.createServer(createRequestHandler(join(dir, 'dist'))).listen(0, '127.0.0.1');
	await once(server, 'listening');
	({ port } = server.address());
});

after(() => {
	server.close();
	rmSync(dir, { recursive: true });
});

// http.request sends the path untouched, unlike fetch, which normalises "..".
function get(path, method = 'GET', headers = {}, to = port) {
	return new Promise((resolve, reject) => {
		http
			.request({ host: '127.0.0.1', port: to, path, method, headers }, (res) => {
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

test('serves compressed assets to browsers and varies the cache by encoding', async () => {
	const path = '/assets/app.css';
	const plain = await get(path, 'GET', { 'accept-encoding': 'br;q=0, gzip;q=0.0' });
	assert.equal(plain.headers.vary, 'Accept-Encoding');
	assert.equal(plain.headers['content-encoding'], undefined);
	for (const [accept, encoding] of [
		['gzip, deflate, br, zstd', 'br'],
		['gzip;q=0.8', 'gzip'],
		['br;q=0, gzip', 'gzip'],
	]) {
		const headers = { 'accept-encoding': accept };
		const response = await fetch(`http://127.0.0.1:${port}${path}`, { headers });
		assert.equal(response.headers.get('content-encoding'), encoding, accept);
		assert.ok(Number(response.headers.get('content-length')) < plain.body.length);
		assert.equal(await response.text(), plain.body);
		const head = await get(path, 'HEAD', headers);
		assert.equal(head.headers['content-length'], response.headers.get('content-length'));
		assert.equal(head.body, '');
	}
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

test('serves what an installable app needs', async () => {
	for (const [path, type] of [
		['/sw.js', /^text\/javascript/],
		['/manifest.webmanifest', /^application\/manifest\+json/],
		['/icon.png', /^image\/png/],
	]) {
		const response = await get(path);
		assert.match(response.headers['content-type'], type, path);
		assert.equal(response.headers['cache-control'], 'no-cache', path);
	}
	// manifest-src and worker-src fall back to these.
	const csp = (await get('/')).headers['content-security-policy'];
	assert.match(csp, /default-src 'self'/);
	assert.doesNotMatch(csp, /manifest-src|worker-src|script-src/);
});

test('fills in the origin of HTML pages, from plain host names only', async () => {
	const page = async (headers, to) => (await get('/room/hall', 'GET', headers, to)).body;
	const proto = { 'x-forwarded-proto': 'https' };
	for (const host of ['talk.example.com', 'talk.example.com:8443', '[::1]:3000']) {
		const body = await page({ host, ...proto });
		assert.ok(body.includes(`content="http://${host}/og.png"><a href="http://${host}/">`), host);
	}
	for (const host of ['a"><script>', 'evil.example/path', 'user@evil.example', 'a b', '$&', `${'a'.repeat(256)}`]) {
		assert.ok((await page({ host })).includes('content="/og.png"><a href="/">'), host);
	}

	const proxied = http.createServer(createRequestHandler(join(dir, 'dist'), { trustProxy: true })).listen(0, '127.0.0.1');
	await once(proxied, 'listening');
	const to = proxied.address().port;
	assert.match(await page({ host: 'talk.example.com', ...proto }, to), /content="https:\/\/talk\.example\.com\/og\.png"/);
	assert.match(await page({ host: 'talk.example.com', 'x-forwarded-proto': 'javascript' }, to), /content="http:\/\/talk/);
	const head = await get('/', 'HEAD', { host: 'talk.example.com', ...proto }, to);
	assert.equal(Number(head.headers['content-length']), Buffer.byteLength((await get('/', 'GET', { host: 'talk.example.com', ...proto }, to)).body));
	proxied.close();
});
