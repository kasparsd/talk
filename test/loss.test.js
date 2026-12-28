import assert from 'node:assert/strict';
import { test } from 'node:test';
import { downloadDetector, subscriptions } from '../client/lib/loss.js';

const stream = (packetsReceived, packetsLost, id = 'a', kind = 'audio') => ({
	id, kind, type: 'inbound-rtp', packetsReceived, packetsLost,
});

test('only sustained audio loss triggers camera suspension', () => {
	const sample = downloadDetector();
	assert.equal(sample([stream(0, 0)], 0), 0);
	assert.equal(sample([stream(80, 20)], 0), 0);
	assert.equal(sample([stream(180, 20)], 0), 0);
	assert.equal(sample([stream(265, 35)], 0), 0);
	assert.equal(sample([stream(350, 50)], 0), 2);
});

test('loss ignores stream churn, video, resets and sparse audio', () => {
	const sample = downloadDetector();
	for (let i = 0; i < 6; i++) {
		assert.equal(sample([
			stream(100, 100, String(i)),
			stream(10, i * 100, 'video', 'video'),
			stream(i, i, 'quiet'),
			stream(600 - i, i * 100, 'reset'),
		], 0), 0);
	}
});

test('sustained loss limits pictures before voices and recovery probes one step at a time', () => {
	const sample = downloadDetector();
	let received = 0, lost = 0, level = 0;
	function tick(loss) {
		received += 100 - loss;
		lost += loss;
		level = sample([stream(received, lost)], level);
		return level;
	}
	assert.deepEqual([0, 9, 9, 20, 20, 45, 45].map(tick), [0, 0, 1, 1, 2, 2, 3]);
	assert.deepEqual([0, 0, 7, 0, 0, 0].map(tick), [3, 3, 3, 3, 3, 2]);
	assert.deepEqual([0, 0, 0, 0, 0, 0].map(tick), [2, 2, 1, 1, 1, 0]);
});

test('each listener selects available remote speakers, skipping muted or missing tracks', () => {
	const peers = [1, 2, 3, 4].map(id => ({ id, audio: true, video: true }));
	peers[2].muted = true;
	peers[3].videoPaused = true;
	const order = [0, 4, 3, 2];
	assert.deepEqual(subscriptions(peers, order, 1), { camera: 3, voices: null });
	assert.deepEqual(subscriptions(peers, order, 2), { camera: null, voices: null });
	assert.deepEqual(subscriptions(peers, order, 3), { camera: null, voices: [4, 2] });
	assert.deepEqual(subscriptions(peers, [], 3).voices, [1, 2]);
});

// The server's clock is 5 s off. A report it sends arrives after `transit` ms.
const report = (sent, transit) => ({
	id: 'r', type: 'remote-outbound-rtp', remoteTimestamp: sent - 5000, timestamp: sent + transit,
});

test('a growing queue limits pictures without any loss, waits while it drains, then restores them', () => {
	const sample = downloadDetector();
	let sent = 0, level = 0;
	const tick = (transit) => (level = sample([report(sent += 2000, transit), stream(sent, 0)], level));
	assert.deepEqual([40, 40, 500, 900, 1300, 1700].map(tick), [0, 0, 0, 1, 1, 2]);
	assert.deepEqual([1200, 700, 400].map(tick), [2, 2, 2], 'draining');
	assert.deepEqual([50, 50, 50, 50, 50, 50].map(tick), [2, 2, 1, 1, 1, 0]);
});

test('a far away server, a short hiccup or an old report is not a queue', () => {
	const sample = downloadDetector();
	assert.deepEqual([600, 600, 610, 1200, 600, 620].map((transit, i) => sample([report(i * 2000, transit)], 0)), [0, 0, 0, 0, 0, 0]);
	const late = report(20000, 1500);
	assert.deepEqual([late, late, late].map((r) => sample([r], 0)), [0, 0, 0]);
});

test('delay that stays for good, such as another route, becomes the new normal', () => {
	const sample = downloadDetector();
	let level = 0;
	for (let i = 0; i < 60; i++) level = sample([report(i * 2000, i < 3 ? 40 : 600)], level);
	assert.equal(level, 0);
});

test('polls that see the same report again neither hide a queue nor count as one', () => {
	const sample = downloadDetector();
	const transits = [40, 1000, 1200, 1400];
	const levels = [];
	let level = 0;
	transits.forEach((transit, i) => {
		for (let poll = 0; poll < 2; poll++) levels.push(level = sample([report(i * 4000, transit)], level));
	});
	assert.deepEqual(levels, [0, 0, 0, 0, 1, 1, 1, 1]);
});

test('each failed try at more quality doubles the wait before the next, until one works', () => {
	const sample = downloadDetector();
	let sent = 0, level = 0;
	const tick = (transit) => (level = sample([report(sent += 2000, transit)], level));
	const queue = () => [500, 900].forEach(tick);
	const wait = () => {
		let readings = 0;
		while (level) { tick(40); readings++; }
		return readings;
	};
	tick(40);
	const waits = [];
	for (let i = 0; i < 5; i++) { queue(); waits.push(wait()); }
	assert.deepEqual(waits, [3, 6, 8, 8, 8]);
	for (let i = 0; i < 10; i++) tick(40);
	queue();
	assert.equal(wait(), 3);
});
