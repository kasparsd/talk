import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { isRoomName } from './store.js';

const TYPES = {
	'.html': 'text/html; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8',
	'.css': 'text/css; charset=utf-8',
	'.json': 'application/json',
	'.webmanifest': 'application/manifest+json',
	'.svg': 'image/svg+xml',
	'.png': 'image/png',
	'.ico': 'image/x-icon',
	'.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
	'Content-Security-Policy': "default-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
	'X-Content-Type-Options': 'nosniff',
	'Referrer-Policy': 'no-referrer',
	'Permissions-Policy': 'camera=(self), microphone=(self)',
};

// Paths the single-page app routes itself; they all get index.html.
function isAppPath(path) {
	return path === '/' || path === '/admin' || (path.startsWith('/room/') && isRoomName(path.slice('/room/'.length)));
}

// The build output is a few small files: load them once, so request paths never touch the filesystem.
function loadFiles(root) {
	const files = new Map();
	let entries;
	try {
		entries = readdirSync(root, { recursive: true, withFileTypes: true });
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
		console.warn(`${root} not found; run "npm run build" and restart`);
		return files;
	}
	for (const entry of entries) {
		if (!entry.isFile()) continue;
		const path = join(entry.parentPath, entry.name);
		const url = `/${relative(root, path).split(sep).join('/')}`;
		files.set(url, {
			body: readFileSync(path),
			type: TYPES[extname(path)] ?? 'application/octet-stream',
			cache: url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
		});
	}
	return files;
}

export function createRequestHandler(root) {
	const files = loadFiles(root);

	return (req, res) => {
		const send = (status, type, body, headers = {}) => {
			res.writeHead(status, {
				...SECURITY_HEADERS,
				'Content-Type': type,
				'Content-Length': Buffer.byteLength(body),
				...headers,
			});
			res.end(req.method === 'HEAD' ? undefined : body);
		};
		const text = (status, body, headers) => send(status, 'text/plain; charset=utf-8', body, headers);

		if (req.method !== 'GET' && req.method !== 'HEAD') return text(405, 'Method not allowed', { Allow: 'GET, HEAD' });

		const path = req.url.split('?', 1)[0];
		if (path === '/healthz') return text(200, 'ok', { 'Cache-Control': 'no-store' });

		const file = files.get(isAppPath(path) ? '/index.html' : path);
		if (!file) return text(404, 'Not found');
		send(200, file.type, file.body, { 'Cache-Control': file.cache });
	};
}
