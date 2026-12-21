// Echo and howl detection from the levels of this device's microphone and of the sound it plays.
// Pure, so it can be tested; lib/echo-monitor.js feeds it. It would rather miss an echo than mute
// a child who is only talking, so every condition here has to hold, for a long time.

export const STEP = 50; // ms between samples

const FLOOR = -60; // dBFS: everything quieter counts as silence
const MIC_ACTIVE = -50;
const REMOTE_AUDIBLE = -45;
const WINDOW = 80; // samples compared at once: 4 s
const MAX_LAG = 20; // samples: 1 s
const HOP = 20; // a window is judged every second
const CONFIRMATIONS = 5; // windows in a row
const MIN_CORRELATION = 0.85;
const MIN_EXPLAINED = 0.85; // share of the mic's sound that comes while the other sound was audible

const HOWL_LEVEL = -15; // dBFS, very loud
const HOWL_SAMPLES = 60; // 3 s without a break
const HOWL_TONE = 0.85; // share of the energy in one narrow peak
const HOWL_DRIFT = 0.03; // of the peak's frequency
const HOWL_RANGE = 4; // dB between quietest and loudest

const decibels = (level) => Math.max(FLOOR, 20 * Math.log10(level || 1e-9));

function deviation(values) {
  const mean = values.reduce((sum, v) => sum + v, 0) / values.length;
  return Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
}

function correlation(a, b) {
  let sa = 0, sb = 0, saa = 0, sbb = 0, sab = 0;
  for (let i = 0; i < a.length; i++) {
    sa += a[i];
    sb += b[i];
    saa += a[i] * a[i];
    sbb += b[i] * b[i];
    sab += a[i] * b[i];
  }
  const n = a.length;
  const spread = (n * saa - sa * sa) * (n * sbb - sb * sb);
  return spread > 0 ? (n * sab - sa * sb) / Math.sqrt(spread) : 0;
}

/** The lag at which the window of microphone samples repeats the other sound, or null. */
function echoLag(mic, remote) {
  // Room on both sides, to also compare with the microphone being *ahead* of the other sound.
  const heard = mic.slice(MAX_LAG, MAX_LAG + WINDOW);
  const played = (lag) => remote.slice(MAX_LAG - lag, MAX_LAG - lag + WINDOW);
  const active = heard.filter((v) => v > MIC_ACTIVE).length;
  if (active < WINDOW * 0.2 || deviation(heard) < 4) return null;

  let best = { r: 0, lag: 0 };
  for (let lag = 1; lag <= MAX_LAG; lag++) {
    const r = correlation(heard, played(lag));
    if (r > best.r) best = { r, lag };
  }
  if (best.r < MIN_CORRELATION) return null;

  const source = played(best.lag);
  if (source.filter((v) => v > REMOTE_AUDIBLE).length < WINDOW * 0.25 || deviation(source) < 6) return null;

  // Someone near me talking, or their device echoing me, puts my microphone first: not my echo.
  for (let lead = 0; lead <= MAX_LAG; lead++) {
    if (correlation(heard, played(-lead)) >= best.r) return null;
  }

  let explained = 0;
  for (let i = 0; i < WINDOW; i++) {
    if (heard[i] <= MIC_ACTIVE) continue;
    const at = MAX_LAG + i - best.lag;
    if (remote.slice(Math.max(0, at - 2), at + 3).some((v) => v > REMOTE_AUDIBLE)) explained++;
  }
  return explained >= active * MIN_EXPLAINED ? best.lag : null;
}

/**
 * Takes one sample per STEP: `t` in ms, `mic` and `remote` as linear RMS levels, `tone` the share
 * of the microphone's energy in its strongest frequency `hz`. Answers 'echo', 'howl' or null.
 */
export function createDetector() {
  let mic, remote, last, since, hits, lag, howl;

  function reset() {
    mic = [];
    remote = [];
    howl = [];
    since = hits = 0;
    last = lag = null;
  }
  reset();

  function howling(sample, level) {
    const first = howl[0];
    const steady =
      level > HOWL_LEVEL && sample.tone >= HOWL_TONE && (!first || Math.abs(sample.hz - first.hz) <= first.hz * HOWL_DRIFT);
    if (!steady) howl = [];
    else howl.push({ level, hz: sample.hz });
    if (howl.length < HOWL_SAMPLES) return false;
    const levels = howl.map((s) => s.level);
    if (Math.max(...levels) - Math.min(...levels) <= HOWL_RANGE) return true;
    howl.shift();
    return false;
  }

  return {
    push(sample) {
      // After a gap (a suspended or throttled page) old samples say nothing about new ones.
      if (last !== null && sample.t - last > STEP * 3) reset();
      last = sample.t;

      const level = decibels(sample.mic);
      if (howling(sample, level)) {
        reset();
        return 'howl';
      }

      mic.push(level);
      remote.push(decibels(sample.remote));
      if (mic.length > WINDOW + 2 * MAX_LAG) {
        mic.shift();
        remote.shift();
      }
      if (mic.length < WINDOW + 2 * MAX_LAG || ++since < HOP) return null;
      since = 0;

      const found = echoLag(mic, remote);
      hits = found === null ? 0 : lag !== null && Math.abs(found - lag) <= 1 ? hits + 1 : 1;
      lag = found;
      if (hits < CONFIRMATIONS) return null;
      reset();
      return 'echo';
    },
  };
}
