// Short chimes for people coming and going, for when Talk is not what is on screen.
// Synthesized, so there is nothing to load.
const NOTES = { join: [523, 784], leave: [587, 392] }; // up for hello, down for bye
const LENGTH = 0.18;
const GAP = 1000; // one chime when many arrive at once, as after a server restart

let context;
const last = {};

/** Browsers let sound start only from a press, so call this from one. */
export function unlockSounds() {
  context ??= new AudioContext();
  if (context.state !== 'running') context.resume().catch(() => {});
}

// Any later press does too: a page that rejoined by itself has had none yet.
globalThis.document?.addEventListener('pointerdown', unlockSounds);

export function chime(kind) {
  // Skipped rather than queued: a late chime would be about someone long gone.
  if (context?.state !== 'running' || Date.now() - (last[kind] ?? 0) < GAP) return;
  last[kind] = Date.now();
  NOTES[kind].forEach((frequency, i) => {
    const start = context.currentTime + i * LENGTH * 0.7;
    const tone = new OscillatorNode(context, { frequency, type: 'sine' });
    const volume = new GainNode(context, { gain: 0 });
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(0.15, start + 0.02);
    volume.gain.exponentialRampToValueAtTime(0.001, start + LENGTH);
    tone.connect(volume).connect(context.destination);
    tone.start(start);
    tone.stop(start + LENGTH);
  });
}
