import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audioLossDetector, subscriptions } from '../client/lib/loss.js';

const stream = (packetsReceived, packetsLost, id = 'a', kind = 'audio') => ({
	id, kind, type: 'inbound-rtp', packetsReceived, packetsLost,
});

test('only sustained audio loss triggers camera suspension', () => {
	const sample = audioLossDetector();
	assert.equal(sample([stream(0, 0)], 0), 0);
	assert.equal(sample([stream(80, 20)], 0), 0);
	assert.equal(sample([stream(180, 20)], 0), 0);
	assert.equal(sample([stream(265, 35)], 0), 0);
	assert.equal(sample([stream(350, 50)], 0), 2);
});

test('loss ignores stream churn, video, resets and sparse audio', () => {
	const sample = audioLossDetector();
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
	const sample = audioLossDetector();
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
