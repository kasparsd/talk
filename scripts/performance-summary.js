// Rebuild the human-readable report from saved samples, including partial runs.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const read = file => readFileSync(join(dir, file), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const lines = ['# Talk performance', '', 'Started ' + manifest.startedAt, ''];
if (manifest.revision) lines.push('Revision `' + manifest.revision + '`' + (manifest.dirty ? ' with local changes' : '') + '.', '');
if (manifest.node) lines.push('Node ' + manifest.node + ' · ' + (manifest.chromeVersion || 'Chrome version unavailable'), '');
const number = n => Number.isFinite(n) ? n.toFixed(1) : '—';
const mib = bytes => number(bytes / 1048576);
function table(headers, rows) {
	lines.push('| ' + headers.join(' | ') + ' |', '|' + '---|'.repeat(headers.length));
	for (const row of rows) lines.push('| ' + row.join(' | ') + ' |');
	lines.push('');
}

const cases = manifest.cases.filter(c => c.name !== 'summary');
table(['Case', 'Status', 'Seconds'], cases.map(c => [
	'[' + c.name + '](' + c.log + ')', c.status, number((Date.parse(c.finishedAt) - Date.parse(c.startedAt)) / 1000),
]));

function smoke({ scenarios }) {
	lines.push('## Browser checks', '', 'CPU is a percentage of one core. Chrome RSS sums process readings, which can count shared pages more than once.', '');
	table(['Scenario', 'Passed', 'Chrome CPU %', 'Chrome MiB', 'Node CPU %', 'Worker CPU %', 'Sent Mbit/s'],
		scenarios.map(s => [s.label, s.passed, number(s.chrome_cpu_pct), mib(s.chrome_rss_bytes ?? NaN),
			number(s.node_cpu_pct), number(s.worker_cpu_pct), number(s.server.media_send_bits_per_second / 1e6)]));
}

const profiles = [];
const cycles = [];
const capacity = [];
const counters = [];
function failures(name, stats) {
	if (stats?.connection_join_failures_total == null) return;
	counters.push([name, stats.connection_join_failures_total, stats.connection_transport_failures_total,
		stats.connection_timeout_total, stats.connection_origin_rejections_total]);
}
function mean(samples, key) {
	const values = samples.map(s => s[key]).filter(Number.isFinite);
	return number(values.reduce((a, b) => a + b, 0) / values.length);
}

function lab(name, records) {
	failures(name, records.at(-1)?.server);
	for (const row of records) {
		if (row.label === 'viewer constrained') {
			const { forwarded, dropped } = row.relay;
			lines.push(row.network === 'delay' ? '## One viewer with delay but no loss' : '## One constrained viewer', '', `Relay forwarded ${forwarded} packets and dropped ${dropped}. Rates are averages over the impaired interval. The comparison viewer receives the same share directly.`, '');
			table(['Viewer', 'Audio loss %', 'Concealed %', 'Audible mics', 'Received kbit/s', 'Decoded FPS', 'Peak level'],
				['Constrained', 'Comparison'].map((label, index) => {
					const samples = row.tabs[index + 1];
					const levels = samples.map(s => s.download_level).filter(Number.isFinite);
					return [label, ...['audio_loss_pct', 'concealed_pct', 'audible_streams', 'receive_kbps', 'decoded_fps'].map(k => mean(samples, k)),
						levels.length ? Math.max(...levels) : '—'];
				}));
			if (row.timeline) {
				lines.push('Relay delay is how long packets were held on the way to the constrained viewer. Speech buffer is how long each browser then kept speech before playing it. Together they are roughly how late the constrained viewer hears everyone.', '');
				table(['Second', 'Relay delay ms', 'Speech buffer ms', 'Comparison buffer ms', 'Packets dropped so far'],
					row.timeline.map(t => [t.seconds, t.relay_ms ?? '—', ...t.buffer_ms.map(ms => ms ?? '—'), t.dropped]));
			}
		} else if (row.label === 'camera probe') {
			lines.push('## Camera encoder', '', 'Only the outgoing bandwidth estimate was simulated. Caps were read from the active video sender.', '');
			table(['Estimate kbit/s', 'Observed cap kbit/s', 'Elapsed s'],
				row.steps.map(step => [step.estimate / 1000, step.cap / 1000, number(step.elapsed_ms / 1000)]));
			if (Number.isFinite(row.score)) lines.push('With the browser estimate removed, the server returned a camera score of ' + row.score + '/10.', '');
		} else if (row.label === 'empty') {
			const s = row.server;
			cycles.push([name, row.cycle, s.uptime_seconds, s.participants, mib(s.node_resident_memory_bytes),
				mib(s.node_heap_used_bytes), mib(s.node_external_memory_bytes), mib(s.worker_peak_memory_bytes),
				number(row.recoveryCheckMs / 1000)]);
		} else if (row.cycle && name !== 'soak') {
			const samples = row.tabs.flat();
			const full = samples.filter(s => s.audible_streams === row.tabs.length - 1).length;
			const limited = samples.filter(s => s.download_level === 3).length;
			profiles.push([row.tabs.length, row.label, full + '/' + samples.length,
				samples.some(s => Number.isFinite(s.download_level)) ? limited : '—',
				...['audio_loss_pct', 'concealed_pct', 'jitter_ms', 'rtt_ms', 'receive_kbps', 'decoded_fps'].map(k => mean(samples, k))]);
		}
	}
}

