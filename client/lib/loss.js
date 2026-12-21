// Compare the same audio streams across samples. Joining or leaving must not
// change the result just because a cumulative counter appeared or disappeared.
export function audioLossDetector() {
  let previous = new Map();
  let bad = 0;
  return (reports) => {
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
    bad = total >= 50 && lost / total >= 0.15 ? bad + 1 : 0;
    return bad >= 2;
  };
}
