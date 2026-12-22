// Local-only, bounded browser load against an isolated Docker container.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as wait } from 'node:timers/promises';
import { launchBrowser } from './browser.js';

const rooms = Number(process.env.ROOMS || 3);
const seconds = Number(process.env.SAMPLE_SECONDS || 20);
assert.ok(Number.isInteger(rooms) && rooms >= 1 && rooms <= 8, 'ROOMS must be 1–8');
assert.ok(Number.isInteger(seconds) && seconds >= 10 && seconds <= 120, 'SAMPLE_SECONDS must be 10–120');
const password = 'capacity-test-password';
const token = randomUUID();
const name = `talk-capacity-${randomUUID().slice(0, 8)}`;
const roomData = JSON.stringify({
	rooms: Array.from({ length: rooms }, (_, i) => ({
		name: `room${i}`,
		passwords: [{ id: `id${i}`, label: 'Test', password }],
	})),
});
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
let browser;
try {
	// Use a unique container and Docker-assigned loopback ports; no existing data is mounted.
	docker(
		'run',
		'-d',
		...(process.env.TALK_PERFORMANCE_ID ? ['--label', 'talk.performance=' + process.env.TALK_PERFORMANCE_ID] : []),
		'--name',
		name,
		'--cpus=1',
		'--memory=512m',
		'--memory-swap=512m',
		'-p',
		'127.0.0.1::3000/tcp',
		'-p',
		'127.0.0.1:44445:44445/udp',
		'-e',
		'ADMIN_PASSWORD=capacity-admin-password',
		'-e',
		`METRICS_TOKEN=${token}`,
		'-e',
		'RTC_PORT=44445',
		'-e',
		'ANNOUNCED_ADDRESS=127.0.0.1',
		'--tmpfs',
		'/data:uid=1000,gid=1000',
		'-e',
		`ROOMS=${roomData}`,
		process.env.IMAGE || 'talk-capacity-local',
		'sh',
		'-c',
		'echo "$ROOMS" > /data/rooms.json && exec node src/index.js',
	);
	const httpPort = docker('port', name, '3000/tcp').split(':').at(-1);
	const rtcPort = docker('port', name, '44445/udp').split(':').at(-1);
	// Candidates must advertise the published UDP port, which mediasoup cannot remap.
	assert.equal(rtcPort, '44445', 'Docker must publish UDP 44445 unchanged');
	const url = `http://127.0.0.1:${httpPort}`;
	for (let i = 0; i < 50; i++) {
		try {
			if ((await fetch(`${url}/healthz`)).ok) break;
		} catch {}
		await wait(200);
	}
	browser = await launchBrowser();
	const pages = [];
	for (let i = 0; i < rooms; i++)
		for (let j = 0; j < 2; j++) {
			// A background tab would pause incoming video and understate server load.
			const page = await browser.newPage({ type: 'window' });
			await page.evaluateOnNewDocument(() => {
				localStorage.setItem('talk.lang', 'en');
				localStorage.setItem('talk.name', 'Test');
				window.connections = [];
				window.RTCPeerConnection = class extends RTCPeerConnection {
					constructor(...args) {
						super(...args);
						connections.push(this);
					}
				};
			});
			await page.goto(`${url}/room/room${i}#${password}`);
			await page.click('button.primary');
			await page.waitForSelector('nav');
			await page.click('[aria-label="Mic"]');
			await page.click('[aria-label="Camera"]');
			pages.push(page);
		}
	const sample = () =>
		Promise.all(
			pages.map((page) =>
				page.evaluate(async () => {
					const totals = { packets: 0, frames: 0 };
					for (const pc of connections) {
						for (const r of (await pc.getStats()).values()) {
							if (r.type !== 'inbound-rtp') continue;
							if (r.kind === 'audio') totals.packets += r.packetsReceived;
							if (r.kind === 'video') totals.frames += r.framesDecoded ?? 0;
						}
					}
					return totals;
				}),
			),
		);
	const stats = async () =>
		(await fetch(`${url}/stats`, { headers: { Authorization: `Bearer ${token}` } })).json();
	const recover = () =>
		Promise.all(pages.map((page) => page.evaluate(() => document.querySelector('.snackbar button')?.click())));
	for (let i = 0; i < 10; i++) {
		await recover();
		await wait(500);
	}
	const before = await sample();
	const start = await stats();
	const time = performance.now();
	for (let i = 0; i < seconds * 2; i++) {
		await recover();
		await wait(500);
	}
	await recover();
	const after = await sample();
	const end = await stats();
	const elapsed = (performance.now() - time) / 1000;
	const audioPacketsReceived = after.map((n, i) => n.packets - before[i].packets);
	const videoFramesDecoded = after.map((n, i) => n.frames - before[i].frames);
	assert.ok(audioPacketsReceived.every(n => n >= elapsed * 10), 'Audio stalled: ' + audioPacketsReceived);
	assert.ok(videoFramesDecoded.every(n => n > 0), 'Video stalled: ' + videoFramesDecoded);
	assert.equal(end.active_rooms, rooms);
	assert.equal(end.participants, rooms * 2);
	assert.equal(end.video_subscriptions, rooms * 2, 'Expected one active video subscription per listener');
	assert.equal(end.microphones, rooms * 2, 'Not every microphone is active');
	assert.equal(end.audio_subscriptions, rooms * 2, 'Not every audio subscription is active');
	console.log(
		JSON.stringify(
			{
				rooms,
				participants: rooms * 2,
				seconds,
				elapsed,
				audioPacketsReceived,
				videoFramesDecoded,
				stats: end,
				nodeCpuPercent:
					((end.node_cpu_seconds_total - start.node_cpu_seconds_total) / elapsed) *
					100,
				workerCpuPercent:
					((end.worker_cpu_seconds_total - start.worker_cpu_seconds_total) / elapsed) *
					100,
				dockerStats: docker('stats', '--no-stream', '--format', '{{json .}}', name),
			},
			null,
			2,
		),
	);
} finally {
	await browser?.close();
	spawnSync('docker', ['rm', '-f', name], { stdio: 'ignore' });
}
