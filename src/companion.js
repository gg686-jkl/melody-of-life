// Listen to the instrument's own output. No microphone, network, score
// access or playback decisions in the analysis branch. Only spectral
// summaries survive each quarter second.
(function (root) {
'use strict';
const E = root.MelodyEar, R = root.MelodyReturns;
const installed = new WeakMap();
const worklet = `
class Tap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.port.onmessage = ({data}) => {
      this.start = data.start;
      this.run = data.run;
      this.index = 0;
      this.block = null;
    };
  }
  process(inputs) {
    const input = inputs[0];
    if (!input.length || this.start == null) return true;
    const size = Math.floor(sampleRate / 4);
    const end = currentFrame + input[0].length;
    if (end <= this.start) return true;
    if (this.start < currentFrame && !this.block) this.start = currentFrame;
    for (let i = Math.max(0, this.start - currentFrame); i < input[0].length; i++) {
      if (!this.block) this.block = input.map(() => new Float32Array(size));
      for (let c = 0; c < this.block.length; c++) this.block[c][this.index] = input[c][i];
      if (++this.index === size) {
        this.port.postMessage({run:this.run, block:this.block}, this.block.map(x => x.buffer));
        this.index = 0;
        this.block = null;
        this.start = currentFrame + i + 1;
      }
    }
    return true;
  }
}
registerProcessor('mol-listen', Tap);`;

async function install(ctx) {
  // file:// pages have an opaque origin. Use an inline module rather
  // than a blob:null URL so the listener also works from disk.
  await ctx.audioWorklet.addModule('data:text/javascript;base64,' + btoa(worklet));
}

class Companion {
  constructor() {
    this.run = 0;
    this.clear();
  }
  clear() {
    this.hold = false;
    this.returns = [];
    this.reset(0);
  }
  detach() {
    if (this.tap) {
      this.output.disconnect(this.tap);
      this.tap.port.onmessage = null;
      this.tap.port.close();
      this.tap = null;
    }
    this.output = null;
    this.clear();
  }
  async attach(output) {
    if (this.output === output) return;
    this.output = output;
    const ctx = output.context;
    if (!ctx.audioWorklet || !root.AudioWorkletNode) return;
    try {
      if (!installed.has(ctx)) installed.set(ctx, install(ctx));
      await installed.get(ctx);
      if (this.output !== output) return;
      this.tap = new AudioWorkletNode(ctx, 'mol-listen', { numberOfOutputs: 0 });
      this.tap.port.onmessage = ({data}) => {
        if (data.run !== this.run) return;
        const m = this.listener.push(E.frame(data.block, ctx.sampleRate, 0));
        if (m) this.add(m);
        if (this.hold && this.listener.pending) {
          this.hold = false;
          this.onrecognition?.();
        }
      };
      output.connect(this.tap);
    } catch (err) {
      this.tap = null;
      console.warn('Live listening unavailable. The offline ear is still available.', err);
    }
  }
  reset(t, audioTime) {
    this.run++;
    this.active = audioTime != null;
    this.listener = new R.Listener();
    this.listener.reset(t);
    if (this.tap) this.tap.port.postMessage({run: this.run,
      start: audioTime == null ? null : Math.round(this.output.context.sampleRate * audioTime)});
  }
  add(memory) {
    if (this.returns.some(m => m.at === memory.at && m.old === memory.old)) return;
    this.returns.unshift(memory);
    this.returns.length = Math.min(this.returns.length, 12);
    this.onchange?.();
  }
  read() {
    return { live: !!this.tap, armed: this.hold, expecting: this.listener.expectation(), returns: this.returns.map(R.describe) };
  }
}
root.MelodyCompanion = Companion;
})(globalThis);
