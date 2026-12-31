/* Task String - the microphone's sound as 16 kHz mono, in pieces of 80 ms (an AudioWorklet, see voice.js). */
class Ear extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.at = 0; this.sum = 0; this.n = 0; this.out = new Float32Array(1280); this.len = 0; }
  process(inputs) {
    const c = inputs[0][0];
    if (!c) return true;
    // Every sample of the result is the average of the samples it stands for, which keeps out most of what is too high for it.
    for (let i = 0; i < c.length; i++) {
      this.sum += c[i]; this.n++; this.at++;
      if (this.at < this.step) continue;
      this.at -= this.step;
      this.out[this.len++] = this.sum / this.n; this.sum = 0; this.n = 0;
      if (this.len === this.out.length) { this.port.postMessage(this.out.slice()); this.len = 0; }
    }
    return true;
  }
}
registerProcessor('ear', Ear);
