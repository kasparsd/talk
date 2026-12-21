import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createDetector, STEP } from '../client/lib/echo.js';

// Repeatable randomness.
function random(seed) {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
	};
}

const SECONDS = 1000 / STEP;
const QUIET = 0.001;

// Levels of someone talking: phrases of syllables of uneven loudness, with pauses between.
function speech(seed, seconds = 60, loudness = 0.15) {
	const next = random(seed);
	const levels = [];
	while (levels.length < seconds * SECONDS) {
		for (let syllables = 2 + next() * 12; syllables > 0; syllables--) {
			const peak = loudness * (0.2 + next());
			for (let i = 0, n = 2 + Math.floor(next() * 5); i < n; i++) levels.push(peak * (0.3 + 0.7 * Math.sin((Math.PI * (i + 0.5)) / n)));
			if (next() < 0.4) levels.push(QUIET);
		}
		for (let pause = 4 + next() * 40; pause > 0; pause--) levels.push(QUIET);
	}
	return levels.slice(0, seconds * SECONDS);
}

// The same sound later and weaker, with a little room noise.
function echoOf(levels, delay, gain = 0.2, seed = 99) {
	const next = random(seed);
	return levels.map((_, i) => (levels[i - delay / STEP] ?? 0) * gain * (0.8 + 0.4 * next()) + QUIET * next());
}

const add = (a, b) => a.map((v, i) => Math.hypot(v, b[i]));

/** The first answer and after how many seconds, or null. */
function run(mic, remote, extra = () => ({ tone: 0.2, hz: 300 })) {
	const detector = createDetector();
	for (let i = 0; i < mic.length; i++) {
		const kind = detector.push({ t: i * STEP, mic: mic[i], remote: remote[i], ...extra(i) });
		if (kind) return { kind, after: i / SECONDS };
	}
	return null;
}

test('finds a delayed, weaker copy of the other sound', () => {
	for (const delay of [50, 150, 300, 600, 1000]) {
		for (let seed = 1; seed <= 10; seed++) {
			const remote = speech(seed);
			const found = run(echoOf(remote, delay), remote);
			assert.equal(found?.kind, 'echo', `delay ${delay}, seed ${seed}`);
			assert.ok(found.after < 40, `took ${found.after} s`);
		}
	}
});

test('leaves independent talk alone, also when both talk at once', () => {
	for (let seed = 1; seed <= 200; seed++) {
		assert.equal(run(speech(seed, 120), speech(seed + 1000, 120)), null, `seed ${seed}`);
	}
});

test('leaves turn taking alone', () => {
	for (let seed = 1; seed <= 50; seed++) {
		const remote = speech(seed, 120);
		// Answers only into the other one's pauses, shortly after they stop.
		const reply = speech(seed + 500, 120).map((v, i) => (remote.slice(Math.max(0, i - 10), i + 1).every((r) => r === QUIET) ? v : QUIET));
		assert.equal(run(reply, remote), null, `seed ${seed}`);
	}
});

test('leaves alone my own voice coming back, and someone talking next to me', () => {
	for (let seed = 1; seed <= 20; seed++) {
		const mine = speech(seed);
		assert.equal(run(mine, echoOf(mine, 250)), null, `seed ${seed}`);
	}
});

test('leaves a child talking over an echo alone', () => {
	for (let seed = 1; seed <= 20; seed++) {
		const remote = speech(seed);
		assert.equal(run(add(echoOf(remote, 250, 0.1), speech(seed + 300, 60, 0.3)), remote), null, `seed ${seed}`);
	}
});

test('hears nothing in silence, or in a copy nobody could hear', () => {
	const silent = Array(60 * SECONDS).fill(0);
	assert.equal(run(silent, silent), null);
	const remote = speech(1);
	assert.equal(run(silent, remote), null);
	assert.equal(run(echoOf(remote, 200, 0.001), remote), null);
});

test('forgets what it had after a gap', () => {
	const remote = speech(3);
	const mic = echoOf(remote, 200);
	const detector = createDetector();
	// A sample a second, as in a throttled page.
	for (let i = 0; i < mic.length; i++) assert.equal(detector.push({ t: i * 1000, mic: mic[i], remote: remote[i], tone: 0, hz: 0 }), null);
});

const loud = (seconds) => Array.from({ length: seconds * SECONDS }, (_, i) => 0.5 + 0.01 * Math.sin(i));
const nothing = (seconds) => Array(seconds * SECONDS).fill(0);

test('finds a howl', () => {
	const found = run(loud(10), nothing(10), () => ({ tone: 0.97, hz: 1800 }));
	assert.equal(found?.kind, 'howl');
	assert.ok(found.after >= 2.9 && found.after < 3.1);
});

test('does not take shouting, laughing, game noise or a short whistle for a howl', () => {
	// A long shout: loud and even, but its energy is spread over overtones.
	assert.equal(run(loud(10), nothing(10), () => ({ tone: 0.5, hz: 600 })), null);
	// Laughing and yelling: loud, rising and falling.
	assert.equal(run(speech(5, 60, 0.6), nothing(60), () => ({ tone: 0.9, hz: 500 })), null);
	// A melody or siren: pure tones that move.
	assert.equal(run(loud(10), nothing(10), (i) => ({ tone: 0.95, hz: 600 + (i % 40) * 20 })), null);
	// A pure but not very loud tone.
	assert.equal(run(loud(10).map((v) => v / 10), nothing(10), () => ({ tone: 0.97, hz: 1000 })), null);
	// Two seconds of whistling.
	assert.equal(run(loud(2), nothing(2), () => ({ tone: 0.97, hz: 1500 })), null);
});
