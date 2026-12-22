import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { fileURLToPath } from 'node:url';
import * as mediasoup from 'mediasoup';
import { fatal, info, warn } from './log.js';
import { loadConfig } from './config.js';
import { createRequestHandler } from './http.js';
import { createPush } from './push.js';
import { createRooms } from './room.js';
import { attachSignaling } from './signaling.js';
import { createStore } from './store.js';

async function main() {
	const config = loadConfig();
	if (!process.env.ANNOUNCED_ADDRESS) {
		warn('ANNOUNCED_ADDRESS is not set: only this machine can send and receive media');
	}

	const store = createStore(config.dataDir);
	const push = createPush({ dir: config.dataDir, subject: config.pushSubject });
	push.prune(store.has);

	let stopping = false;
	const worker = await mediasoup.createWorker();
	worker.on('died', (error) => {
		if (stopping) return;
		fatal('mediasoup worker died', error);
	});

	const listen = { ip: config.rtcListenIp, announcedAddress: config.announcedAddress, port: config.rtcPort };
	const webRtcServer = await worker.createWebRtcServer({
		listenInfos: [
			{ protocol: 'udp', ...listen },
			{ protocol: 'tcp', ...listen },
		],
	});

	const rooms = createRooms({ worker, maxPeers: config.maxPeers });
	const handler = createRequestHandler(fileURLToPath(new URL('../dist', import.meta.url)), {
		trustProxy: config.trustProxy,
		metricsToken: config.metricsToken,
		stats: rooms.stats,
	});
	const server = config.tls
		? https.createServer({ cert: readFileSync(config.tls.cert), key: readFileSync(config.tls.key) }, handler)
		: http.createServer(handler);
	const signaling = attachSignaling(server, {
		rooms,
		webRtcServer,
		store,
		push,
		adminPassword: config.adminPassword,
		trustProxy: config.trustProxy,
		build: { version: JSON.parse(readFileSync(new URL('../package.json', import.meta.url))).version, revision: config.revision },
	});

	await new Promise((resolve, reject) => {
		server.once('error', reject);
		server.listen(config.port, config.host, resolve);
	});
	const scheme = config.tls ? 'https' : 'http';
	info('Listening', { scheme, port: server.address().port, mediaPort: config.rtcPort });

	const shutdown = () => {
		if (stopping) return;
		stopping = true;
		info('Shutting down');
		signaling.close();
		server.close();
		server.closeAllConnections();
		// Give WebSocket close frames a moment to leave.
		setTimeout(() => {
			worker.close();
			process.exit(0);
		}, 200);
	};
	process.on('SIGINT', shutdown);
	process.on('SIGTERM', shutdown);
}

main().catch((error) => fatal('Startup failed', error));
