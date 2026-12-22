import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameraQuality, outgoingEstimate, scoreEstimate } from '../client/lib/camera-quality.js';

const sample = (estimate) => estimate;
const report = (estimate) => [{ type: 'candidate-pair', state: 'succeeded', nominated: true, availableOutgoingBitrate: estimate }];

test('camera quality falls after sustained congestion and recovers slowly', () => {
  const policy = cameraQuality();
  const quality = (reports) => policy.sample(reports);
  assert.equal(quality(sample(300_000)), null);
  assert.equal(quality(sample(300_000)), 150_000);
  policy.applied(150_000);
  for (let i = 0; i < 5; i++) assert.equal(quality(sample(1_000_000)), null);
  assert.equal(quality(sample(1_000_000)), 500_000);
});

test('missing estimates and transient changes break a streak', () => {
  const quality = cameraQuality().sample;
  assert.equal(quality(sample(300_000)), null);
  assert.equal(quality(null), null);
  assert.equal(quality(sample(300_000)), null);
  assert.equal(quality(sample(500_000)), null);
  assert.equal(quality(sample(300_000)), null);
});

test('periodically probes recovery even if the estimate stays low', () => {
  const policy = cameraQuality();
  policy.applied(150_000);
  for (let i = 0; i < 11; i++) assert.equal(policy.sample(sample(200_000)), null);
  assert.equal(policy.sample(sample(200_000)), 500_000);
  policy.applied(500_000);
  assert.equal(policy.sample(sample(200_000)), null);
  assert.equal(policy.sample(sample(200_000)), 150_000);
});

test('only the selected connection\'s estimate counts', () => {
  assert.equal(outgoingEstimate(report(300_000)), 300_000);
  assert.equal(outgoingEstimate([]), null);
  assert.equal(outgoingEstimate([{ type: 'candidate-pair', state: 'waiting', nominated: true, availableOutgoingBitrate: 1 }]), null);
});

test('a loss-based score from the server stands in for a missing estimate', () => {
  assert.equal(scoreEstimate(null), null);
  assert.equal(scoreEstimate(10), 1_000_000);
  assert.equal(scoreEstimate(8), 600_000);
  assert.equal(scoreEstimate(5), 300_000);
  const policy = cameraQuality();
  assert.equal(policy.sample(scoreEstimate(5)), null);
  assert.equal(policy.sample(scoreEstimate(4)), 150_000);
});
