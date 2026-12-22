import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cameraQuality } from '../client/lib/camera-quality.js';

const sample = (estimate) => [{ type: 'candidate-pair', state: 'succeeded', nominated: true, availableOutgoingBitrate: estimate }];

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
  assert.equal(quality([]), null);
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