for (const c of cases.filter(c => c.report && c.status !== 'skipped')) {
	try {
		const raw = read(c.report);
		if (c.name === 'smoke') smoke(JSON.parse(raw));
		else if (c.name.startsWith('capacity-')) {
			const r = JSON.parse(raw);
			failures(c.name, r.stats);
			capacity.push([r.rooms, r.participants, r.stats.audio_subscriptions, r.stats.video_subscriptions,
				Math.min(...r.audioPacketsReceived), number(Math.min(...r.videoFramesDecoded) / r.elapsed), number(r.nodeCpuPercent), number(r.workerCpuPercent),
				JSON.parse(r.dockerStats).MemUsage]);
		} else {
			const rows = raw.split('\n');
			// A process interrupted mid-write can leave an unterminated last record.
			if (rows.pop()) {
				lines.push('Incomplete final record in ' + c.report + '.', '');
				if (c.status === 'passed') process.exitCode = 1;
			}
			if (!rows.length) throw Error('Empty report');
			lab(c.name, rows.filter(Boolean).map(line => JSON.parse(line)));
		}
	} catch (error) {
		lines.push('Could not read ' + c.report + '. Check [' + c.name + '](' + c.log + ').', '');
		console.error(c.report, error.message);
		if (c.status === 'passed') process.exitCode = 1;
	}
}

if (profiles.length) {
	lines.push('## Network during screen sharing', '', 'All mics detected counts tab samples with energy from every other microphone, even if speech broke up. Percentages and rates are means across available tab samples. Missing counters are excluded. The bandwidth cap is shared by the room.', '');
	table(['People', 'Profile', 'All mics detected', 'Voice-only samples', 'Audio loss %', 'Concealed %', 'Jitter ms', 'RTT ms', 'Received kbit/s', 'Decoded FPS per tab'], profiles);
}
if (capacity.length) {
	lines.push('## Concurrent two-person rooms', '', 'Each server has one CPU and 512 MiB. Separate Chrome windows keep video active. Packet counts and decoded frame rates show the lowest listener result in each run.', '');
	table(['Rooms', 'People', 'Audio paths', 'Video paths', 'Min packets', 'Min FPS', 'Node CPU %', 'Worker CPU %', 'Docker memory'], capacity);
}
if (cycles.length) {
	lines.push('## After everyone leaves', '', 'Memory is in MiB. Recovery includes reconnecting and the browser verification interval. Worker peak is cumulative. A short series cannot establish whether memory leaks.', '');
	table(['Case', 'Cycle', 'Uptime s', 'People', 'Node RSS', 'Heap used', 'External', 'Worker peak', 'Recovery check s'], cycles);
}
if (counters.length) {
	lines.push('## Server connection counters', '', 'Last recorded values for each isolated server. These counters do not capture browser media loss.', '');
	table(['Case', 'Failed joins', 'Transport failures', 'Timeouts', 'Origin rejections'], counters);
}
writeFileSync(join(dir, 'summary.md'), lines.join('\n') + '\n');
