// Optional browser smoke test. See README for setup. Chrome supplies synthetic devices,
// but capture, encoding, forwarding, decoding and playback use the production app.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import dgram from 'node:dgram';
import { appendFileSync, writeFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import { exercise, labServer } from './call-lab.js';
import { launchBrowser } from './browser.js';
import { PASSWORD, seed, startServer } from '../test/helpers.js';

const names = ['Amy', 'Ben', 'Cal', 'Dan', 'Eve', 'Fay', 'Gil', 'Hal'];
const lab = process.env.LAB_IMAGE;
// What one listener's download goes through. `delay` has no random loss and a deep queue, like a home router
// that holds packets instead of dropping them. Twelve seconds fills about two seconds of it: longer would go
// beyond what routers hold before they drop packets after all.
const VIEWER_NETWORKS = {
	1: { rate: 500, delay: 150, jitter: 50, loss: 0.05, packets: 150, seconds: 30 },
	delay: { rate: 750, delay: 20, jitter: 0, loss: 0, packets: Infinity, seconds: 12 },
};
const viewerNetwork = process.env.VIEWER_NETWORK;
const targeted = Boolean(viewerNetwork);
const network = VIEWER_NETWORKS[viewerNetwork];
if (targeted && !network) throw Error('VIEWER_NETWORK must be 1 or delay');
if (targeted && !lab) throw Error('VIEWER_NETWORK requires LAB_IMAGE');
const revision = process.env.REVISION || '';
if (lab) assert.ok(process.env.REPORT, 'Lab runs need a fresh REPORT path');
const count = Number(process.env.PEOPLE ?? 3);
assert.ok(Number.isInteger(count) && count >= (targeted ? 3 : lab ? 2 : 3) && count <= names.length, 'Use 3–8 participants (2–8 for the lab)');
const browser = await launchBrowser({ backgroundTabs: true });
const DATA_DIR = seed('family');
const report = process.env.REPORT;
const METRICS_TOKEN = report ? randomUUID() : '';
const scenarios = [];
const echoEvents = [];
const chrome = report && await browser.target().createCDPSession();
const errors = [];
let server;
// One UDP socket is dedicated to a single receive transport. Only server-to-viewer
// datagrams enter the bounded impairment queue; STUN, DTLS and RTP share it.
const relay = targeted ? dgram.createSocket('udp4') : null;
let impairment = false;
let queuedUntil = 0;
let queued = 0;
let forwarded = 0;
let dropped = 0;
let delays = []; // milliseconds each packet was held since the last reading
let client;
const relayTimers = new Set();
if (relay) {
	await new Promise(resolve => relay.bind(0, '127.0.0.1', resolve));
	relay.on('message', (data, source) => {
		if (source.port !== 49886) {
			client = source;
			relay.send(data, 49886, '127.0.0.1');
			return;
		}
		if (!client) return;
		if (!impairment) { relay.send(data, client.port, client.address); return; }
		if (Math.random() < network.loss || queued >= network.packets) { dropped++; return; }
		queued++;
		const now = Date.now();
		queuedUntil = Math.max(now, queuedUntil) + data.length * 8 / network.rate;
		const delay = Math.max(0, queuedUntil - now + network.delay + (Math.random() - 0.5) * network.jitter);
		delays.push(delay);
		const timer = setTimeout(() => { relayTimers.delete(timer); queued--; forwarded++; relay.send(data, client.port, client.address); }, delay);
		relayTimers.add(timer);
		timer.unref();
	});
}


async function join(name) {
	const page = await browser.newPage(targeted ? { type: 'window' } : undefined);
	if (targeted) {
		const session = await page.createCDPSession();
		const { windowId } = await session.send('Browser.getWindowForTarget');
		const { width, height } = await page.evaluate(() => ({ width: screen.availWidth, height: screen.availHeight }));
		const index = names.indexOf(name);
		await session.send('Browser.setWindowBounds', { windowId, bounds: { left: Math.floor(index * width / count), top: 0, width: Math.floor(width / count), height: Math.min(height, 700), windowState: 'normal' } });
		await session.detach();
	}
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => {
		if (message.text().includes('Failed to load worklet')) errors.push(message.text());
	});
	await page.evaluateOnNewDocument((name, relayPort) => {
		localStorage.setItem('talk.lang', 'en');
		localStorage.setItem('talk.name', name);
		window.connections = [];
		window.captures = [];
		for (const method of ['getUserMedia', 'getDisplayMedia']) {
			const capture = navigator.mediaDevices[method].bind(navigator.mediaDevices);
			navigator.mediaDevices[method] = async (options) => {
				const stream = await capture(options);
				captures.push(...stream.getTracks());
				return stream;
			};
		}
		window.RTCPeerConnection = class extends RTCPeerConnection {
			constructor(...args) {
				super(...args);
				connections.push(this);
			}
		};
		window.WebSocket = class extends WebSocket {
			constructor(...args) {
				super(...args);
				window.socket = this;
				this.recvRequests = new Set();
			}
			send(data) {
				const request = JSON.parse(data);
				if (relayPort && request.method === 'createTransport' && request.data.direction === 'recv') this.recvRequests.add(request.id);
				return super.send(data);
			}
			set onmessage(handler) {
				super.onmessage = handler && (event => {
					const reply = JSON.parse(event.data);
					if (this.recvRequests.delete(reply.id) && reply.data?.iceCandidates) {
						reply.data.iceCandidates = reply.data.iceCandidates.filter(c => c.protocol === 'udp').map(c => ({ ...c, ip: '127.0.0.1', address: '127.0.0.1', port: relayPort }));
						handler({ data: JSON.stringify(reply) });
					} else handler(event);
				});
			}
		};
	}, name, targeted && name === names[1] ? relay.address().port : 0);
	await page.goto(server.url + '/room/family#' + PASSWORD);
	await page.click('button.primary');
	await page.waitForSelector('nav');
	await page.click('[aria-label="Mic"]');
	await page.click('[aria-label="Camera"]');
	if (lab) await page.evaluate(() => {
		window.measurements = [];
		// Chrome supplies identical fake mics. Only acknowledge the app's own echo warning.
		new PerformanceObserver(list => {
			for (const { name, detail } of list.getEntries()) {
				if (name !== 'talk-performance') continue;
				measurements.push(detail);
				if (detail.echo_muted && !detail.muted_by_peer) document.querySelector('.snackbar button')?.click();
			}
		}).observe({ type: 'mark' });
	});
	if (report) {
		await page.click('.settings > button');
		await page.click('.performance summary');
		if (revision && !lab) {
			const shown = await page.$eval('.performance dd[title]', el => el.title);
			assert.equal(shown, revision.toLowerCase(), 'Unexpected server revision');
		}
		await page.click('.performance button');
		await page.keyboard.press('Escape');
	}
	return page;
}

