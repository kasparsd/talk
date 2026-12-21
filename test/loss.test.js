import assert from 'node:assert/strict';
import { test } from 'node:test';
import { audioLossDetector } from '../client/lib/loss.js';

const stream = (packetsReceived, packetsLost, id = 'a', kind = 'audio') => ({
	id, kind, type: 'inbound-rtp', packetsReceived, packetsLost,
});

test('only sustained audio loss triggers camera suspension', () => {
	const sample = audioLossDetector();
	assert.equal(sample([stream(0, 0)]), false);
	assert.equal(sample([stream(80, 20)]), false);
	assert.equal(sample([stream(180, 20)]), false);
	assert.equal(sample([stream(265, 35)]), false);
	assert.equal(sample([stream(350, 50)]), true);
});

test('loss ignores stream churn, video, resets and sparse audio', () => {
	const sample = audioLossDetector();
	for (let i = 0; i < 6; i++) {
		assert.equal(sample([
			stream(100, 100, String(i)),
			stream(10, i * 100, 'video', 'video'),
			stream(i, i, 'quiet'),
			stream(600 - i, i * 100, 'reset'),
		]), false);
	}
});
