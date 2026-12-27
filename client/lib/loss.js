// Compare the same audio streams across samples. Joining or leaving must not
// change the result just because a cumulative counter appeared or disappeared.
export function audioLossDetector() {
  let previous = new Map();
  let bad = 0, good = 0;
  return (reports, level) => {
    const current = new Map();
    let received = 0;
    let lost = 0;
    for (const report of reports.values()) {
      if (report.type !== 'inbound-rtp' || report.kind !== 'audio') continue;
      const { id, packetsLost, packetsReceived } = report;
      if (!Number.isFinite(packetsLost) || !Number.isFinite(packetsReceived)) continue;
      current.set(id, report);
      const old = previous.get(id);
      if (!old || packetsReceived < old.packetsReceived) continue;
      received += packetsReceived - old.packetsReceived;
      lost += Math.max(0, packetsLost - old.packetsLost);
    }
    previous = current;
    const total = received + lost;
    const loss = total >= 20 ? lost / total : 0;
    const target = loss >= 0.3 ? 3 : loss >= 0.15 ? 2 : loss >= 0.08 ? 1 : 0;
    bad = target > level ? bad + 1 : 0;
    // Probe one step at a time, including after a long silence with DTX.
    good = level && loss < 0.06 ? good + 1 : 0;
    if (bad >= 2) {
      bad = 0;
      return target;
    }
    if (good >= 3) {
      good = 0;
      return level - 1;
    }
    return level;
  };
}

// Keep the most recent speakers first across pauses between words.
export function subscriptions(peers, speakers, level) {
  if (!level || level === 2) return { camera: null, voices: null };
  const ranked = [...new Set([...speakers, ...peers.map((p) => p.id)])];
  const active = (key, paused) => ranked.filter((id) =>
    peers.some((p) => p.id === id && p[key] && !p[paused]));
  return {
    camera: level === 1 ? active('video', 'videoPaused')[0] : null,
    voices: level === 3 ? active('audio', 'muted').slice(0, 2) : null,
  };
}
