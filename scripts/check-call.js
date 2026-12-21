// Optional browser smoke test. See README for setup. Chrome supplies synthetic devices,
// but capture, encoding, forwarding, decoding and playback use the production app.
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { PASSWORD, seed, startServer } from '../test/helpers.js';

assert.ok(process.env.CHROME, 'Set CHROME to the Chrome executable');
const names = ['Amy', 'Ben', 'Cal', 'Dan', 'Eve', 'Fay', 'Gil', 'Hal'];
const count = Number(process.env.PEOPLE ?? 3);
assert.ok(Number.isInteger(count) && count >= 3 && count <= names.length, 'PEOPLE must be 3 to 8');
const browser = await puppeteer.launch({
	executablePath: process.env.CHROME,
	args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--mute-audio'],
	// Preserve Chrome's normal treatment of background tabs.
	ignoreDefaultArgs: ['--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'],
});
const DATA_DIR = seed('family');
const errors = [];
let server;

async function join(name) {
	const page = await browser.newPage();
	page.on('pageerror', (error) => errors.push(error.message));
	page.on('console', (message) => {
		if (message.text().includes('Failed to load worklet')) errors.push(message.text());
	});
	await page.evaluateOnNewDocument((name) => {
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
			}
		};
	}, name);
	await page.goto(server.url + '/room/family#' + PASSWORD);
	await page.click('button.primary');
	await page.waitForSelector('nav');
	await page.click('[aria-label="Mic"]');
	await page.click('[aria-label="Camera"]');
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

async function check(pages, label, { sharing = false, muted = false } = {}) {
	for (let attempt = 0; attempt < 8; attempt++) {
		const before = await Promise.all(pages.map(sample));
		await wait(2000);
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
			return;
		} catch (error) {
			if (attempt === 7) throw error;
		}
	}
}

try {
	server = await startServer({ DATA_DIR });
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
	server = await startServer({ DATA_DIR, PORT: String(server.port) });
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
} finally {
	await browser.close();
	await server?.stop();
}
