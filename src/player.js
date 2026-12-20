/* Melody of Life · the player
 *
 * Schedules a compiled piece onto the audio clock a little ahead of time.
 * Piece time can jump (seek), repeat (stay) or have its future replaced
 * (a variation) while what is already sounding keeps sounding.
 */
(function (root) {
'use strict';
const A = root.MelodyAudio;
const LOOKAHEAD = 0.32;
const JOIN_WINDOW = 24;

function lowerBound(list, t) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].t < t) lo = mid + 1; else hi = mid; }
  return lo;
}

class Player {
  constructor() {
    this.ctx = null;
    this.c = null;
    this.engine = null;
    this.playing = false;
    this.position = 0;
    this.active = new Map();     // handle -> { s, when }
    this.segments = [];          // [{ audio, piece }]: how audio time maps to piece time
    this.loop = null;
    this.dirty = true;
    this.timer = null;
    this.volume = 1;
    this.mix = 'full';
    this.on = {};
    this.ear = new root.MelodyCompanion();
    this.ear.onrecognition = () => this.pause();
  }
  emit(name, ...args) { (this.on[name] || []).forEach((f) => f(...args)); }
  listen(name, f) { (this.on[name] = this.on[name] || []).push(f); }

  context() {
    if (!this.ctx) {
      const AC = root.AudioContext || root.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'playback' });
    }
    return this.ctx;
  }

  load(compiled, at = 0) {
    this.ear.detach();
    this.hush();
    this.c = compiled;
    this.loop = null;
    this.position = Math.max(0, at);
    if (this.engine) { try { this.engine.out.disconnect(); } catch (e) { /* fine */ } }
    this.engine = null;
    this.dirty = true;
    this.long = compiled.sounds.filter((s) => s.d > JOIN_WINDOW);
  }

  build() {
    if (this.engine) return;
    this.engine = new A.Engine(this.context(), this.c, { analyser: true, volume: this.volume });
    if (this.mix !== 'full') this.engine.setMix(this.mix, true);
  }

  setMix(mode) {
    if (mode !== this.mix) {
      this.ear.clear();
      if (this.playing) this.ear.reset(this.now(), this.ctx.currentTime);
    }
    this.mix = this.c?.hasLead ? mode : 'full';
    this.engine?.setMix(this.mix, !this.playing);
  }

  now() {
    if (!this.playing || !this.ctx) return this.position;
    const ct = this.ctx.currentTime;
    let seg = null;
    for (let i = this.segments.length - 1; i >= 0; i--) { if (this.segments[i].audio <= ct) { seg = this.segments[i]; break; } }
    if (!seg) return this.segments.length ? this.segments[0].piece : this.position;
    return seg.piece + (ct - seg.audio);
  }

  async play() {
    if (!this.c) return;
    const ctx = this.context();
    this.build();
    if (this.playing) return;
    if (this.end && this.position >= this.end) this.position = 0;
    if (!this.dirty && ctx.state === 'suspended') {
      // A mix change while paused clears the ear. An ordinary pause
      // must preserve its prediction until the next notes arrive.
      if (!this.ear.active) this.ear.reset(this.position, ctx.currentTime);
      await ctx.resume();
      this.playing = true;
      this.startTimer();
      this.emit('state', true);
      return;
    }
    if (ctx.state === 'suspended') await ctx.resume();
    const engine = this.engine;
    await Promise.all([A.prepare(ctx, this.c, true), this.ear.attach(engine.out)]);
    if (engine !== this.engine || this.playing) return;
    this.hush();
    this.playing = true;
    this.dirty = false;
    this.startFrom(this.position, ctx.currentTime + 0.08);
    this.startTimer();
    this.emit('state', true);
  }

  async pause() {
    if (!this.playing) return;
    this.position = this.now();
    this.playing = false;
    this.stopTimer();
    if (this.ctx) await this.ctx.suspend();
    this.emit('state', false);
  }

  toggle() { return this.playing ? this.pause() : this.play(); }

  get end() { return this.c ? (isFinite(this.c.duration) ? this.c.duration + 3.5 : Infinity) : 0; }

  startFrom(t, when) {
    const E = this.engine;
    this.earPosition = t;
    this.ear.reset(t, when);
    this.segments = [{ audio: when, piece: t }];
    this.schedAudio = when;
    this.schedPiece = t;
    this.idx = lowerBound(this.c.sounds, t);
    this.pidx = lowerBound(this.c.params, t);
    E.settle(t, when);
    this.join(t, when);
  }

  // sounds already under way at piece time t start part-way through
  join(t, when, onlyVoices) {
    const S = this.c.sounds;
    const seen = new Set();
    const consider = (s) => {
      if (seen.has(s) || s.muted || s.t >= t || s.t + s.d <= t + 0.04) return;
      if (onlyVoices && !onlyVoices.includes(s.v)) return;
      seen.add(s);
      const h = this.engine.play(s, when, t - s.t);
      if (h) this.active.set(h, { s, when });
    };
    for (let i = lowerBound(S, t - JOIN_WINDOW); i < S.length && S[i].t < t; i++) consider(S[i]);
    for (const s of this.long || []) consider(s);
  }

  startTimer() {
    this.stopTimer();
    this.tick();
    this.timer = setInterval(() => this.tick(), 25);
  }
  stopTimer() { if (this.timer) clearInterval(this.timer); this.timer = null; }

  tick() {
    if (!this.playing || !this.c) return;
    const ctx = this.ctx, E = this.engine;
    const S = this.c.sounds, P = this.c.params;
    const horizon = ctx.currentTime + LOOKAHEAD;
    // A loop or a jump is not a musical return.
    const pos = this.now();
    if (pos < this.earPosition - 0.05) this.ear.reset(pos, ctx.currentTime);
    this.earPosition = pos;
    let guard = 0;
    while (this.schedAudio < horizon && guard++ < 50) {
      let pieceEnd = this.schedPiece + (horizon - this.schedAudio);
      let wrap = false;
      if (this.loop && this.schedPiece < this.loop.b && pieceEnd >= this.loop.b) { pieceEnd = this.loop.b; wrap = true; }
      while (this.idx < S.length && S[this.idx].t < pieceEnd) {
        const s = S[this.idx++];
        if (s.muted || s.t < this.schedPiece - 1e-6) continue;
        const when = this.schedAudio + (s.t - this.schedPiece);
        const late = Math.max(0, ctx.currentTime - when);
        const h = E.play(s, when + late, late);
        if (h) this.active.set(h, { s, when: when + late });
      }
      while (this.pidx < P.length && P[this.pidx].t < pieceEnd) {
        const p = P[this.pidx++];
        E.automate(p, Math.max(ctx.currentTime, this.schedAudio + (p.t - this.schedPiece)));
      }
      this.schedAudio += pieceEnd - this.schedPiece;
      this.schedPiece = pieceEnd;
      if (wrap) {
        const a = this.loop.a;
        this.segments.push({ audio: this.schedAudio, piece: a });
        if (this.segments.length > 6) this.segments.splice(0, this.segments.length - 6);
        this.schedPiece = a;
        this.idx = lowerBound(S, a);
        this.pidx = lowerBound(P, a);
        E.settle(a, this.schedAudio);
        this.join(a, this.schedAudio);
      }
    }
    for (const [h, info] of this.active) if (h.end < ctx.currentTime - 0.1) this.active.delete(h);
    const t = this.now();
    if (!this.loop && t >= this.end) {
      this.position = 0;
      this.playing = false;
      this.stopTimer();
      this.hush();
      this.dirty = true;
      this.emit('state', false);
      this.ear.hold = false;
      this.ear.reset();
      this.emit('ended');
    }
  }

  // silence everything that is sounding or scheduled
  hush(filter) {
    const at = this.ctx ? this.ctx.currentTime : 0;
    for (const [h, info] of this.active) {
      if (filter && !filter(info)) continue;
      h.stop(at);
      this.active.delete(h);
    }
  }

  seek(t) {
    if (!this.c) return;
    t = Math.max(0, Math.min(t, isFinite(this.c.duration) ? this.c.duration : t));
    if (this.loop && (t < this.loop.a - 0.5 || t > this.loop.b + 0.5)) this.loop = null;
    if (!this.playing) {
      this.position = t;
      this.dirty = true;
      this.hush();
      this.emit('seek', t);
      return;
    }
    this.hush();
    this.startFrom(t, this.ctx.currentTime + 0.07);
    this.emit('seek', t);
  }

  // a new version of the piece; what has sounded stays, the future is replaced.
  // voices: indexes of voices whose sound changes now (a swap, a mute), or null
  replace(compiled, voices) {
    const old = this.c;
    if (this.playing) A.prepare(this.ctx, compiled, true);
    this.ear.clear();
    if (this.playing) this.ear.reset(this.now(), this.ctx.currentTime);
    this.c = compiled;
    this.long = compiled.sounds.filter((s) => s.d > JOIN_WINDOW);
    if (this.engine) {
      this.engine.c = compiled;
      compiled.voices.forEach((v, i) => { if (!old.voices[i] || old.voices[i].muted !== v.muted) this.engine.setMute(i, v.muted); });
    }
    if (!this.playing || !this.engine) { this.dirty = true; return; }
    const ct = this.ctx.currentTime;
    const t = this.now();
    this.hush((info) => info.when > ct + 0.004 || (voices && voices.includes(info.s.v)));
    this.segments = this.segments.filter((sg) => sg.audio <= ct);
    if (!this.segments.length) this.segments = [{ audio: ct, piece: t }];
    const when = ct + 0.03;
    this.schedAudio = when;
    this.schedPiece = t + 0.03;
    this.idx = lowerBound(compiled.sounds, this.schedPiece);
    this.pidx = lowerBound(compiled.params, this.schedPiece);
    if (voices && voices.length) this.join(this.schedPiece, when, voices);
  }

  setLoop(a, b) {
    this.loop = { a, b };
    if (!this.playing) return;
    const ct = this.ctx.currentTime;
    if (this.schedPiece > b) {
      const t = this.now();
      this.hush((info) => info.when > ct + 0.004 && info.s.t >= b);
      this.segments = this.segments.filter((sg) => sg.audio <= ct);
      this.schedAudio = ct + 0.01;
      this.schedPiece = t + 0.01;
      this.idx = lowerBound(this.c.sounds, this.schedPiece);
      this.pidx = lowerBound(this.c.params, this.schedPiece);
      if (t >= b) this.seek(a);
    }
  }
  clearLoop() {
    this.loop = null;
    // The scheduler may have queued the next turn just before the listener
    // chose to leave. Resume at the boundary without replaying that turn.
    if (!this.playing) return;
    const ct = this.ctx.currentTime;
    const wrap = this.segments.findIndex(seg => seg.audio > ct);
    if (wrap < 1) return;
    const prev = this.segments[wrap - 1];
    const boundary = this.segments[wrap].audio;
    this.hush(info => info.when >= boundary);
    this.segments.length = wrap;
    this.schedAudio = boundary;
    this.schedPiece = prev.piece + (boundary - prev.audio);
    this.idx = lowerBound(this.c.sounds, this.schedPiece - 1e-6);
    this.pidx = lowerBound(this.c.params, this.schedPiece - 1e-6);
    this.engine.settle(this.schedPiece, boundary);
    this.tick();
  }

  level() {
    if (!this.engine || !this.engine.analyser || !this.playing) return 0;
    const an = this.engine.analyser;
    const buf = this.buf || (this.buf = new Float32Array(an.fftSize));
    an.getFloatTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
    return Math.sqrt(sum / buf.length);
  }

  setVolume(v) {
    this.volume = v;
    if (this.engine) this.engine.out.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }
}

