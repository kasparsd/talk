// The only traffic shaped is the disposable server's egress. This includes signaling.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

export async function labServer(dir, token) {
	const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
	const port = process.env.VIEWER_NETWORK ? 3896 : process.env.SOAK_HOURS ? 3895 : 3894;
	const rtc = process.env.VIEWER_NETWORK ? 49886 : process.env.SOAK_HOURS ? 49885 : 49884;
	const id = docker(
		'run',
		'-d',
		...(process.env.TALK_PERFORMANCE_ID ? ['--label', 'talk.performance=' + process.env.TALK_PERFORMANCE_ID] : []),
		'--rm',
		'--cap-add=NET_ADMIN',
		'--tmpfs',
		'/data:uid=1000,gid=1000',
		'-p',
		`127.0.0.1:${port}:3000`,
		'-p',
		`127.0.0.1:${rtc}:${rtc}/udp`,
		'-p',
		`127.0.0.1:${rtc}:${rtc}/tcp`,
		'-e',
		'RTC_PORT=' + rtc,
		'-e',
		'ANNOUNCED_ADDRESS=127.0.0.1',
		'-e',
		'ADMIN_PASSWORD=' + token + '-admin',
		'-e',
		'METRICS_TOKEN=' + token,
		'-e',
		'ROOMS=' + readFileSync(dir + '/rooms.json', 'utf8'),
		process.env.LAB_IMAGE,
		'sh',
		'-c',
		'echo "$ROOMS" > /data/rooms.json && exec node src/index.js',
	);
	const url = 'http://127.0.0.1:' + port;
	const stop = () => {
		process.off('exit', stop);
		const result = spawnSync('docker', ['stop', '-t', '3', id], { encoding: 'utf8' });
		if (result.status !== 0) console.warn('Lab server cleanup:', result.error ?? result.stderr);
	};
	process.once('exit', stop);
	try {
		for (let i = 0; i < 50; i++) {
			if (
				await fetch(url + '/healthz').then(
					(r) => r.ok,
					() => false,
				)
			) {
				return { url, stop, shape: (...args) => docker('exec', '-u', '0', id, 'tc', 'qdisc', ...args) };
			}
			await wait(200);
		}
		throw Error('Lab server failed to start');
	} catch (error) {
		stop();
		throw error;
	}
}

// Server egress limits do not control the browser's uplink estimate. In a separate
// phase inject only that estimate and inspect the real camera encoder parameters.
async function cameraProbe(page) {
	await page.bringToFront();
	await page.evaluate(() => {
		const getStats = RTCPeerConnection.prototype.getStats;
		RTCPeerConnection.prototype.getStats = async function (...args) {
			const reports = new Map(await getStats.apply(this, args));
			for (const r of reports.values()) {
				if (r.type === 'candidate-pair' && r.nominated) r.availableOutgoingBitrate = window.estimate;
			}
			return reports;
		};
	});
	const steps = [];
	for (const [estimate, cap] of [[200000, 150000], [1200000, 500000]]) {
		const start = performance.now();
		await page.evaluate(value => { window.estimate = value; }, estimate);
		await page.waitForFunction(expected => {
			const reduced = [...document.querySelectorAll('.notice strong')].some(el => el.textContent.includes('Weak connection'));
			return reduced === (expected === 150000) && connections.some(pc =>
				pc.connectionState === 'connected' && pc.getSenders().some(sender =>
					sender.track?.kind === 'video' && sender.getParameters().encodings.some(e => e.maxBitrate === expected)));
		}, { polling: 250, timeout: 50000 }, cap);
		steps.push({ estimate, cap, elapsed_ms: Math.round(performance.now() - start) });
	}
	// Remove the estimate and observe the app's own request and the real server reply.
	const score = await page.evaluate(() => new Promise((resolve, reject) => {
		const timer = setTimeout(() => reject(Error('Missing camera score')), 16000);
		window.estimate = undefined;
		const send = socket.send.bind(socket);
		let request;
		socket.send = data => {
			const message = JSON.parse(data);
			if (message.method === 'cameraScore') request = message.id;
			send(data);
		};
		socket.addEventListener('message', event => {
			const reply = JSON.parse(event.data);
			if (request != null && reply.id === request && Number.isFinite(reply.data?.score)) {
				clearTimeout(timer);
				resolve(reply.data.score);
			}
		});
	}));
	assert.ok(score >= 0 && score <= 10);
	return { steps, score };
}

// How long this tab holds received speech before playing it, and how many of the server's timed reports came,
// from counters the app does not report.
const speechBuffer = page => page.evaluate(async () => {
	const total = { delay: 0, samples: 0, reports: 0 };
	for (const pc of connections) {
		if (pc.connectionState !== 'connected') continue;
		for (const r of (await pc.getStats()).values()) {
			if (r.type === 'remote-outbound-rtp') total.reports += r.reportsSent ?? 0;
			if (r.type !== 'inbound-rtp' || r.kind !== 'audio') continue;
			total.delay += r.jitterBufferDelay;
			total.samples += r.jitterBufferEmittedCount;
		}
	}
	return total;
});