// Count only streams that actually gained energy or decoded frames during the sample.
// Old inbound reports may remain in getStats after a peer reconnects.
async function sample(page) {
	return page.evaluate(async () => {
		const streams = {};
		for (const pc of connections) {
			if (pc.connectionState !== 'connected') continue;
			for (const report of (await pc.getStats()).values()) {
				if (report.type !== 'inbound-rtp') continue;
				// Chrome's synthetic cameras are cropped square by Talk. The display is widescreen.
				const kind = report.kind === 'audio' ? 'mic' : report.frameWidth === report.frameHeight ? 'camera' : 'screen';
				streams[report.id] = { kind, value: report.totalAudioEnergy ?? report.framesDecoded };
			}
		}
		return streams;
	});
}

// The page supplies media data. Only the test runner can see Chrome's processes.
async function resources() {
	const response = await fetch(server.url + '/stats', { headers: { Authorization: 'Bearer ' + METRICS_TOKEN } });
	assert.equal(response.status, 200);
	const serverStats = await response.json();
	const { processInfo } = await chrome.send('SystemInfo.getProcessInfo');
	return {
		time: performance.now(), wallTime: Date.now(),
		server: serverStats,
		cpu: processInfo.reduce((sum, p) => sum + p.cpuTime, 0),
		pids: processInfo.map((p) => p.id),
	};
}

