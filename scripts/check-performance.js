// Run each local performance case independently, preserving failures and raw output.
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { closeSync, mkdirSync, openSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const soak = Number(process.env.SOAK_HOURS || '0.04');
const sample = Number(process.env.SAMPLE_SECONDS || '10');
if (!Number.isFinite(soak) || soak <= 0) throw new Error('SOAK_HOURS must be positive and finite');
if (!Number.isInteger(sample) || sample < 10 || sample > 120)
	throw new Error('SAMPLE_SECONDS must be an integer from 10 to 120');
const id = randomUUID().slice(0, 8);
const dir = resolve(process.env.PERFORMANCE_DIR || `performance-results/${new Date().toISOString().replaceAll(':', '-')}-${id}`);
mkdirSync(dirname(dir), { recursive: true });
mkdirSync(dir);
const base = `talk-performance-base:${id}`;
const lab = `talk-performance-lab:${id}`;
const revision = spawnSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).stdout?.trim();
const gitStatus = spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' });
const dirty = gitStatus.status === 0 ? Boolean(gitStatus.stdout.trim()) : null;
const chromeVersion = process.env.CHROME ? spawnSync(process.env.CHROME, ['--version'], { encoding: 'utf8' }).stdout?.trim() : null;
const manifest = {
	startedAt: new Date().toISOString(), node: process.version, chrome: process.env.CHROME || null,
	chromeVersion, revision, dirty, settings: { soakHours: soak, sampleSeconds: sample }, cases: [],
};
const save = () => writeFileSync(`${dir}/manifest.json`, JSON.stringify(manifest, null, 2) + '\n');
console.log(`Results: ${dir}`);
save();
function run(name, command, args, { env = {}, report, capture = false, skip = false } = {}) {
	const entry = { name, status: skip ? 'skipped' : 'running', startedAt: new Date().toISOString(), log: `${name}.log`, ...(report && { report }) };
	manifest.cases.push(entry);
	save();
	if (skip) {
		entry.finishedAt = new Date().toISOString();
		writeFileSync(`${dir}/${entry.log}`, 'Skipped because a required build failed.\n');
		save();
		console.log(`${name}: skipped`);
		return false;
	}
	const fd = openSync(`${dir}/${entry.log}`, 'w');
	const output = capture ? openSync(`${dir}/${report}`, 'w') : fd;
	const timeout = name.startsWith('build-') ? 45 * 60_000 : name === 'soak' ? (Number(soak) * 3600 + 900) * 1000 : 15 * 60_000;
	const result = spawnSync(command, args, {
		env: { ...process.env, VIEWER_NETWORK: '', ...env, TALK_PERFORMANCE_ID: id },
		stdio: ['ignore', output, fd], timeout, killSignal: 'SIGTERM',
	});
	if (capture) closeSync(output);
	closeSync(fd);
	entry.finishedAt = new Date().toISOString();
	entry.exitCode = result.status;
	entry.status = result.status === 0 ? 'passed' : 'failed';
	if (result.error) writeFileSync(`${dir}/${entry.log}`, `${result.error}\n`, { flag: 'a' });
	save();
	console.log(`${name}: ${entry.status}`);
	return result.status === 0;
}
try {
	const app = run('build-app', 'npm', ['run', 'build']);
	const image = run('build-base', 'docker', ['build', '--build-arg', `REVISION=${revision || ''}`, '-t', base, '.']);
	const labBuilt = run(
		'build-lab', 'docker',
		['build', '-f', 'scripts/lab.Dockerfile', '--build-arg', `BASE_IMAGE=${base}`, '-t', lab, '.'],
		{ skip: !image },
	);
	run('smoke', 'node', ['scripts/check-call.js'], {
		env: { LAB_IMAGE: '', SOAK_HOURS: '', PEOPLE: '3', REPORT: `${dir}/smoke.json`, REVISION: revision || '' },
		report: 'smoke.json', skip: !app,
	});
	run('viewer', 'node', ['scripts/check-call.js'], {
		env: { LAB_IMAGE: lab, VIEWER_NETWORK: '1', PEOPLE: '3', REPORT: `${dir}/viewer.jsonl`, SOAK_HOURS: '' },
		report: 'viewer.jsonl', skip: !labBuilt,
	});
	run('viewer-delay', 'node', ['scripts/check-call.js'], {
		env: { LAB_IMAGE: lab, VIEWER_NETWORK: 'delay', PEOPLE: '3', REPORT: `${dir}/viewer-delay.jsonl`, SOAK_HOURS: '' },
		report: 'viewer-delay.jsonl', skip: !labBuilt,
	});
	for (const n of [2, 4, 8]) {
		const report = `network-${n}.jsonl`;
		run(`network-${n}`, 'node', ['scripts/check-call.js'], {
			env: { LAB_IMAGE: lab, PEOPLE: String(n), REPORT: `${dir}/${report}`, SOAK_HOURS: '' },
			report, skip: !labBuilt,
		});
	}
	run('soak', 'node', ['scripts/check-call.js'], {
		env: { LAB_IMAGE: lab, PEOPLE: '2', REPORT: `${dir}/soak.jsonl`, SOAK_HOURS: String(soak) },
		report: 'soak.jsonl', skip: !labBuilt,
	});
	for (const n of [3, 6]) {
		run(`capacity-${n}`, 'node', ['scripts/check-capacity.js'], {
			env: { IMAGE: base, ROOMS: String(n), SAMPLE_SECONDS: String(sample) },
			report: `capacity-${n}.json`, capture: true, skip: !image,
		});
	}
	run('summary', 'node', ['scripts/performance-summary.js', dir]);
} finally {
	const containers = spawnSync('docker', ['ps', '-aq', '--filter', `label=talk.performance=${id}`], { encoding: 'utf8' }).stdout?.trim().split(/\s+/).filter(Boolean) || [];
	if (containers.length) spawnSync('docker', ['rm', '-f', ...containers], { stdio: 'ignore' });
	spawnSync('docker', ['image', 'rm', lab, base], { stdio: 'ignore' });
	manifest.finishedAt = new Date().toISOString();
	save();
}
if (manifest.cases.some((c) => c.status !== 'passed')) process.exitCode = 1;
