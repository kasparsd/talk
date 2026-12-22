// The only traffic shaped is the disposable server's egress. This includes signaling.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';

export async function labServer(dir, token) {
	const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' }).trim();
	const port = process.env.SOAK_HOURS ? 3895 : 3894;
	const rtc = process.env.SOAK_HOURS ? 49885 : 49884;
	const id = docker(
		'run',
		'-d',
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

export async function exercise({ server, join, names, report, resources, check, errors }) {
	const duration = Number(process.env.SOAK_HOURS || 0);
	assert.ok(Number.isFinite(duration) && duration >= 0);
	const end = Date.now() + duration * 3600000;
	const profiles = [
		['baseline', ''],
		['light', 'delay 50ms 10ms loss 1% rate 5mbit'],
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
		const shape = (spec) =>
			server.shape('replace', 'dev', 'eth0', 'root', 'netem', 'limit', '80', ...spec.split(' '));
		const reset = () => server.shape('del', 'dev', 'eth0', 'root');
		for (const [label, spec] of duration ? profiles.slice(1, 2) : profiles) {
			if (spec) shape(spec);
			const start = Date.now();
			await wait(duration ? 30000 : 16000);
			if (spec) reset();
			const tabs = await Promise.all(
				pages.map((page) =>
					page.evaluate(
						(since) =>
							measurements
								.filter((d) => d.interval_start >= since && d.media)
								.map((d) => ({
									...d.media,
									echo_muted: d.echo_muted,
									cameras_paused: d.cameras_paused,
								})),
						start,
					),
				),
			);
			write({ cycle, label, tabs, server: (await resources()).server });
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
		await viewer.evaluate(() =>
			[...document.querySelectorAll('.notice button')].find((b) => b.textContent === 'Show cameras')?.click(),
		);
		await sender.evaluate(() => socket.close());
		await sender.waitForFunction(() => socket.readyState === WebSocket.OPEN, { polling: 100 });
		await check(pages, 'recovery', { sharing: true });
		await Promise.all(pages.map((p) => p.close()));
		await wait(2000);
		const idle = (await resources()).server;
		write({ cycle, label: 'empty', server: idle });
		assert.equal(idle.participants, 0);
		assert.deepEqual(errors, []);
		if (Date.now() >= end) break;
	}
}
