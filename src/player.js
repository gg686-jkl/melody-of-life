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

  horizonEnd() {
    if (!this.c) return 0;
    if (isFinite(this.c.duration)) return this.c.duration;
    const last = this.c.scenes && this.c.scenes.length ? this.c.scenes[this.c.scenes.length - 1].end : 3600;
    return isFinite(last) ? last : 3600;
  }

  get end() { return this.c ? this.horizonEnd() + 3.5 : 0; }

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
    t = Math.max(0, Math.min(t, this.horizonEnd()));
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
    const lead = 0.004;
    const when = ct + lead;
    const resumePiece = t + lead;
    this.hush((info) => info.when > when - 1e-6 || (voices && voices.includes(info.s.v)));
    this.segments = this.segments.filter((sg) => sg.audio <= ct);
    if (!this.segments.length) this.segments = [{ audio: ct, piece: t }];
    this.schedAudio = when;
    this.schedPiece = resumePiece;
    this.idx = lowerBound(compiled.sounds, resumePiece - 1e-6);
    this.pidx = lowerBound(compiled.params, resumePiece - 1e-6);
    if (voices && voices.length) this.join(resumePiece, when, voices);
  }

  setLoop(a, b) {
    this.loop = { a, b };
    if (!this.playing) return;
    const ct = this.ctx.currentTime;
    if (this.schedPiece > b) {
      const t = this.now();
      if (t >= b) { this.seek(a); return; }
      const lead = 0.004;
      const when = ct + lead;
      const resumePiece = t + lead;
      this.hush((info) => info.when > when - 1e-6);
      this.segments = this.segments.filter((sg) => sg.audio <= ct);
      if (!this.segments.length) this.segments = [{ audio: ct, piece: t }];
      this.schedAudio = when;
      this.schedPiece = resumePiece;
      this.idx = lowerBound(this.c.sounds, resumePiece - 1e-6);
      this.pidx = lowerBound(this.c.params, resumePiece - 1e-6);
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
  // stems: each voice alone on its own channel, after its volume, before the room
  const stems = opts.stems ? Math.max(1, Math.min(32, c.voices.length)) : 0;
  // The compressors start closed and take a tenth of a second to open, which
  // swallowed a first note at 0:00. Run them in silence first, then cut that off.
  const preFrames = Math.ceil(0.5 * sr / 128) * 128, pre = preFrames / sr;
  const ctx = new OAC(stems || 2, preFrames + Math.ceil(len * sr), sr);
  await A.prepare(ctx, c);
  const E = new A.Engine(ctx, c, stems ? { destination: ctx.createGain() } : undefined);
  if (stems) {
    const merger = ctx.createChannelMerger(stems);
    E.channels.slice(0, stems).forEach((ch, i) => {
      // roughly how the ear weighs it (the K curve loudness meters use)
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38; hp.Q.value = 0.5;
      const shelf = ctx.createBiquadFilter(); shelf.type = 'highshelf'; shelf.frequency.value = 1681; shelf.gain.value = 4;
      ch.mute.connect(hp); hp.connect(shelf); shelf.connect(merger, 0, i);
    });
    merger.connect(ctx.destination);
  }
  if (opts.mix && c.hasLead) E.setMix(opts.mix, true);
  E.settle(from, 0);
  for (const p of c.params) if (p.t >= from && p.t < to) E.automate(p, p.t - from + pre);
  const S = c.sounds;
  for (let i = lowerBound(S, from - JOIN_WINDOW); i < S.length && S[i].t < from; i++) {
    const s = S[i];
    if (!s.muted && s.t + s.d > from + 0.04) E.play(s, pre, from - s.t);
  }
  for (const s of S) if (s.d > JOIN_WINDOW && s.t < from - JOIN_WINDOW && s.t + s.d > from && !s.muted) E.play(s, pre, from - s.t);
  let idx = lowerBound(S, from);
  const step = 3;
  const feed = (upto) => {
    while (idx < S.length && S[idx].t < Math.min(upto, to)) {
      const s = S[idx++];
      if (!s.muted) E.play(s, s.t - from + pre, 0);
    }
  };
  feed(from + step * 2);
  for (let t = step; t < len - 0.05; t += step) {
    const tt = t;
    ctx.suspend(pre + tt).then(() => {
      feed(from + tt + step * 2);
      if (opts.progress) opts.progress(tt / len);
      ctx.resume();
    });
  }
  const whole = await ctx.startRendering();
  const buf = ctx.createBuffer(whole.numberOfChannels, whole.length - preFrames, sr);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) buf.copyToChannel(whole.getChannelData(ch).subarray(preFrames), ch);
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

// How loud each voice is in each scene, while it plays, and how often a
// backing voice is louder than the lead it should be under.
async function measure(c, opts = {}) {
  const fullDur = isFinite(c.duration) ? c.duration : 600;
  const dur = opts.to != null ? Math.max(0.5, Math.min(fullDur, opts.to)) : fullDur;
  const sr = opts.sampleRate || 22050;
  const buf = await render(c, 0, dur, { sampleRate: sr, tail: 0, stems: true });
  const V = buf.numberOfChannels, step = 0.1, block = Math.round(sr * step);
  const nb = Math.floor(buf.length / block), quiet = 1e-7;
  const power = [];
  for (let v = 0; v < V; v++) {
    const d = buf.getChannelData(v), p = new Float32Array(nb);
    for (let b = 0; b < nb; b++) { let sum = 0; for (let i = b * block, e = i + block; i < e; i++) sum += d[i] * d[i]; p[b] = sum / block; }
    power.push(p);
  }
  const scenes = c.scenes.map((sc) => {
    const b0 = Math.max(0, Math.floor(sc.t / step)), b1 = Math.min(nb, Math.ceil(sc.end / step));
    const lead = (sc.lead || []).map((n) => c.voices.findIndex((v) => v.name === n)).filter((i) => i >= 0 && i < V);
    const voices = [];
    for (let v = 0; v < V; v++) {
      const hasOnset = c.sounds.some((s) => s.v === v && !s.muted && s.t >= sc.t - 1e-4 && s.t < sc.end - 1e-4);
      let sum = 0, n = 0, both = 0, over = 0;
      for (let b = b0; b < b1; b++) {
        const pv = power[v][b];
        if (pv < quiet) continue;
        sum += pv; n++;
        if (lead.length && !lead.includes(v)) {
          let pl = 0; for (const i of lead) pl = Math.max(pl, power[i][b]);
          if (pl >= quiet) { both++; if (pv > pl) over++; }
        }
      }
      if (n) voices.push({ name: c.voices[v].name, db: +(10 * Math.log10(sum / n)).toFixed(1), playing: +(n / Math.max(1, b1 - b0)).toFixed(2),
        lead: lead.includes(v), onset: hasOnset, over: both >= 5 ? +(over / both).toFixed(2) : null });
    }
    return { index: sc.index, name: sc.name, t: sc.t, end: sc.end, lead: lead.map((i) => c.voices[i].name), voices };
  });
  return { title: c.meta.title, scenes, left: c.voices.slice(32).map((v) => v.name) };
}

root.MelodyPlayer = { Player, render, measure, lowerBound };
})(typeof globalThis !== 'undefined' ? globalThis : this);
