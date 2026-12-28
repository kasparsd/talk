const WINDOW = 60_000; // how far back the quickest report is looked for
const PATIENCE = 3;
const MAX_PATIENCE = 8;
const TRIAL = 5; // readings after which having tried more counts as having worked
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
      if (seen.get(id) === remoteTimestamp) continue;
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
  let bad = 0, late = 0, good = 0;
  let patience = PATIENCE; // good readings before trying more
  let sinceMore = Infinity; // readings since more was tried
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
    // A queue that is already shrinking needs no further cut, only time. Reports can come less often than
    // this looks: without a new one there is nothing to count, and nothing to forget either.
    if (fresh !== null) late = fresh > LATE && fresh >= delay ? late + 1 : 0;
    delay = fresh ?? delay;
    const target = loss >= 0.3 ? 3 : loss >= 0.15 ? 2 : loss >= 0.08 ? 1 : 0;
    bad = target > level ? bad + 1 : 0;
    // Probe one step at a time, including after a long silence with DTX.
    good = level && loss < 0.06 && delay <= LATE ? good + 1 : 0;
    if (++sinceMore === TRIAL) patience = PATIENCE;
    if (bad >= 2 || (late >= 2 && level < 3)) {
      // Every failed try breaks up the voices again, so the next one waits twice as long.
      if (sinceMore < TRIAL) patience = Math.min(patience * 2, MAX_PATIENCE);
      sinceMore = Infinity;
      const next = bad >= 2 ? target : level + 1;
      bad = late = 0;
      return next;
    }
    if (good >= patience) {
      good = sinceMore = 0;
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
