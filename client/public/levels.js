// Audio worklet for lib/echo-monitor.js: the loudness of two inputs, every 50 ms.
class Levels extends AudioWorkletProcessor {
  sums = [0, 0];
  frames = 0;

  process(inputs) {
    for (let i = 0; i < 2; i++) {
      for (const value of inputs[i][0] ?? []) this.sums[i] += value * value;
    }
    this.frames += 128;
    if (this.frames >= sampleRate / 20) {
      const [mic, remote] = this.sums.map((sum) => Math.sqrt(sum / this.frames));
      this.port.postMessage({ t: currentTime * 1000, mic, remote });
      this.sums = [0, 0];
      this.frames = 0;
    }
    return true;
  }
}

registerProcessor('levels', Levels);
