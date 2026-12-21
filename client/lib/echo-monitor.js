// Listens in on the microphone and on what the others send, without changing what is heard or sent.
// Levels are measured in an audio worklet, which keeps running when the page is behind a game.
import { createDetector } from './echo.js';

function tone(analyser, bins) {
  analyser.getFloatFrequencyData(bins);
  const power = Array.from(bins, (db) => 10 ** (db / 10));
  let total = 0;
  let peak = 2; // the lowest two bins are hum
  for (let i = 2; i < power.length; i++) {
    total += power[i];
    if (power[i] > power[peak]) peak = i;
  }
  let near = 0;
  for (let i = Math.max(2, peak - 3); i <= Math.min(power.length - 1, peak + 3); i++) near += power[i];
  return { tone: total ? near / total : 0, hz: (peak * analyser.context.sampleRate) / analyser.fftSize };
}

/**
 * Calls `onEcho` when the microphone track repeats the remote tracks or howls.
 * Returns the function that stops it. Does nothing where the browser cannot do this.
 */
export function watchEcho(micTrack, remoteTracks, onEcho) {
  let context;
  let closed = false;

  async function start() {
    context = new AudioContext();
    context.onstatechange = () => {
      if (!closed && context.state !== 'running') context.resume().catch(() => {});
    };
    await context.audioWorklet.addModule('/levels.js');
    if (closed) return;
    const source = (track) => context.createMediaStreamSource(new MediaStream([track]));
    const levels = new AudioWorkletNode(context, 'levels', { numberOfInputs: 2, numberOfOutputs: 0 });
    const analyser = new AnalyserNode(context, { fftSize: 2048, smoothingTimeConstant: 0 });
    const mic = source(micTrack);
    mic.connect(levels, 0, 0);
    mic.connect(analyser);
    for (const track of remoteTracks) source(track).connect(levels, 0, 1);
    const bins = new Float32Array(analyser.frequencyBinCount);
    const detector = createDetector();
    levels.port.onmessage = ({ data }) => {
      if (!closed && detector.push({ ...data, ...tone(analyser, bins) })) onEcho();
    };
    await context.resume();
  }

  function stop() {
    if (closed) return;
    closed = true;
    context?.close().catch(() => {});
  }

  start().catch((error) => {
    if (!closed) console.warn(error);
    stop();
  });

  return stop;
}
