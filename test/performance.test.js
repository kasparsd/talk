import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mediaSample } from '../client/lib/performance.js';
import { mediaStats } from '../src/stats.js';

test('performance samples weight audio quality by packets and samples, and distinguish screen shares', () => {
	const sample = mediaSample();
	const reports = (n) => [
		{ type: 'candidate-pair', state: 'succeeded', nominated: true, currentRoundTripTime: 0.045, address: 'secret' },
		{ type: 'inbound-rtp', kind: 'audio', id: 'secret', totalAudioEnergy: n, packetsReceived: 90 * n, packetsLost: 10 * n, jitter: 0.01,
			totalSamplesReceived: 1000 * n, concealedSamples: 50 * n, bytesReceived: 1000 * n },
		{ type: 'inbound-rtp', kind: 'audio', id: 'b', packetsReceived: 100 * n, packetsLost: 0, jitter: 0.02,
			totalSamplesReceived: 1500 * n, concealedSamples: 0 },
		{ type: 'inbound-rtp', kind: 'video', id: 'c', packetsReceived: 95 * n, packetsLost: 5 * n, framesDecoded: 40 * n, freezeCount: n, framesDropped: 2 * n, totalDecodeTime: 0.01 * n },
		{ type: 'inbound-rtp', kind: 'video', id: 'd', framesDecoded: 60 * n, trackIdentifier: 'secret', bytesReceived: 9000 * n },
		{ type: 'outbound-rtp', kind: 'video', id: 'c', framesEncoded: 30 * n, totalEncodeTime: 0.025 * n, bytesSent: 5000 * n },
	].map((r) => ({ ...r, timestamp: n * 2000 }));
	const screens = new Set(['secret']);
	assert.equal(sample(reports(1), screens), null);
	const result = sample(reports(2), screens);
	assert.deepEqual(result, {
		receive_kbps: 40, send_kbps: 20, audio_streams: 2, audible_streams: 1, cameras: 1, screens: 1,
		decoded_fps: 50, encoded_fps: 15, dropped_frames: 2, freezes: 1,
		decode_ms: 10, encode_ms: 25, jitter_ms: 20, rtt_ms: 45, audio_loss_pct: 5, video_loss_pct: 5, concealed_pct: 2,
	});
});

test('missing counters, new streams and stale reports do not produce bogus rates', () => {
	const sample = mediaSample();
	const stream = { id: 'a', type: 'inbound-rtp', kind: 'audio', timestamp: 1000, packetsReceived: 20 };
	sample([stream]);
	const result = sample([stream, { ...stream, id: 'b', timestamp: 2000, bytesReceived: 9000 }]);
	assert.equal(result.audio_streams, 0);
	assert.equal(result.receive_kbps, 0);
	assert.equal(result.audio_loss_pct, null);
	assert.equal(result.concealed_pct, null);
	assert.equal(result.rtt_ms, null);
});

test('simultaneous monitoring reads share one worker request and tolerate closed transports', async () => {
	let reads = 0;
	const worker = { getResourceUsage: async () => {
		reads++;
		return { ru_utime: 1500, ru_stime: 100, ru_maxrss: 2048 };
	} };
	const transports = [
		{ getStats: async () => [{ recvBitrate: 100, sendBitrate: 500 }] },
		{ getStats: async () => [{ recvBitrate: 200, sendBitrate: 300 }] },
		{ getStats: async () => { throw new Error('closed'); } },
	];
	const read = mediaStats(worker, [{ peers: [{ transports }] }]);
	const [first, second] = await Promise.all([read(), read()]);
	assert.equal(reads, 1);
	assert.equal(first, second);
	assert.deepEqual(first, {
		worker_cpu_seconds_total: 1.6, worker_peak_memory_bytes: 2097152,
		media_receive_bits_per_second: 300, media_send_bits_per_second: 800,
	});
});

test('intentional voice limits exclude synthetic silence but a missing active stream still counts', () => {
	const sample = mediaSample();
	const reports = n => [1, 2, 3].map(ssrc => ({
		type: 'inbound-rtp', kind: 'audio', id: String(ssrc), ssrc, timestamp: n * 2000,
		totalSamplesReceived: 1000 * n, concealedSamples: ssrc === 1 ? 0 : 1000 * n,
		packetsReceived: ssrc === 1 ? 50 * n : 0,
	}));
	sample(reports(1));
	assert.equal(sample(reports(2), new Set(), new Set([3])).concealed_pct, 50);
	assert.equal(sample(reports(3)).concealed_pct, 50);
	assert.equal(sample(reports(4)).concealed_pct, 66.67);
});
