export const LOW = 150_000;
export const NORMAL = 500_000;

/** The browser's own estimate of how much it can send, from getStats(). Only some browsers report it. */
export function outgoingEstimate(reports) {
  for (const report of reports.values()) {
    if (report.type === 'candidate-pair' && report.state === 'succeeded' && report.nominated && Number.isFinite(report.availableOutgoingBitrate)) {
      return report.availableOutgoingBitrate;
    }
  }
  return null;
}

/**
 * For browsers that report no estimate: the server's score for the camera as it arrives, 0 to 10, put on the
 * same scale. Loss shows up as a lower score, so it takes the place of a bandwidth figure it cannot give.
 */
export function scoreEstimate(score) {
  if (!Number.isFinite(score)) return null;
  return score <= 6 ? 300_000 : score >= 9 ? 1_000_000 : 600_000;
}

// An estimate in bits per second, or null when there is none: no estimate is not evidence of congestion.
export function cameraQuality() {
  let low = false;
  let bad = 0;
  let good = 0;
  let lowSamples = 0;
  return {
    sample(estimate) {
      if (!Number.isFinite(estimate)) {
        bad = good = lowSamples = 0;
        return null;
      }
      bad = estimate < 400_000 ? bad + 1 : 0;
      good = estimate > 900_000 ? good + 1 : 0;
      if (low) lowSamples++;
      if (!low && bad >= 2) return LOW;
      // A low send cap can itself prevent the estimate from rising. Periodically
      // try the normal cap so the transport has a chance to probe again.
      if (low && (good >= 6 || lowSamples >= 12)) return NORMAL;
      return null;
    },
    applied(bitrate) {
      low = bitrate === LOW;
      bad = good = lowSamples = 0;
    },
  };
}
