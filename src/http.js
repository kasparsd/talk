import { readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { timingSafeEqual } from 'node:crypto';
import { warn } from './log.js';
import { prometheus } from './stats.js';
import { digest, isRoomName } from './store.js';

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

// The origin the browser used, for the absolute URLs that link previews need.
// Both headers come from the client, so only a plain host[:port] gets into the page.
function originOf(req, trustProxy) {
	const host = req.headers.host ?? '';
	if (host.length > 255 || !/^(?:[a-z0-9.-]+|\[[a-f0-9:.]+\])(?::\d{1,5})?$/i.test(host)) return '';
	const forwarded = trustProxy && req.headers['x-forwarded-proto']?.split(',').at(-1).trim();
	return `${req.socket.encrypted || forwarded === 'https' ? 'https' : 'http'}://${host}`;
}

// Best first.
const COMPRESSORS = { br: brotliCompressSync, gzip: gzipSync };

// The content codings an Accept-Encoding header allows: those listed without q=0.
function acceptedEncodings(header = '') {
	const names = header.split(',').flatMap((value) => {
		const [name, ...params] = value.split(';').map((part) => part.trim().toLowerCase());
		return params.some((param) => /^q=0(\.0*)?$/.test(param)) ? [] : [name];
	});
	return new Set(names);
}

// The build output is a few small files: load them once, so request paths never touch the filesystem.
function loadFiles(root) {
	const files = new Map();
	let entries;
	try {
		entries = readdirSync(root, { recursive: true, withFileTypes: true });
	} catch (error) {
		if (error.code !== 'ENOENT') throw error;
		warn(`${root} not found; run "npm run build" and restart`);
		return files;
	}
	for (const entry of entries) {
		if (!entry.isFile()) continue;
		const path = join(entry.parentPath, entry.name);
		const url = `/${relative(root, path).split(sep).join('/')}`;
		const body = readFileSync(path);
		files.set(url, {
			body,
			encoded:
				/\.(js|css)$/.test(path) && body.length >= 1024
					? Object.entries(COMPRESSORS).map(([name, compress]) => [name, compress(body)])
					: null,
			type: TYPES[extname(path)] ?? 'application/octet-stream',
			cache: url.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
		});
	}
	return files;
}

export function createRequestHandler(root, { trustProxy = false, metricsToken, stats } = {}) {
	const files = loadFiles(root);
	const expected = metricsToken && digest(`Bearer ${metricsToken}`);

	return async (req, res) => {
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

		if (expected && (path === '/stats' || path === '/metrics')) {
			const headers = { 'Cache-Control': 'no-store' };
			if (!timingSafeEqual(digest(req.headers.authorization ?? ''), expected)) {
				return text(401, 'Unauthorized', { ...headers, 'WWW-Authenticate': 'Bearer' });
			}
			if (path === '/stats') return send(200, 'application/json', JSON.stringify(await stats()), headers);
			return send(200, 'text/plain; version=0.0.4; charset=utf-8', prometheus(await stats()), headers);
		}

		const file = files.get(isAppPath(path) ? '/index.html' : path);
		if (!file) return text(404, 'Not found');
		const headers = { 'Cache-Control': file.cache };
		if (file.encoded) {
			headers.Vary = 'Accept-Encoding';
			const accepted = acceptedEncodings(req.headers['accept-encoding']);
			const match = file.encoded.find(([name]) => accepted.has(name));
			if (match) return send(200, file.type, match[1], { ...headers, 'Content-Encoding': match[0] });
		}
		const body = file.type.startsWith('text/html')
			? file.body.toString().replaceAll('%ORIGIN%', originOf(req, trustProxy))
			: file.body;
		send(200, file.type, body, headers);
	};
}