// render a stretch of the piece to an AudioBuffer, faster than real time
async function render(c, from, to, opts = {}) {
  const sr = opts.sampleRate || 44100;
  const tail = opts.tail != null ? opts.tail : 4;
  const len = Math.max(0.5, to - from) + tail;
  const OAC = root.OfflineAudioContext || root.webkitOfflineAudioContext;
  const ctx = new OAC(2, Math.ceil(len * sr), sr);
  await A.prepare(ctx, c);
  const E = new A.Engine(ctx, c);
  if (opts.mix && c.hasLead) E.setMix(opts.mix, true);
  E.settle(from, 0);
  for (const p of c.params) if (p.t >= from && p.t < to) E.automate(p, p.t - from);
  const S = c.sounds;
  for (let i = lowerBound(S, from - JOIN_WINDOW); i < S.length && S[i].t < from; i++) {
    const s = S[i];
    if (!s.muted && s.t + s.d > from + 0.04) E.play(s, 0, from - s.t);
  }
  for (const s of S) if (s.d > JOIN_WINDOW && s.t < from - JOIN_WINDOW && s.t + s.d > from && !s.muted) E.play(s, 0, from - s.t);
  let idx = lowerBound(S, from);
  const step = 3;
  const feed = (upto) => {
    while (idx < S.length && S[idx].t < Math.min(upto, to)) {
      const s = S[idx++];
      if (!s.muted) E.play(s, s.t - from, 0);
    }
  };
  feed(from + step * 2);
  for (let t = step; t < len - 0.05; t += step) {
    const tt = t;
    ctx.suspend(tt).then(() => {
      feed(from + tt + step * 2);
      if (opts.progress) opts.progress(tt / len);
      ctx.resume();
    });
  }
  const buf = await ctx.startRendering();
  // soften the cut edges of an excerpt
  const fadeIn = from > 0.05 ? Math.floor(0.04 * sr) : 0;
  const cutEnd = isFinite(c.duration) && to < c.duration - 0.1;
  const fadeOut = cutEnd ? Math.floor(Math.min(2.5, tail) * sr) : 0;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < fadeIn; i++) d[i] *= i / fadeIn;
    if (fadeOut) {
      const startI = Math.floor((to - from) * sr);
      for (let i = startI; i < d.length; i++) {
        const k = i - startI;
        d[i] *= k < fadeOut ? Math.cos((k / fadeOut) * Math.PI * 0.5) : 0;
      }
    }
  }
  return buf;
}

root.MelodyPlayer = { Player, render, lowerBound };
})(typeof globalThis !== 'undefined' ? globalThis : this);
