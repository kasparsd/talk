const WINDOW = 60_000; // how far back the quickest report is looked for
const LATE = 300; // milliseconds: more than this behind the quickest is a queue

/**
 * How many milliseconds longer than at its best the server's data now takes to arrive, or null without news.
 * A router can hold packets instead of dropping them, which makes voices late with nothing lost. The server puts
 * its own clock in its sender reports. The two clocks need not agree: only the change counts. Unlike a round trip
 * this leaves out our own upload, which taking fewer pictures would not help.
 */
export function delayDetector() {
  let seen = new Map();
  let history = [];
  return (reports) => {
    const current = new Map();
    let latest = null;
    for (const report of reports.values()) {
      const { id, type, timestamp, remoteTimestamp } = report;
      if (type !== 'remote-outbound-rtp' || !Number.isFinite(timestamp) || !Number.isFinite(remoteTimestamp)) continue;
      current.set(id, remoteTimestamp);
      if (!seen.has(id) || seen.get(id) === remoteTimestamp) continue;
      if (!latest || timestamp > latest.time) latest = { time: timestamp, transit: timestamp - remoteTimestamp };
    }
    seen = current;
    if (!latest) return null;
    history = [...history.filter(({ time }) => time > latest.time - WINDOW), latest];
    return latest.transit - Math.min(...history.map(({ transit }) => transit));
  };
}

// Compare the same audio streams across samples. Joining or leaving must not
// change the result just because a cumulative counter appeared or disappeared.
export function downloadDetector() {
  let previous = new Map();
  const measureDelay = delayDetector();
  let delay = 0;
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
    const fresh = measureDelay(reports);
    // A queue that is already shrinking needs no further cut, only time.
    const queueing = fresh > LATE && fresh >= delay;
    delay = fresh ?? delay;
    const target = Math.max(
      loss >= 0.3 ? 3 : loss >= 0.15 ? 2 : loss >= 0.08 ? 1 : 0,
      queueing ? Math.min(level + 1, 3) : 0,
    );
    bad = target > level ? bad + 1 : 0;
    // Probe one step at a time, including after a long silence with DTX.
    good = level && loss < 0.06 && delay <= LATE ? good + 1 : 0;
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