function residentBytes(pids) {
	if (process.platform === 'win32') return null;
	try {
		const rows = execFileSync('ps', ['-o', 'rss=', '-p', pids.join(',')], { encoding: 'utf8' });
		return rows.trim().split(/\s+/).reduce((sum, n) => sum + Number(n) * 1024, 0);
	} catch {
		return null;
	}
}

async function record(pages, label, before, passed) {
	// Hidden tabs can defer timers. Reject intervals that include the previous scenario.
	const tabs = await Promise.all(pages.map(async (page) => {
		const sample = await page.waitForFunction((start) => {
			const data = performance.getEntriesByName('talk-performance').at(-1)?.detail;
			return data?.media && data.interval_start >= start && data;
		}, { polling: 250, timeout: 12000 }, before.wallTime);
		const data = await sample.jsonValue();
		await sample.dispose();
		return data;
	}));
	const after = await resources();
	assert.ok(tabs.every((tab) => tab?.media && Date.now() - tab.time < 4000), 'Missing live performance sample');
	const elapsed = (after.time - before.time) / 1000;
	const cpu = (a, b) => b >= a ? Math.round((b - a) * 1000 / elapsed) / 10 : null;
	const scenario = {
		label, passed, tabs, server: after.server,
		chrome_cpu_pct: cpu(before.cpu, after.cpu),
		chrome_rss_bytes: residentBytes(after.pids),
		node_cpu_pct: cpu(before.server.node_cpu_seconds_total, after.server.node_cpu_seconds_total),
		worker_cpu_pct: cpu(before.server.worker_cpu_seconds_total, after.server.worker_cpu_seconds_total),
	};
	if (lab) {
		appendFileSync(report, JSON.stringify(scenario) + '\n');
	} else scenarios.push(scenario);
	console.log(label, 'Chrome CPU %', scenario.chrome_cpu_pct, 'server Mbps', after.server.media_send_bits_per_second / 1e6);
}

async function check(pages, label, { sharing = false, muted = false } = {}) {
	for (let attempt = 0; attempt < 8; attempt++) {
		const start = report && await resources();
		const before = await Promise.all(pages.map(sample));
		// In report mode allow two in-app sampling intervals after a change of scene.
		await wait(report ? 4500 : 2000);
		const after = await Promise.all(pages.map(sample));
		try {
			for (const [i, page] of pages.entries()) {
				const counts = { mic: 0, camera: 0, screen: 0 };
				for (const [id, { kind, value }] of Object.entries(after[i])) {
					if (value > before[i][id]?.value) counts[kind]++;
				}
				const hidden = await page.evaluate(() => document.hidden && !document.pictureInPictureElement);
				const watching = sharing && i !== 0;
				assert.deepEqual(counts, {
					mic: pages.length - 1 - Number(muted && i !== 1),
					camera: hidden ? 0 : pages.length - 1,
					screen: watching && !hidden ? 1 : 0,
				});
				assert.equal(await page.$eval('[aria-label="Mic"]', (el) => el.ariaPressed), String(!muted || i !== 1));
				assert.equal(await page.$$eval('audio', (els) => els.filter((e) => !e.paused).length), pages.length - 1);
				assert.equal(await page.$$eval('.share video', (els) => els.length), Number(watching));
			}
			console.log('Passed:', label);
		} catch (error) {
			// Chrome feeds the same sound to all fake microphones. Like a participant,
			// unmute only after the app explicitly identifies echo, then recheck the media.
			for (const [i, page] of pages.entries()) {
				if (!report || (muted && i === 1)) continue;
				const recovered = await page.evaluate(() => {
					const button = document.querySelector('.snackbar button');
					const latest = performance.getEntriesByName('talk-performance').at(-1)?.detail;
					if (!button || !latest?.echo_muted || latest.muted_by_peer) return false;
					button.click();
					return true;
				});
				if (recovered) {
					console.log('Unmuted a simulated microphone after an echo warning in', label);
					echoEvents.push({ label, tab: i });
				}
			}
			if (attempt === 7) {
				if (report) await record(pages, label, start, false);
				throw error;
			}
			continue;
		}
		if (report) await record(pages, label, start, true);
		return;
	}
}

