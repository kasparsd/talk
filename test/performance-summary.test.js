import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

function report(t, status, data) {
	const dir = mkdtempSync(join(tmpdir(), 'talk-summary-'));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	const entry = { name: 'network-2', report: 'network-2.jsonl', log: 'network-2.log', status };
	writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ cases: [entry] }));
	writeFileSync(join(dir, entry.report), data);
	const child = spawnSync(process.execPath, ['scripts/performance-summary.js', dir]);
	return { code: child.status, text: readFileSync(join(dir, 'summary.md'), 'utf8') };
}

const sample = JSON.stringify({
	label: 'moderate', cycle: 1,
	tabs: [[{ audible_streams: 1, audio_loss_pct: 8 }], [{ audible_streams: 0, audio_loss_pct: null }]],
}) + '\n';

test('summary distinguishes missing audio from absent loss estimates', t => {
	const result = report(t, 'passed', sample);
	assert.equal(result.code, 0);
	assert.match(result.text, /moderate \| 1\/2 \| — \| 8\.0 \| —/);
});

test('an interrupted report retains complete measurements and flags the partial record', t => {
	const result = report(t, 'failed', sample + '{"cycle":');
	assert.match(result.text, /Incomplete final record/);
	assert.match(result.text, /moderate \| 1\/2/);
	assert.match(result.text, /failed/);
});

test('a passed case cannot silently lose its report', t => {
	assert.equal(report(t, 'passed', '').code, 1);
});

test('the summary retains measured camera caps and post-call memory', t => {
	const rows = [
		{ label: 'camera probe', steps: [{ estimate: 200000, cap: 150000, elapsed_ms: 7500 }] },
		{ label: 'empty', cycle: 1, recoveryCheckMs: 5300, server: {
			uptime_seconds: 89, participants: 0, node_resident_memory_bytes: 10485760,
			node_heap_used_bytes: 3145728, node_external_memory_bytes: 1048576, worker_peak_memory_bytes: 2097152,
		} },
	];
	const result = report(t, 'passed', rows.map(row => JSON.stringify(row) + '\n').join(''));
	assert.equal(result.code, 0);
	assert.ok(result.text.includes('| 200 | 150 | 7.5 |'));
	assert.ok(result.text.includes('| network-2 | 1 | 89 | 0 | 10.0 | 3.0 | 1.0 | 2.0 | 5.3 |'));
});
