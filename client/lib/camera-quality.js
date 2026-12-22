// Use only the selected connection's estimate. Missing estimates are not evidence of congestion.
export function cameraQuality() {
  let low = false;
  let bad = 0;
  let good = 0;
  let lowSamples = 0;
  return {
    sample(reports) {
      let estimate;
      for (const report of reports.values()) {
        if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.nominated && Number.isFinite(report.availableOutgoingBitrate)) {
          estimate = report.availableOutgoingBitrate;
          break;
        }
      }
      if (estimate == null) {
        bad = good = lowSamples = 0;
        return null;
      }
      bad = estimate < 400_000 ? bad + 1 : 0;
      good = estimate > 900_000 ? good + 1 : 0;
      if (low) lowSamples++;
      if (!low && bad >= 2) return 150_000;
      // A low send cap can itself prevent the estimate from rising. Periodically
      // try the normal cap so the transport has a chance to probe again.
      if (low && (good >= 6 || lowSamples >= 12)) return 500_000;
      return null;
    },
    applied(bitrate) {
      low = bitrate === 150_000;
      bad = good = lowSamples = 0;
    },
  };
}
