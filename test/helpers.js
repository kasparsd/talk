import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join as joinPath } from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

export const PASSWORD = 'test-family-password';
export const ADMIN = 'Test-Admin-Password';

const temporary = mkdtempSync(joinPath(tmpdir(), 'talk-test-'));
process.on('exit', () => rmSync(temporary, { recursive: true, force: true }));
export const dataDir = () => mkdtempSync(joinPath(temporary, 'data-'));

// Writes rooms.json with these rooms, each opened by PASSWORD.
export function seed(...names) {
	const dir = dataDir();
	const rooms = names.map((name) => ({ name, passwords: [{ id: `id-${name}`, label: 'Family', password: PASSWORD }] }));
	writeFileSync(joinPath(dir, 'rooms.json'), JSON.stringify({ rooms }));
	return dir;
}

async function freePort() {
	const server = createServer().listen(0, '127.0.0.1');
	await once(server, 'listening');
	const { port } = server.address();
	server.close();
	await once(server, 'close');
	return port;
}

export async function startServer(env = {}) {
	const child = spawn(process.execPath, [fileURLToPath(new URL('../src/index.js', import.meta.url))], {
		env: {
			PATH: process.env.PATH,
			ADMIN_PASSWORD: ADMIN,
			DATA_DIR: env.DATA_DIR ?? dataDir(),
			HOST: '127.0.0.1',
			PORT: '0',
			RTC_PORT: String(await freePort()),
			RTC_LISTEN_IP: '127.0.0.1',
			ANNOUNCED_ADDRESS: '127.0.0.1',
			...env,
		},
		stdio: ['ignore', 'pipe', 'pipe'],
	});
	let output = '';
	const exited = once(child, 'close').then(([code]) => code);
	const port = await new Promise((resolve, reject) => {
		const onData = (chunk) => {
			output += chunk;
			const match = output.match(/^\{.*"message":"Listening".*\}\n/m);
			if (match) resolve(JSON.parse(match[0]).port);
		};
		child.stdout.on('data', onData);
		child.stderr.on('data', onData);
		exited.then((code) => reject(new Error(`server exited with ${code}: ${output}`)));
	});
	return {
		child,
		exited,
		port,
		url: `http://127.0.0.1:${port}`,
		output: () => output,
		async stop() {
			child.kill('SIGTERM');
			return exited;
		},
	};
}

export async function connect(server, options = {}) {
	const ws = new WebSocket(`ws://127.0.0.1:${server.port}/ws`, options);
	const responses = new Map();
	const notifications = [];
	const waiting = new Set();
	const closed = new Promise((resolve) => ws.on('close', resolve));
	let nextId = 1;

	ws.on('message', (raw) => {
		const message = JSON.parse(raw);
		if (message.id !== undefined) return responses.get(message.id)?.(message);
		notifications.push(message);
		for (const check of waiting) check();
	});
	await once(ws, 'open');

	const client = {
		ws,
		closed,
		notifications,
		request(method, data = {}) {
			const id = nextId++;
			const response = new Promise((resolve) => responses.set(id, resolve));
			ws.send(JSON.stringify({ id, method, data }));
			return response;
		},
		async ok(method, data) {
			const response = await client.request(method, data);
			if (!response.ok) throw new Error(`${method}: ${response.error.code} ${response.error.message}`);
			return response.data;
		},
		async code(method, data) {
			return (await client.request(method, data)).error?.code;
		},
		// Resolves with the data of the first matching notification, consuming it.
		next(method, timeout = 3000) {
			return new Promise((resolve, reject) => {
				const check = () => {
					const index = notifications.findIndex((n) => n.method === method);
					if (index < 0) return;
					clearTimeout(timer);
					waiting.delete(check);
					resolve(notifications.splice(index, 1)[0].data);
				};
				const timer = setTimeout(() => {
					waiting.delete(check);
					reject(new Error(`no ${method} notification`));
				}, timeout);
				waiting.add(check);
				check();
			});
		},
		close() {
			ws.close();
			return closed;
		},
	};
	return client;
}

export async function join(server, room, name = 'Kid', password = PASSWORD) {
	const client = await connect(server);
	Object.assign(client, await client.ok('join', { password, room, name }));
	return client;
}

export async function login(server, options) {
	const client = await connect(server, options);
	await client.ok('adminLogin', { password: ADMIN });
	return client;
}

export const opusParameters = (ssrc = 11111111) => ({
	mid: '0',
	codecs: [
		{ mimeType: 'audio/opus', payloadType: 111, clockRate: 48000, channels: 2, parameters: { useinbandfec: 1 }, rtcpFeedback: [] },
	],
	headerExtensions: [],
	encodings: [{ ssrc }],
	rtcp: { cname: 'test', reducedSize: true },
});

export const capabilities = {
	codecs: [{ kind: 'audio', mimeType: 'audio/opus', preferredPayloadType: 100, clockRate: 48000, channels: 2 }],
	headerExtensions: [],
};

export const dtlsParameters = { role: 'client', fingerprints: [{ algorithm: 'sha-256', value: Array(32).fill('AB').join(':') }] };