async function smoke() {
	server = await startServer({ METRICS_TOKEN, DATA_DIR, REVISION: revision });
	const pages = [];
	for (const name of names.slice(0, count)) pages.push(await join(name));
	const [amy, ben, cal] = pages;
	const hidden = await Promise.all(pages.map((p) => p.evaluate(() => document.hidden)));
	assert.equal(hidden.filter(Boolean).length, count - 1);
	await check(pages, `${count - 1} background tabs`);
	const other = await browser.newPage();
	await other.bringToFront();
	await wait(10000);
	assert.ok((await Promise.all(pages.map((p) => p.evaluate(() => document.hidden)))).every(Boolean));
	await check(pages, 'all call tabs in the background');
	await amy.bringToFront();
	if (await amy.evaluate(() => document.pictureInPictureEnabled)) {
		await amy.waitForFunction(() => document.querySelector('video.float-source')?.readyState >= 2);
		await amy.click('nav button:nth-child(4)');
		await amy.waitForFunction(() => !!document.pictureInPictureElement);
		await other.bringToFront();
		assert.ok(await amy.evaluate(() => document.hidden));
		await check(pages, 'small window while hidden');
		await amy.evaluate(() => document.exitPictureInPicture());
		await amy.bringToFront();
	}
	await amy.click('nav button:nth-child(3)');
	await ben.bringToFront();
	await check(pages, 'screen sharing', { sharing: true });
	await ben.click('[aria-label="Mic"]');
	await amy.evaluate(() => socket.close());
	await amy.waitForFunction(() => socket.readyState === WebSocket.OPEN, { polling: 100 });
	await check(pages, 'background sharer reconnects', { sharing: true, muted: true });
	await server.stop();
	await wait(1500);
	server = await startServer({ METRICS_TOKEN, DATA_DIR, REVISION: revision, PORT: String(server.port) });
	await check(pages, 'server restart with one muted mic', { sharing: true, muted: true });
	await cal.bringToFront();
	await cal.click('.share button:last-child');
	await check(pages, 'viewer stops the share', { muted: true });
	await ben.bringToFront();
	await ben.click('[aria-label="Mic"]');
	await check(pages, 'unmute after reconnect');
	for (const page of pages) {
		await page.bringToFront();
		await page.click('nav button:last-child');
		await page.waitForSelector('#name');
		assert.ok(await page.evaluate(() => captures.every((track) => track.readyState === 'ended')));
		assert.ok(await page.evaluate(() => connections.every((pc) => pc.connectionState === 'closed')));
	}
	assert.deepEqual(errors, []);
	console.log('Passed: capture and connection cleanup');
}

try {
	if (lab) {
		writeFileSync(report, '', { flag: 'wx' });
		server = await labServer(DATA_DIR, METRICS_TOKEN);
		await exercise({ server, join, names: names.slice(0, count), report, resources, check, errors, targeted: targeted && {
			network: viewerNetwork,
			seconds: network.seconds,
			set: value => { impairment = value; },
			stats: () => ({ forwarded, dropped, queued }),
			takeDelays: () => delays.splice(0),
		} });
	} else await smoke();
} finally {
	await browser.close();
	for (const timer of relayTimers) clearTimeout(timer);
	relay?.close();
	await server?.stop();
	if (report && !lab) writeFileSync(report, JSON.stringify({ participants: count, revision, echoEvents, scenarios }, null, 2) + '\n', { flag: 'wx' });
}
