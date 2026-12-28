// Only return numbers. RTCStatsReport also contains network addresses, identifiers and certificates.
export function mediaSample() {
  let previous = new Map();
  return (reports, screens, pausedMics = new Set()) => {
    const current = new Map();
    const result = {
      receive_kbps: 0, send_kbps: 0, audio_streams: 0, audible_streams: 0, cameras: 0, screens: 0,
      decoded_fps: 0, encoded_fps: 0, dropped_frames: 0, freezes: 0,
      decode_ms: 0, encode_ms: 0, jitter_ms: null, rtt_ms: null,
    };
    let received = 0, lost = 0, samples = 0, concealed = 0, videoReceived = 0, videoLost = 0;
    for (const report of reports) {
      const { id, type, kind } = report;
      if (type === 'candidate-pair' && report.state === 'succeeded' && report.nominated && Number.isFinite(report.currentRoundTripTime)) {
        result.rtt_ms = Math.max(result.rtt_ms, report.currentRoundTripTime * 1000);
      }
      if (type !== 'inbound-rtp' && type !== 'outbound-rtp') continue;
      // Ignore synthetic silence on intentionally paused subscriptions. A real outage still counts.
      if (type === 'inbound-rtp' && kind === 'audio' &&
          (pausedMics.has(report.trackIdentifier) || pausedMics.has(report.ssrc))) continue;
      const key = type + id;
      current.set(key, report);
      const old = previous.get(key);
      if (!old || report.timestamp <= old.timestamp) continue;
      const seconds = (report.timestamp - old.timestamp) / 1000;
      const delta = (field) => Math.max(0, report[field] - old[field]) || 0;
      if (type === 'outbound-rtp') {
        result.send_kbps += delta('bytesSent') * 8 / 1000 / seconds;
        result.encoded_fps += delta('framesEncoded') / seconds;
        result.encode_ms += delta('totalEncodeTime') * 1000;
        continue;
      }
      result.receive_kbps += delta('bytesReceived') * 8 / 1000 / seconds;
      if (kind === 'audio') {
        if (delta('totalAudioEnergy')) result.audible_streams++;
        if (delta('packetsReceived')) {
          result.audio_streams++;
          if (Number.isFinite(report.jitter)) result.jitter_ms = Math.max(result.jitter_ms, report.jitter * 1000);
        }
        if (Number.isFinite(report.packetsLost) && Number.isFinite(old.packetsLost)) {
          received += delta('packetsReceived');
          lost += delta('packetsLost');
        }
        if (Number.isFinite(report.concealedSamples) && Number.isFinite(old.concealedSamples)) {
          samples += delta('totalSamplesReceived');
          concealed += delta('concealedSamples');
        }
      } else if (kind === 'video') {
        if (Number.isFinite(report.packetsLost) && Number.isFinite(old.packetsLost)) {
          videoReceived += delta('packetsReceived');
          videoLost += delta('packetsLost');
        }
        const frames = delta('framesDecoded');
        if (frames) result[screens.has(report.trackIdentifier) || screens.has(report.ssrc) ? 'screens' : 'cameras']++;
        result.decoded_fps += frames / seconds;
        result.dropped_frames += delta('framesDropped');
        result.freezes += delta('freezeCount');
        result.decode_ms += delta('totalDecodeTime') * 1000;
      }
    }
    const ready = previous.size > 0;
    previous = current;
    result.audio_loss_pct = received + lost ? 100 * lost / (received + lost) : null;
    result.video_loss_pct = videoReceived + videoLost ? 100 * videoLost / (videoReceived + videoLost) : null;
    result.concealed_pct = samples ? 100 * concealed / samples : null;
    for (const [key, value] of Object.entries(result)) {
      if (value !== null) result[key] = Math.round(value * 100) / 100;
    }
    return ready ? result : null;
  };
}