// Every two seconds: how long the relay held packets, and how long each viewer then buffered speech.
async function delayTimeline(viewers, targeted) {
	const timeline = [];
	const start = Date.now();
	let before = await Promise.all(viewers.map(speechBuffer));
	targeted.takeDelays();
	while (Date.now() - start < targeted.seconds * 1000) {
		await wait(2000);
		const after = await Promise.all(viewers.map(speechBuffer));
		const held = targeted.takeDelays();
		timeline.push({
			seconds: Math.round((Date.now() - start) / 1000),
			relay_ms: held.length ? Math.round(held.reduce((a, b) => a + b, 0) / held.length) : null,
			dropped: targeted.stats().dropped,
			reports: after[0].reports - before[0].reports,
			buffer_ms: after.map((a, i) => {
				const samples = a.samples - before[i].samples;
				return samples > 0 ? Math.round((a.delay - before[i].delay) * 1000 / samples) : null;
			}),
		});
		before = after;
	}
	return timeline;
}

export async function exercise({ server, join, names, report, resources, check, errors, targeted }) {
	if (targeted) {
		const pages = [];
		for (const name of names) pages.push(await join(name));
		await check(pages, 'viewer baseline');
		await pages[0].click('nav button:nth-child(3)');
		await check(pages, 'viewer screen sharing', { sharing: true });
		assert.ok((await Promise.all(pages.slice(1, 3).map(page => page.evaluate(() => !document.hidden)))).every(Boolean), 'Both viewers must be foreground');
		targeted.set(true);
		const start = Date.now();
		const timeline = await delayTimeline(pages.slice(1, 3), targeted);
		const end = Date.now();
		targeted.set(false);
		const tabs = await Promise.all(pages.map(page => page.evaluate((start, end) => measurements.filter(d => d.interval_start >= start && d.time <= end && d.media).map(d => ({ ...d.media, download_level: d.download_level ?? null, cameras_paused: d.cameras_paused })), start, end)));
		const relay = targeted.stats();
		appendFileSync(report, JSON.stringify({ label: 'viewer constrained', network: targeted.network, start, end, relay, timeline, tabs, server: (await resources()).server }) + '\n');
		assert.ok(relay.forwarded > 0, 'No impaired traffic observed');
		// These only check that the network was as intended. How the call coped is in the report.
		if (targeted.network === 'delay') {
			assert.equal(relay.dropped, 0, 'The delay test must not lose packets');
			assert.ok(timeline.some(t => t.relay_ms > 200), 'The queue never filled');
		} else assert.ok(relay.dropped > 0, 'No packets were lost');
		assert.ok(tabs.every(samples => samples.length), 'Missing viewer samples');
		await check(pages, 'viewer recovery', { sharing: true });
		await Promise.all(pages.map(page => page.close()));
		assert.deepEqual(errors, []);
		return;
	}
	const duration = Number(process.env.SOAK_HOURS || 0);
	assert.ok(Number.isFinite(duration) && duration >= 0);
	const end = Date.now() + duration * 3600000;
	const profiles = [
		['baseline', ''],
		['loss only', 'loss 5%'],
		// 56 audio paths at 50 packets/s already need 140 slots for 50 ms of delay.
		['light', 'delay 50ms 10ms loss 1% rate 5mbit', 400],
		['moderate', 'delay 150ms 25ms loss 5% rate 1mbit'],
		['severe', 'delay 500ms 50ms loss 10% rate 256kbit'],
	];
	const write = (data) => appendFileSync(report, JSON.stringify({ time: Date.now(), ...data }) + '\n');
	for (let cycle = 1; ; cycle++) {
		const pages = [];
		for (const name of names) pages.push(await join(name));
		const [sender, viewer] = pages;
		await check(pages, 'baseline');
		await sender.bringToFront();
		await sender.click('nav button:nth-child(3)');
		await viewer.bringToFront();
		await check(pages, 'screen sharing', { sharing: true });
		const shape = (spec, limit = 80) =>
			server.shape('replace', 'dev', 'eth0', 'root', 'netem', 'limit', String(limit), ...spec.split(' '));
		const reset = () => server.shape('del', 'dev', 'eth0', 'root');
		for (const [label, spec, limit] of duration ? profiles.filter(([label]) => label === 'light') : profiles) {
			if (spec) shape(spec, limit);
			const start = Date.now();
			await wait(duration ? 30000 : 16000);
			const end = Date.now();
			const discipline = spec ? server.shape('show', 'dev', 'eth0') : null;
			if (spec) reset();
			const tabs = await Promise.all(
				pages.map((page) =>
					page.evaluate(
						(since, until) =>
							measurements
								.filter((d) => d.interval_start >= since && d.time <= until && d.media)
								.map((d) => ({
									...d.media,
									interval_ms: d.time - d.interval_start,
									echo_muted: d.echo_muted,
									cameras_paused: d.cameras_paused,
								})),
						start,
						end,
					),
				),
			);
			write({ cycle, label, spec, discipline, tabs, server: (await resources()).server });
			assert.ok(
				tabs.every((samples) => samples.length),
				'Missing performance data for ' + label,
			);
			console.log(
				label,
				tabs.map((samples) => samples.at(-1).audible_streams),
			);
		}
		shape('loss 100%');
		await wait(5000);
		reset();
		const restored = performance.now();
		await sender.evaluate(() => socket.close());
		await sender.waitForFunction(() => socket.readyState === WebSocket.OPEN, { polling: 100 });
		await check(pages, 'recovery', { sharing: true });
		const recoveryCheckMs = Math.round(performance.now() - restored);
		if (!duration && pages.length === 2) {
			write({ label: 'camera probe', ...await cameraProbe(viewer) });
		}
		await Promise.all(pages.map((p) => p.close()));
		await wait(2000);
		const idle = (await resources()).server;
		write({ cycle, label: 'empty', recoveryCheckMs, server: idle });
		assert.equal(idle.participants, 0);
		assert.deepEqual(errors, []);
		if (Date.now() >= end) break;
	}
}
