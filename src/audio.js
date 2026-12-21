/* Melody of Life · the instruments
 *
 * The offline player embeds the recordings. The web player requests
 * shared static packs when a piece uses a sampled voice.
 * Every random thing is seeded by the note itself, so a replay is exact.
 */
(function (root) {
'use strict';
const L = root.MelodyLanguage;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/* ------------------------------------------------------------- shared */

function shared(ctx) {
  if (ctx.__mol) return ctx.__mol;
  const sr = ctx.sampleRate;
  const r = L.rng(20261219);
  const white = ctx.createBuffer(1, Math.floor(sr * 4), sr);
  const w = white.getChannelData(0);
  for (let i = 0; i < w.length; i++) w[i] = r() * 2 - 1;
  const pink = ctx.createBuffer(1, Math.floor(sr * 6), sr);
  const p = pink.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < p.length; i++) {
    const x = r() * 2 - 1;
    b0 = 0.99886 * b0 + x * 0.0555179; b1 = 0.99332 * b1 + x * 0.0750759; b2 = 0.969 * b2 + x * 0.153852;
    b3 = 0.8665 * b3 + x * 0.3104856; b4 = 0.55 * b4 + x * 0.5329522; b5 = -0.7616 * b5 - x * 0.016898;
    p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
    b6 = x * 0.115926;
  }
  ctx.__mol = { white, pink, waves: {}, irs: {} };
  return ctx.__mol;
}

function wave(ctx, key, build) {
  const S = shared(ctx);
  if (S.waves[key]) return S.waves[key];
  const amps = build();
  const real = new Float32Array(amps.length + 1);
  const imag = new Float32Array(amps.length + 1);
  for (let i = 0; i < amps.length; i++) imag[i + 1] = amps[i];
  S.waves[key] = ctx.createPeriodicWave(real, imag, { disableNormalization: false });
  return S.waves[key];
}

const mtof = (m, tuning, temperament) => {
  const base = (tuning || 440) * Math.pow(2, (m - 69) / 12);
  const tbl = temperament && L.TEMPERAMENTS && L.TEMPERAMENTS[temperament];
  if (!tbl || temperament === 'equal') return base;
  const fl = Math.floor(m);
  const pc = ((fl % 12) + 12) % 12;
  const c0 = tbl[pc], c1 = tbl[(pc + 1) % 12];
  return base * Math.pow(2, (c0 + (c1 - c0) * (m - fl)) / 1200);
};

function noise(E, at, dur, kind, seed) {
  const S = shared(E.ctx);
  const src = E.ctx.createBufferSource();
  src.buffer = kind === 'pink' ? S.pink : S.white;
  src.loop = true;
  const off = (((seed >>> 0) % 997) / 997) * (src.buffer.duration - 0.5);
  src.start(at, off);
  src.stop(at + dur);
  return src;
}

// a gain node at the end of every sound, so it can be silenced cleanly
function killer(E, out) {
  const k = E.ctx.createGain();
  k.gain.value = 1;
  k.connect(out);
  return k;
}
function handle(E, kill, sources, end) {
  return {
    end,
    stop(t) {
      t = Math.max(t, E.ctx.currentTime);
      try {
        kill.gain.cancelScheduledValues(t);
        kill.gain.setValueAtTime(1, t);
        kill.gain.linearRampToValueAtTime(0, t + 0.06);
      } catch (e) { /* already gone */ }
      for (const s of sources) { try { s.stop(t + 0.08); } catch (e) { /* not started or stopped */ } }
      this.end = Math.min(this.end, t + 0.1);
    },
  };
}

// value of breakpoints [[t, v]...] at time x
function at(points, x) {
  if (!points.length) return 0;
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (points[i][0] >= x) {
      const a = points[i - 1], b = points[i];
      if (b[0] <= a[0]) return b[1];
      return a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0]));
    }
  }
  return points[points.length - 1][1];
}
// a smooth random walk, sampled at `rate` per second, deterministic
function wobble(seed, secs, rate, amount, smooth = 0.85) {
  const r = L.rng(seed);
  const n = Math.max(2, Math.ceil(secs * rate) + 1);
  const out = new Float32Array(n);
  let v = 0, target = 0;
  for (let i = 0; i < n; i++) {
    if (i % 3 === 0) target = (r() * 2 - 1) * amount;
    v = v * smooth + target * (1 - smooth);
    out[i] = v;
  }
  return out;
}
function curve(param, values, t0, dur) {
  if (dur <= 0.01 || values.length < 2) return;
  try { param.setValueCurveAtTime(values, t0, dur); } catch (e) { /* overlapping automation; skip */ }
}

/* ------------------------------------------------------------- rooms */

const ROOMS = {
  dry:       { len: 0.5, pre: 0.006, damp: 0.45, wet: 0.35, early: 0.4 },
  room:      { len: 1.3, pre: 0.012, damp: 0.5, wet: 0.7, early: 0.6 },
  studio:    { len: 0.9, pre: 0.008, damp: 0.6, wet: 0.5, early: 0.5 },
  hall:      { len: 2.7, pre: 0.022, damp: 0.42, wet: 0.85, early: 0.5 },
  night:     { len: 4.4, pre: 0.03, damp: 0.33, wet: 0.95, early: 0.35 },
  cathedral: { len: 6.8, pre: 0.045, damp: 0.38, wet: 1.0, early: 0.3 },
  space:     { len: 9.0, pre: 0.06, damp: 0.25, wet: 1.0, early: 0.15 },
};
function impulse(ctx, name) {
  const S = shared(ctx);
  const R = ROOMS[name] || ROOMS.room;
  if (S.irs[name]) return S.irs[name];
  const sr = ctx.sampleRate;
  const n = Math.floor(sr * (R.len + R.pre + 0.1));
  const buf = ctx.createBuffer(2, n, sr);
  const r = L.rng(L.hash('room', name));
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    const pre = Math.floor(R.pre * sr * (ch ? 1.07 : 1));
    let y = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sr;
      const env = Math.exp((-6.9 * t) / R.len);
      const k = clamp(0.85 * Math.exp(-t / (R.len * R.damp)) + 0.06, 0.04, 0.95);
      y += k * ((r() * 2 - 1) - y);
      d[i] = y * env;
    }
    // early reflections
    for (let e = 0; e < 9; e++) {
      const t = R.pre + 0.004 + r() * 0.07;
      const i = Math.floor(t * sr);
      if (i < n) d[i] += (r() < 0.5 ? -1 : 1) * R.early * (1 - e / 10) * 0.6;
    }
    let sum = 0;
    for (let i = 0; i < n; i++) sum += d[i] * d[i];
    // energy of the impulse (summed over samples) sets the reverb's loudness against the dry sound
    const norm = 0.42 / Math.sqrt(sum + 1e-9);
    for (let i = 0; i < n; i++) d[i] *= norm;
  }
  S.irs[name] = buf;
  return buf;
}

/* ------------------------------------------------------------ engine */

// Trims measured so that the same written dynamic sounds about as loud on every instrument
// (one mp note, loudest 400 ms, by EBU R128). Sustained voices sit near -24 LUFS at mp,
// struck ones a little under, the room and the clicks underneath.
const TRIM = {
  nylon: 1.0, marimba: 1.0, clarinet: 1.0, flugel: 1.0, horn: 1.0, cymbal: 1.0, drum: 1.0,
  piano: 2.1, fortepiano: 1.95, organ: 1.35, harp: 1.2, keys: 1.33, glass: 1.53, bell: 1.66, bass: 0.9, tick: 2.1,
  violin: 0.79, viola: 0.97, cello: 0.83, hum: 0.33, flute: 0.93,
  strings: 4.1, pad: 2.75, room: 3.5,
};

let CEILING = null;
function softCeiling() {
  if (CEILING) return CEILING;
  const n = 4097, k = 0.85;
  CEILING = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1, a = Math.abs(x);
    CEILING[i] = a <= k ? x : Math.sign(x) * (k + (1 - k) * Math.tanh((a - k) / (1 - k)));
  }
  return CEILING;
}

const MUFFLE_HI = 21000, MUFFLE_LO = 190;
const muffleHz = (m) => MUFFLE_HI * Math.pow(MUFFLE_LO / MUFFLE_HI, clamp(m, 0, 1));
const phoneHpHz = (p) => 20 * Math.pow(390 / 20, clamp(p, 0, 1));
const phoneLpHz = (p) => 20000 * Math.pow(3200 / 20000, clamp(p, 0, 1));
const phonePresDb = (p) => 5.5 * clamp(p, 0, 1);

// VS Chamber Orchestra CE, recorded by Sam Gossner and Simon Dalzell (CC0).
// Decode the embedded recordings once, only if a score asks for them.
// AudioBuffers are reusable across playback and offline export contexts.
const recordings = new WeakMap();
let recent = new Map();
const roots = root.MOL_DATA?.roots || Object.fromEntries(
  Object.entries(root.MOL_BANK || {}).map(([name, rows]) => [name, Object.keys(rows).map(Number)]));
const loading = new Map();
const sectionFor = pitch => pitch < 41 ? 'bass' : pitch < 55 ? 'cellos' : pitch < 68 ? 'violas' : 'violins';


// Crossfade the tail into the body of the same recording. The last
// sample before the wrap now leads directly into the first one after it.
// Work on the decoded audio so codec padding cannot move the seam.
function sustain(buffer) {
  const sr = buffer.sampleRate;
  const stop = Math.floor((buffer.duration - 0.75) * sr);
  const start = Math.floor(stop * 0.34);
  const blend = Math.floor(start * 0.45);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let k = 0; k < blend; k++) {
      const angle = (Math.PI / 2) * k / blend;
      data[stop - blend + k] = data[stop - blend + k] * Math.cos(angle)
        + data[start - blend + k] * Math.sin(angle);
    }
  }
  return { start: start / sr, end: stop / sr };
}

// The first takes start with a slow bow: a section can need a full second to reach its level, and
// neighbouring recordings differ by several dB. Measured per recording, for `players: together`:
// seconds until it speaks, dB to a common level, cents away from its written pitch.
const SPEAK = {
  bass: { 28: [0, -0.4, 0], 30: [0.04, -1.5, 0], 31: [0, 4.1, 0], 34: [0.07, -2.9, 0], 36: [0.03, -2, -3], 38: [0, 1.5, 0], 40: [0.2, -0.1, 0], 42: [0.05, 0.8, 0], 44: [0.27, -3.5, 0], 45: [0.21, -0.7, 0] },
  harp: { '34.91': [0, -2.2, -8], '37.91': [0, 0.2, 0], '40.91': [0, -1.3, 0], '44.91': [0, -0.6, 3], '47.91': [0, -0.2, 6], '51.91': [0, 0.6, 3], '54.91': [0, -1.7, 0], '58.91': [0, -0.1, -5], '61.91': [0, 0.4, -5], '64.91': [0, -0.1, 8], '68.91': [0, 0.5, -3], '71.91': [0, 3.9, 0], '75.91': [0, 1.8, 0] },
  flute: { 69: [0, 1, 0], 72: [0, 1.3, 0], 76: [0, -0.2, 0], 81: [0, -0.5, 0], 84: [0, 2, 0] },
  upright: { 37: [0, -0.4, -14], 41: [0, 0.4, -5], 45: [0, -2.4, -13], 49: [0, -0.3, 0], 53: [0, 0, -3], 57: [0, 2.1, 0], 61: [0, -0.5, 4], 65: [0, 0.7, 0], 69: [0, 0.9, 0], 73: [0, 0.5, 4], 77: [0, 1.6, 0], 81: [0, 5.4, 7] },
  upright2: { 49: [0, 0.2, -3], 53: [0, 0.4, -4], 57: [0, 2.3, 0], 61: [0, 0, 3], 65: [0, 0.7, 0], 69: [0, 0.9, 0], 73: [0, 0.5, 3], 77: [0, 1.8, 0], 81: [0, 5.1, 7] },
  violas: { 48: [0.49, -1.9, 0], 50: [0.42, -2.6, -3], 52: [1.14, -1.2, 0], 55: [1.17, -2.6, 3], 59: [0.22, -0.9, 0], 62: [0.72, 0, -8], 65: [0.4, -0.1, -5], 69: [0.18, 0, 0] },
  violins: { 62: [0.51, 2.4, -4], 66: [0.7, 1.5, 0], 69: [0.71, 1.4, -4], 72: [0.47, -1.2, 0], 76: [0.68, 2.4, 3], 79: [0.96, 2.2, 0] },
  glock: { '79.1': [0, 4, 0], '84.1': [0, 2.2, 0], '91.1': [0, 3.1, 0] },
  cellos: { 43: [0.28, -0.8, -3], 47: [0.17, -0.2, 0], 50: [0.46, -3.5, 4], 53: [0.03, 1.7, 0], 57: [0.24, -0.8, 0], 60: [0.21, -0.2, 3], 64: [0.09, 0.1, 6] },
  solo: { 55: [0.18, 0.4, 0], 57: [0, 1, 0], 60: [0.32, -1, 0], 64: [0.04, 0.5, 0], 67: [0.16, 1.9, 0], 69: [0.06, 1.5, 0], 72: [0.12, -1.4, 0], 76: [0.29, 0.4, 0], 79: [0.21, 3.3, 0], 81: [0.09, 2.5, 0], 84: [0.08, 3.7, 0], 88: [0.33, 2.1, 0] },
  strong: { 55: [0, 0.9, 0], 57: [0, 1.7, 0], 60: [0, -1.7, 0], 64: [0, 1.2, 0], 67: [0, 2.5, 0], 69: [0, 2.2, 0], 72: [0, -1.6, 0], 76: [0, 2.6, 0], 79: [0, 4.4, 0], 81: [0, 1.8, 0], 84: [0, 2.4, 0], 88: [0, 3.4, 0] },
  pizz: { 28: [0, -0.9, -10], 30: [0, -0.6, -20], 31: [0, 0.1, -13], 34: [0, -2, 4], 36: [0, -2.1, -18], 38: [0, -3.8, 7], 40: [0, -0.2, -10], 42: [0, -0.2, 0], 44: [0, -0.2, 0], 45: [0, -0.8, 8] },
};

const struckBanks = new Set(['harp', 'upright', 'upright2', 'glock', 'pizz', 'crash', 'drum', 'drum2', 'roll',
  ...['spic', 'pluck'].flatMap((b) => [b, b + '2', b + '3', b + '4']), ...['cbsp', 'vcsp', 'vasp', 'vnsp'].flatMap((b) => [b, b + '2', b + '3']), 'spics']);
// Short bows are played down, up, down, up: two recordings of every note take turns, so a fast
// repeated note never sounds like a machine. Softer notes have recordings of their own.
const SHORT = { spic: 2.7, pluck: 1.05, spics: 1.6 };   // a short note carries less than a long one
const bowTurn = new WeakMap();
const shortSection = (pitch) => pitch < 41 ? 'cbsp' : pitch < 54 ? 'vcsp' : pitch < 65 ? 'vasp' : 'vnsp';
function shortBow(name, sound, i, pitch) {
  const up = ((bowTurn.get(sound) || 0) + i) % 2, soft = sound.vel < 0.4;
  if (name !== 'spics') return name + (soft ? (up ? '4' : '3') : up ? '2' : '');
  const section = shortSection(pitch);
  return section + (soft && section !== 'cbsp' ? '3' : up ? '2' : '');
}
// Strokes without a pitch play at their own speed, whatever note is written.
const unpitched = new Set(['roll', 'crash', 'drum', 'drum2']);
// The recorded cymbal roll is loudest here, so a held note can swell into its own end.
const ROLL_PEAK = 7;
// A louder note opens a second recording on top of the first: more pipes, a brighter horn.
const OPENS = { pipes: 'plenum', horns: 'brass' };
// Offline pages contain the full bank. Hosted pages use two fixed static
// files, never a URL derived from score text, pitch, instrument or title.
const packs = root.MOL_DATA?.packs || [];
const transfers = new Map();
function loadPack(file) {
  if (!transfers.has(file)) {
    const controller = new AbortController();
    const limit = setTimeout(() => controller.abort(), 45000);
    const request = fetch(file, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error('Sample pack unavailable');
        return response.json();
      })
      .then(data => {
        for (const [name, rows] of Object.entries(data)) {
          Object.assign(root.MOL_BANK[name] ??= {}, rows);
        }
      })
      .catch(err => { transfers.delete(file); throw err; })
      .finally(() => clearTimeout(limit));
    transfers.set(file, request);
  }
  return transfers.get(file);
}

async function completeBank() {
  for (const file of packs) await loadPack(file);
  return root.MOL_BANK;
}

// Resolve the exact sample for each pitch before download. A missing note
// must never cause us to pitch-shift a distant sample from the opening pack.
function sampleKey(name, sound, i) {
  const [t, pitch] = sound.pts[i];
  let bank = name;
  if (name === 'cymbal') bank = sound.acc ? 'crash' : 'roll';
  if (name === 'drum' && sound.vel > 0.63) bank = 'drum2';
  if (name === 'ensemble') bank = sectionFor(pitch);
  if (name === 'upright' && sound.vel > 0.49 && pitch >= 49) bank = 'upright2';
  if (name === 'spic' || name === 'pluck' || name === 'spics') bank = shortBow(name, sound, i, pitch);
  if (name === 'solo') {
    const end = sound.pts[i + 1]?.[0] ?? sound.d;
    if (Math.max(at(sound.amp, t), at(sound.amp, (t + end) * 0.5)) > 0.48) bank = 'strong';
  }
  if (!Object.hasOwn(roots, bank)) return null;
  const midi = roots[bank].reduce((a, b) => Math.abs(a - pitch) <= Math.abs(b - pitch) ? a : b);
  return { bank, midi, id: bank + '/' + midi };
}

async function decodeNote(ctx, {bank, midi}) {
  const row = root.MOL_BANK[bank][midi];
  const bytes = Uint8Array.from(atob(row.audio || row), ch => ch.charCodeAt(0));
  const buffer = await ctx.decodeAudioData(bytes.buffer);
  const loop = struckBanks.has(bank) ? null : sustain(buffer);
  const cents = row.cents;
  const center = cents ? cents.reduce((sum, v) => sum + v, 0) / cents.length : 0;
  return { bank, midi, buffer, loop, cents, center };
}

async function prepare(ctx, c, live = false) {
  if (!root.MOL_BANK) return;
  const needed = new Map(), bows = new Map();
  for (const s of c.sounds) {
    const v = c.voices[s.v];
    if (!v.sample || v.written !== s.inst) continue;
    if (v.sample === 'spic' || v.sample === 'pluck' || v.sample === 'spics') {
      // Notes of one chord share a bow stroke.
      const last = bows.get(s.v) || { t: -1, n: 0 };
      if (s.t - last.t > 0.02) { last.n++; last.t = s.t; }
      bows.set(s.v, last); bowTurn.set(s, last.n);
    }
    for (const key of sampleLayers(v.sample, s).flat()) {
      if (key && !needed.has(key.id)) needed.set(key.id, { ...key, first: s.t });
    }
  }
  // Only retain the working set of the latest live piece. Concurrent renders
  // keep their own references until their compiled score is released.
  const buffers = recordings.get(c) || new Map();
  for (const id of needed.keys()) if (recent.has(id)) buffers.set(id, recent.get(id));
  recordings.set(c, buffers);
  if (live) recent = buffers;
  if (!needed.size) return;
  let warned = false;
  const warn = () => {
    if (!warned) root.dispatchEvent(new Event('mol-sample-fallback'));
    warned = true;
  };
  async function decode() {
    const queue = [...needed.values()].filter(k => !buffers.has(k.id) && root.MOL_BANK[k.bank]?.[k.midi]);
    async function worker() {
      while (queue.length) {
        const key = queue.shift();
        if (!loading.has(key.id)) {
          loading.set(key.id, decodeNote(ctx, key).finally(() => loading.delete(key.id)));
        }
        try { buffers.set(key.id, await loading.get(key.id)); }
        catch { warn(); }
      }
    }
    await Promise.all(Array.from({length: Math.min(4, queue.length)}, worker));
  }
  if (!packs.length) return decode();
  const opening = loadPack(packs[0]).then(decode);
  const full = opening.then(completeBank).then(decode);
  if (!live) return full.catch(warn);
  full.catch(warn);
  // A custom score may start with a sound outside the public opening.
  const ready = opening.then(() => [...needed.values()].some(k => k.first < 12 && !buffers.has(k.id)) ? full : undefined);
  let timer;
  const deadline = new Promise(resolve => { timer = setTimeout(() => { warn(); resolve(); }, 3000); });
  try { await Promise.race([ready, deadline]); } catch { /* full already reports the failure */ }
  finally { clearTimeout(timer); }
}
// Every recording a sound needs, one row per layer.
function sampleLayers(name, sound) {
  const rows = [sound.pts.map((_, i) => sampleKey(name, sound, i))];
  if (OPENS[name] && sound.amp.some(([, v]) => opening(v) > 0)) rows.push(sound.pts.map((_, i) => sampleKey(OPENS[name], sound, i)));
  return rows;
}
const opening = (v) => { const x = clamp((v - 0.32) / 0.5, 0, 1); return x * x * (3 - 2 * x); };

function wrapTime(x, loop) {
  if (!loop || x < loop.end) return x;
  return loop.start + (x - loop.end) % (loop.end - loop.start);
}

// Follow the recorded player's pitch fluctuations. Reduce them at the
// start of a bloom and let them through as the bow takes more weight.
// Integrate playback rate to find the source position even on a seek.
function bowCurve(s, key, rate, skip, elapsed, duration, length, interval, glide) {
  const steps = Math.ceil(duration * 100);
  const values = new Float32Array(steps + 1);
  const shape = s.words || {};
  let pos = skip, offset = skip;
  const vib = (s.vibShape ?? s.vib ?? 0.6) / 0.6 * (shape.wide ? 1.45 : 1);
  for (let j = 0; j <= steps; j++) {
    const x = j * duration / steps;
    const k = wrapTime(pos, key.loop) * 100;
    const a = Math.floor(k), f = k - a;
    const deviation = key.cents[a] * (1 - f) + key.cents[a + 1] * f - key.center;
    const open = shape.bloom ? clamp((x / length - 0.12) * 2.1, 0, 1) : 1;
    const depth = shape.still ? 0.06 : Math.min(1.9, vib * (0.18 + open * 0.82));
    const shift = glide > 0.04 ? clamp(interval * 100, -250, 250) : clamp(interval * 3, -15, 15);
    values[j] = -key.center + deviation * (depth - 1)
      + shift * Math.max(0, 1 - x / Math.max(0.07, glide)) ** 2;
    const dt = duration / steps;
    const speed = rate * 2 ** (values[j] / 1200);
    offset += speed * clamp(elapsed - x, 0, dt);
    pos += dt * speed;
  }
  return { values: values.subarray(Math.floor(steps * elapsed / duration)), offset };
}

function recorded(E, s, when, off, output, name, layers) {
  const ctx = E.ctx;
  const struck = struckBanks.has(name) || name === 'cymbal';
  const free = unpitched.has(layers[0][0].bank);
  const together = E.c.meta.players === 'together';
  const kill = killer(E, output);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.Q.value = -3;
  const cutoff = v => Math.min(ctx.sampleRate * 0.48, struck
    ? 2100 + 11500 * s.bright + 3200 * v
    : 900 + (0.55 + s.bright) * (1100 + 12800 * v ** 1.4));
  filter.frequency.setValueAtTime(cutoff(struck ? s.vel : at(s.amp, off)), when);
  if (!struck) for (const [t, v] of s.amp) {
    if (t > off) filter.frequency.linearRampToValueAtTime(cutoff(v), when + t - off);
  }
  filter.connect(kill);
  const sources = [];
  let end = when;
  const rand = L.rng(s.seed);
  layers.forEach((keys, layer) => { for (let i = 0; i < s.pts.length; i++) {
    const [t, pitch, glide] = s.pts[i];
    const next = s.pts[i + 1];
    const length = (next ? next[0] : s.d) - t;
    const key = keys[i];
    const [speaks, level, sour] = (together && SPEAK[key.bank]?.[key.midi]) || [0, 0, 0];
    const rate = free ? 1 : mtof(pitch, E.tuning, E.temperament) / mtof(key.midi, 440) * 2 ** (-sour / 1200);
    const connected = i > 0 && !struck;
    const solo = name === 'solo';
    const hardCut = s.words && s.words.cut && !next;
    const release = hardCut ? 0.014
      : free ? 5 : struck ? (name === 'upright' ? 0.48 : 1.2)
      : next ? (solo ? 0.075 : 0.125) : Math.min(0.35, 0.09 + length * 0.13);
    // Together, a soft entry still blooms a little and a strong one is there at once.
    const attack = struck ? 0.003 : solo || name === 'flute' ? 0.05 : together ? 0.15 - 0.1 * Math.min(1, s.vel) : 0.095;
    // A finger change under a single bow skips the initial scrape.
    const skip = connected ? 0.32 + rand() * 0.45 + speaks
      : name === 'cymbal' && !s.acc ? Math.max(0, ROLL_PEAK - length) : speaks;
    const lift = 10 ** (level / 20);
    const elapsed = Math.max(0, off - t);
    const duration = struck ? Math.min(length + release, key.buffer.duration / rate) : length + release;
    if (duration - elapsed < 0.015) continue;

    const start = when + Math.max(0, t - off);
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = key.buffer;
    src.playbackRate.value = rate;
    if (key.loop) {
      src.loop = true;
      src.loopStart = key.loop.start;
      src.loopEnd = key.loop.end;
    }
    let offset = skip + elapsed * rate;
    if (key.cents) {
      const prev = i ? s.pts[i - 1][1] : pitch;
      const bow = bowCurve(s, key, rate, skip, elapsed, duration, length, prev - pitch, glide);
      curve(src.detune, bow.values, start, duration - elapsed);
      offset = bow.offset;
    }
    src.connect(gain); gain.connect(filter);
    const env = new Float32Array(Math.max(24, Math.ceil((duration - elapsed) * 160)));
    for (let j = 0; j < env.length; j++) {
      const x = elapsed + (duration - elapsed) * j / (env.length - 1);
      const v = struck ? s.vel : at(s.amp, t + Math.min(length, x));
      const share = !OPENS[name] ? 1 : layer ? Math.sin(opening(v) * Math.PI / 2) : name === 'horns' ? Math.cos(opening(v) * Math.PI / 2) : 1 - 0.45 * opening(v);
      const fade = clamp((duration - x) / release, 0, 1);
      const rise = clamp((x - elapsed) / (elapsed ? 0.018 : attack), 0, 1);
      env[j] = (struck ? 1.15 * v ** 1.25 * (SHORT[name] || 1) : 0.78 * v) * Math.sin(rise * Math.PI / 2)
        * (struck ? fade ** 2 : Math.sin(fade * Math.PI / 2)) * share * lift;
    }
    curve(gain.gain, env, start, duration - elapsed);
    src.start(start, wrapTime(offset, key.loop));
    src.stop(start + duration - elapsed);
    end = Math.max(end, start + duration - elapsed);
    sources.push(src);
  } });
  return handle(E, kill, sources, end);
}

class Engine {
  constructor(ctx, compiled, opts = {}) {
    this.ctx = ctx;
    this.c = compiled;
    this.tuning = compiled.meta.tuning;
    this.temperament = compiled.meta.temperament || 'equal';
    const master = ctx.createGain();
    master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -15; comp.knee.value = 12; comp.ratio.value = 2.6; comp.attack.value = 0.015; comp.release.value = 0.3;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -2.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.12;
    const out = ctx.createGain();
    out.gain.value = opts.volume != null ? opts.volume : 1;
    // nothing below hearing reaches the speakers
    const dc = ctx.createBiquadFilter();
    dc.type = 'highpass'; dc.frequency.value = 18; dc.Q.value = 0.6;
    // last of all, a soft ceiling: transparent below -1.4 dBFS, never past 0
    const ceil = ctx.createWaveShaper();
    ceil.curve = softCeiling();
    ceil.oversample = '2x';
    master.connect(dc); dc.connect(comp); comp.connect(lim); lim.connect(ceil); ceil.connect(out); out.connect(opts.destination || ctx.destination);
    this.master = master; this.out = out;
    if (opts.analyser) {
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.6;
      lim.connect(this.analyser);
    }
    const room = ROOMS[compiled.meta.room] ? compiled.meta.room : 'room';
    this.reverb = ctx.createConvolver();
    this.reverb.normalize = false;
    this.reverb.buffer = impulse(ctx, room);
    const wet = ctx.createGain();
    wet.gain.value = ROOMS[room].wet * compiled.meta.roomAmount;
    this.reverb.connect(wet); wet.connect(master);
    this.channels = compiled.voices.map((v) => this.channel(v));
  }
  channel(v) {
    const ctx = this.ctx;
    const input = ctx.createGain();
    const lead = ctx.createGain();
    const backing = ctx.createGain();
    lead.connect(input);
    backing.connect(input);
    const m1 = ctx.createBiquadFilter(); m1.type = 'lowpass'; m1.Q.value = 0.4;
    const m2 = ctx.createBiquadFilter(); m2.type = 'lowpass'; m2.Q.value = 0.5;
    m1.frequency.value = m2.frequency.value = muffleHz(v.muffle);
    const pHp = ctx.createBiquadFilter(); pHp.type = 'highpass'; pHp.Q.value = 0.7;
    const pLp = ctx.createBiquadFilter(); pLp.type = 'lowpass'; pLp.Q.value = 0.65;
    const pPres = ctx.createBiquadFilter(); pPres.type = 'peaking'; pPres.frequency.value = 1550; pPres.Q.value = 1.1;
    pHp.frequency.value = phoneHpHz(v.phone || 0);
    pLp.frequency.value = phoneLpHz(v.phone || 0);
    pPres.gain.value = phonePresDb(v.phone || 0);
    const vol = ctx.createGain(); vol.gain.value = v.vol;
    const mute = ctx.createGain(); mute.gain.value = v.muted ? 0 : 1;
    const pan = ctx.createStereoPanner(); pan.pan.value = v.pan;
    const send = ctx.createGain(); send.gain.value = v.space;
    input.connect(m1); m1.connect(m2); m2.connect(pHp); pHp.connect(pLp); pLp.connect(pPres); pPres.connect(vol); vol.connect(mute); mute.connect(pan);
    pan.connect(this.master); pan.connect(send); send.connect(this.reverb);
    return { lead, backing, m1, m2, pHp, pLp, pPres, vol, mute, pan, send, voice: v, trims: {} };
  }
  // Keep both parts running even while hidden. A held note can return
  // mid-bow, and the room can keep ringing as the players drop out.
  setMix(mode, immediately = false) {
    const t = this.ctx.currentTime;
    for (const ch of this.channels) {
      for (const side of ['lead', 'backing']) {
        const gain = ch[side].gain;
        const value = mode === 'full' || mode === side ? 1 : 0;
        if (immediately) gain.setValueAtTime(value, t);
        else gain.setTargetAtTime(value, t, 0.05);
      }
    }
  }
  trim(ch, inst, role) {
    const key = role + ':' + inst;
    if (!ch.trims[key]) {
      const g = this.ctx.createGain();
      g.gain.value = TRIM[inst] || 1;
      g.connect(ch[role]);
      ch.trims[key] = g;
    }
    return ch.trims[key];
  }
  // set every automated parameter to its value at piece time t, now
  settle(t, when) {
    when = when != null ? when : this.ctx.currentTime;
    for (const ch of this.channels) {
      const v = ch.voice;
      for (const p of ['vol', 'pan', 'muffle', 'phone', 'space']) this.setParam(ch, p, paramValue(this.c, v.index, p, t), when, 0);
    }
  }
  setParam(ch, p, val, when, ramp) {
    if (p === 'phone') {
      const targets = [
        [ch.pHp.frequency, phoneHpHz(val), true],
        [ch.pLp.frequency, phoneLpHz(val), true],
        [ch.pPres.gain, phonePresDb(val), false],
      ];
      for (const [param, target, exp] of targets) {
        param.cancelScheduledValues(when);
        if (!ramp) { param.setValueAtTime(target, when); continue; }
        param.setValueAtTime(param.value, when);
        if (exp) param.exponentialRampToValueAtTime(Math.max(20, target), when + ramp);
        else param.linearRampToValueAtTime(target, when + ramp);
      }
      return;
    }
    const list = p === 'muffle' ? [ch.m1.frequency, ch.m2.frequency] : [p === 'vol' ? ch.vol.gain : p === 'pan' ? ch.pan.pan : ch.send.gain];
    const target = p === 'muffle' ? muffleHz(val) : val;
    for (const param of list) {
      param.cancelScheduledValues(when);
      if (!ramp) { param.setValueAtTime(target, when); continue; }
      param.setValueAtTime(param.value, when);
      if (p === 'muffle') param.exponentialRampToValueAtTime(Math.max(20, target), when + ramp);
      else param.linearRampToValueAtTime(target, when + ramp);
    }
  }
  // schedule an automation point that starts at audio time `when`
  automate(pt, when) {
    const ch = this.channels[pt.v];
    if (!ch) return;
    if (pt.p === 'phone') {
      const before = paramValue(this.c, pt.v, 'phone', pt.t - 1e-4);
      const targets = [
        [ch.pHp.frequency, phoneHpHz(before), phoneHpHz(pt.val), true],
        [ch.pLp.frequency, phoneLpHz(before), phoneLpHz(pt.val), true],
        [ch.pPres.gain, phonePresDb(before), phonePresDb(pt.val), false],
      ];
      for (const [param, from, to, exp] of targets) {
        param.setValueAtTime(from, when);
        if (pt.ramp > 0) {
          if (exp) param.exponentialRampToValueAtTime(Math.max(20, to), when + pt.ramp);
          else param.linearRampToValueAtTime(to, when + pt.ramp);
        } else param.setValueAtTime(to, when + 0.001);
      }
      return;
    }
    const list = pt.p === 'muffle' ? [ch.m1.frequency, ch.m2.frequency] : [pt.p === 'vol' ? ch.vol.gain : pt.p === 'pan' ? ch.pan.pan : pt.p === 'space' ? ch.send.gain : null];
    if (!list[0]) return;
    const before = paramValue(this.c, pt.v, pt.p, pt.t - 1e-4);
    const from = pt.p === 'muffle' ? muffleHz(before) : before;
    const to = pt.p === 'muffle' ? muffleHz(pt.val) : pt.val;
    for (const param of list) {
      param.setValueAtTime(from, when);
      if (pt.ramp > 0) {
        if (pt.p === 'muffle') param.exponentialRampToValueAtTime(Math.max(20, to), when + pt.ramp);
        else param.linearRampToValueAtTime(to, when + pt.ramp);
      } else param.setValueAtTime(to, when + 0.001);
    }
  }
  setMute(vIndex, muted, when) {
    const ch = this.channels[vIndex];
    if (!ch) return;
    when = when != null ? when : this.ctx.currentTime;
    ch.mute.gain.cancelScheduledValues(when);
    ch.mute.gain.setValueAtTime(ch.mute.gain.value, when);
    ch.mute.gain.linearRampToValueAtTime(muted ? 0 : 1, when + 0.15);
  }
  // play a compiled sound at audio time `when`; `off` seconds into it if joining late
  play(s, when, off = 0) {
    const ch = this.channels[s.v];
    if (!ch) return null;
    const v = this.c.voices[s.v];
    const role = s.lead ? 'lead' : 'backing';
    if (v.sample && s.inst === v.written) {
      const buffers = recordings.get(this.c);
      const layers = sampleLayers(v.sample, s).map((row) => row.map((k) => buffers?.get(k?.id)));
      if (layers.every((row) => row.every(Boolean))) return recorded(this, s, when, off, ch[role], v.sample, layers);
    }
    const fn = VOICES[s.inst] || VOICES.piano;
    try { return fn(this, s, when, off, this.trim(ch, VOICES[s.inst] ? s.inst : 'piano', role)); } catch (e) { if (root.console) console.warn('sound failed', s.inst, e); return null; }
  }
}

function paramValue(c, v, name, t) {
  const voice = c.voices[v];
  let val = voice[name];
  let from = val;
  for (const p of c.params) {
    if (p.v !== v || p.p !== name) continue;
    if (p.t > t) break;
    if (p.ramp > 0 && t < p.t + p.ramp) return from + (p.val - from) * ((t - p.t) / p.ramp);
    from = p.val; val = p.val;
  }
  return val;
}

/* ------------------------------------------------------- struck things */

function piano(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const vel = s.vel;
  const T60 = clamp(9 * Math.pow(2, (60 - m) / 15), 0.7, 22);
  const tSlow = T60 / 6.9, tFast = Math.max(0.12, tSlow * 0.22);
  if (off > T60 * 0.6) return null;
  const vb = Math.round(vel * 5);
  const mb = Math.round(m / 3) * 3;
  const w = wave(ctx, 'piano:' + mb + ':' + vb, () => {
    const fb = mtof(mb);
    const N = Math.max(4, Math.min(48, Math.floor(10000 / fb)));
    const amps = [];
    const v = vb / 5;
    for (let n = 1; n <= N; n++) {
      const strike = 0.3 + 0.7 * Math.abs(Math.sin(Math.PI * n / 7.6));
      const roll = Math.exp(-(n - 1) * (0.42 - 0.26 * v) * Math.pow(fb / 260, 0.25));
      amps.push((strike * roll) / Math.pow(n, 0.9));
    }
    return amps;
  });
  const kill = killer(E, out);
  const pan = ctx.createStereoPanner();
  pan.pan.value = clamp((m - 64) / 70, -0.45, 0.45);
  pan.connect(kill);
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 0.2;
  lp.connect(g); g.connect(pan);
  const cents = 0.5 + Math.max(0, m - 55) * 0.025;
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
  o1.setPeriodicWave(w); o2.setPeriodicWave(w);
  o1.frequency.value = o2.frequency.value = f;
  o1.detune.value = -cents; o2.detune.value = cents;
  const mix1 = ctx.createGain(), mix2 = ctx.createGain();
  mix1.gain.value = 0.55; mix2.gain.value = 0.45;
  o1.connect(mix1); o2.connect(mix2); mix1.connect(lp); mix2.connect(lp);
  const peak = 0.3 * Math.pow(vel, 1.35) * (m > 88 ? 0.8 : 1) * (m < 40 ? 0.85 : 1);
  const bright = s.bright != null ? s.bright : 0.5;
  const c0 = clamp(f * (2.5 + 15 * vel * vel) * (0.55 + 0.9 * bright), 280, 15000);
  const c1 = clamp(f * 2.2, 180, 5000);
  const t0 = when;
  const end = when + Math.max(0.05, s.d - off);
  const damper = m >= 90 ? null : 0.06 + (m < 48 ? 0.06 : 0);
  const stopAt = damper ? Math.min(end + damper * 7, t0 + T60) : t0 + Math.min(T60, s.d + 3);
  if (off > 0) {
    const lvl = peak * (0.42 + 0.58 * Math.exp(-off / tFast)) * Math.exp(-off / tSlow);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(lvl, t0 + 0.03);
    g.gain.setTargetAtTime(0.00001, t0 + 0.03, tSlow);
    lp.frequency.setValueAtTime(c1 + (c0 - c1) * Math.exp(-off / (tSlow * 0.3)), t0);
    lp.frequency.setTargetAtTime(c1, t0, tSlow * 0.3);
  } else {
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.0025);
    g.gain.setTargetAtTime(peak * 0.42, t0 + 0.0025, tFast);
    const t2 = t0 + 0.0025 + tFast * 2.2;
    if (t2 < end) g.gain.setTargetAtTime(0.00001, t2, tSlow);
    lp.frequency.setValueAtTime(c0, t0);
    lp.frequency.setTargetAtTime(c1, t0 + 0.005, tSlow * 0.3);
    // the hammer
    const nz = noise(E, t0, 0.1, 'white', s.seed);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = clamp(f * 3, 900, 5200); bp.Q.value = 0.9;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0, t0);
    ng.gain.linearRampToValueAtTime(peak * 0.32 * vel, t0 + 0.001);
    ng.gain.setTargetAtTime(0, t0 + 0.002, 0.01);
    nz.connect(bp); bp.connect(ng); ng.connect(pan);
  }
  if (damper && end < stopAt) g.gain.setTargetAtTime(0.00001, end, damper);
  o1.start(t0); o2.start(t0); o1.stop(stopAt); o2.stop(stopAt);
  return handle(E, kill, [o1, o2], stopAt);
}

// An 18th-century wooden fortepiano (after Johann Andreas Stein, Augsburg 1777):
// thin double-strung choir, light leather hammer, spruce soundboard belly,
// clean escapement damping, and a knee lever (`ped`/`unped`) that opens the
// whole board sympathetically and silences every string cleanly on release.
function fortepiano(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const vel = s.vel;
  const ped = !!s.ped;
  // Faster, clearer singing decay than a modern steel grand; bass stays nimble.
  const T60 = clamp(4.6 * Math.pow(2, (60 - m) / 16) * (ped ? 1.18 : 1), 0.75, 11.5);
  const tSlow = T60 / 6.9, tFast = Math.max(0.075, tSlow * 0.17);
  if (off > T60 * 0.65) return null;
  const vb = Math.round(vel * 6);
  const mb = Math.round(m / 3) * 3;
  const w = wave(ctx, 'fp:' + mb + ':' + vb, () => {
    const fb = mtof(mb);
    const N = Math.max(4, Math.min(44, Math.floor(9500 / fb)));
    const amps = [];
    const v = vb / 6;
    for (let n = 1; n <= N; n++) {
      // Leather hammer strikes ~1/8.5 along a thin brass/iron string: singing 2-6, crisp sparkle, gentle top.
      const strike = 0.25 + 0.75 * Math.abs(Math.sin(Math.PI * n / 8.5));
      const roll = Math.exp(-(n - 1) * (0.34 - 0.21 * v) * Math.pow(fb / 260, 0.22));
      const warmth = n <= 4 ? 1.08 : 1;
      amps.push((strike * roll * warmth) / Math.pow(n, 0.86));
    }
    return amps;
  });
  const kill = killer(E, out);
  const pan = ctx.createStereoPanner();
  pan.pan.value = clamp((m - 60) / 56, -0.48, 0.48);
  pan.connect(kill);
  // Seasoned Alpine spruce soundboard body: warm wooden chest, clear singing midrange, soft ceiling.
  const b1 = ctx.createBiquadFilter(); b1.type = 'peaking'; b1.frequency.value = 195; b1.Q.value = 1.4; b1.gain.value = ped ? 2.2 : 1.2;
  const b2 = ctx.createBiquadFilter(); b2.type = 'peaking'; b2.frequency.value = 485; b2.Q.value = 1.8; b2.gain.value = ped ? 2.1 : 1.5;
  const b3 = ctx.createBiquadFilter(); b3.type = 'peaking'; b3.frequency.value = 1260; b3.Q.value = 2.0; b3.gain.value = 1.9;
  const sh = ctx.createBiquadFilter(); sh.type = 'highshelf'; sh.frequency.value = 4600; sh.gain.value = -2.2;
  b1.connect(b2); b2.connect(b3); b3.connect(sh); sh.connect(pan);
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.Q.value = 0.25;
  lp.connect(g); g.connect(b1);
  // Clean double-strung unison: shimmering wood, never jangling or honky-tonk.
  const cents = 0.35 + Math.max(0, m - 60) * 0.018;
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
  o1.setPeriodicWave(w); o2.setPeriodicWave(w);
  o1.frequency.value = o2.frequency.value = f;
  o1.detune.value = -cents; o2.detune.value = cents;
  const mix1 = ctx.createGain(), mix2 = ctx.createGain();
  mix1.gain.value = 0.54; mix2.gain.value = 0.46;
  o1.connect(mix1); o2.connect(mix2); mix1.connect(lp); mix2.connect(lp);
  const peak = 0.27 * Math.pow(vel, 1.22) * (s.acc ? 1.1 : 1) * (m > 84 ? 0.88 : 1) * (m < 42 ? 0.78 : 1);
  const bright = s.bright != null ? s.bright : 0.5;
  const c0 = clamp(f * (4.1 + 12.5 * Math.pow(vel, 1.35)) * (s.acc ? 1.14 : 1) * (0.62 + 0.82 * bright), 420, 14000);
  const c1 = clamp(f * (ped ? 3.1 : 2.6), 240, 5200);
  const t0 = when;
  const end = when + Math.max(0.04, s.d - off);
  // Escapement & knee-lever damping: tone finishes the moment the finger or knee lifts.
  const damper = m >= 88 ? null : (ped ? 0.015 : 0.018) + (m < 45 ? 0.01 : 0);
  const stopAt = damper ? Math.min(end + damper * 6.5 + 0.04, t0 + T60) : t0 + Math.min(T60, s.d + 2.2);
  const srcs = [o1, o2];
  if (off > 0) {
    const lvl = peak * (0.38 + 0.62 * Math.exp(-off / tFast)) * Math.exp(-off / tSlow);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(lvl, t0 + 0.025);
    g.gain.setTargetAtTime(0.00001, t0 + 0.025, tSlow);
    lp.frequency.setValueAtTime(c1 + (c0 - c1) * Math.exp(-off / (tSlow * 0.24)), t0);
    lp.frequency.setTargetAtTime(c1, t0, tSlow * 0.24);
  } else {
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.002);
    g.gain.setTargetAtTime(peak * 0.38, t0 + 0.002, tFast);
    const t2 = t0 + 0.002 + tFast * 2.1;
    if (t2 < end) g.gain.setTargetAtTime(0.00001, t2, tSlow);
    lp.frequency.setValueAtTime(c0, t0);
    lp.frequency.setTargetAtTime(c1, t0 + 0.004, tSlow * 0.24);
    // Light leather-covered hammer escapement click + faint wooden keybed touch.
    const nz = noise(E, t0, 0.055, 'white', s.seed);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = clamp(f * 3.8, 1200, 5600); bp.Q.value = 1.35;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0, t0);
    ng.gain.linearRampToValueAtTime(peak * 0.28 * Math.pow(vel, 0.9), t0 + 0.0008);
    ng.gain.setTargetAtTime(0, t0 + 0.0015, 0.0065);
    nz.connect(bp); bp.connect(ng); ng.connect(b1);
    srcs.push(nz);
    const kn = noise(E, t0, 0.04, 'pink', s.seed ^ 0x4b1);
    const klp = ctx.createBiquadFilter(); klp.type = 'lowpass'; klp.frequency.value = 320 + m * 2.2;
    const kg = ctx.createGain();
    kg.gain.setValueAtTime(0, t0);
    kg.gain.linearRampToValueAtTime(peak * 0.14 * (0.45 + 0.55 * vel), t0 + 0.002);
    kg.gain.setTargetAtTime(0, t0 + 0.003, 0.009);
    kn.connect(klp); klp.connect(kg); kg.connect(pan);
    srcs.push(kn);
  }
  if (damper && end < stopAt) {
    g.gain.setTargetAtTime(0.00001, end, damper);
    // Faint wooden damper touch in a quiet close room when the finger/knee lets go.
    if (off <= 0 && end > t0 + 0.05) {
      const dz = noise(E, end, 0.035, 'pink', s.seed ^ 0xd4);
      const dbp = ctx.createBiquadFilter(); dbp.type = 'bandpass'; dbp.frequency.value = clamp(240 + m * 3.5, 220, 680); dbp.Q.value = 1.1;
      const dg = ctx.createGain();
      dg.gain.setValueAtTime(0, end);
      dg.gain.linearRampToValueAtTime(peak * 0.055 * (ped ? 1.2 : 0.85), end + 0.002);
      dg.gain.setTargetAtTime(0, end + 0.003, 0.007);
      dz.connect(dbp); dbp.connect(dg); dg.connect(pan);
      srcs.push(dz);
    }
  }
  o1.start(t0); o2.start(t0); o1.stop(stopAt); o2.stop(stopAt);
  return handle(E, kill, srcs, stopAt);
}

// A steady Baroque pipe organ (Holzgedackt 8' -> Principal 8'+4' -> Plenum via bright=).
// Constant wind pressure: no vibrato, no artificial swell, brief wooden pipe chiff on attack.
function organ(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const bright = s.bright != null ? clamp(s.bright, 0, 1) : 0.45;
  const kill = killer(E, out);
  const g = ctx.createGain(); g.connect(kill);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.3;
  lp.frequency.value = clamp(f * (3.0 + 7.2 * bright), 680, 7200);
  lp.connect(g);
  const wGed = wave(ctx, 'organ:gedackt', () => [1, 0.06, 0.26, 0.03, 0.09, 0.015, 0.03, 0.008]);
  const wPrin = wave(ctx, 'organ:principal', () => {
    const a = [];
    for (let n = 1; n <= 16; n++) a.push((n === 1 ? 1 : 0.55 / Math.pow(n, 1.45)) * (n % 2 ? 1.04 : 0.94));
    return a;
  });
  const oscs = [];
  const srcs = [];
  const addPipe = (w, mult, gainVal, det) => {
    if (f * mult > ctx.sampleRate * 0.42) return;
    const o = ctx.createOscillator();
    o.setPeriodicWave(w);
    o.frequency.value = f * mult;
    if (off <= 0) {
      o.detune.setValueAtTime(det - 2.2, when);
      o.detune.setTargetAtTime(det, when + 0.004, 0.022);
    } else o.detune.value = det;
    const og = ctx.createGain(); og.gain.value = gainVal;
    o.connect(og); og.connect(lp);
    oscs.push(o); srcs.push(o);
  };
  const r = L.rng(s.seed);
  const dt = (r() - 0.5) * 1.4;
  // 8' Holzgedackt always grounds the voice; Principal 8', Oktave 4', Quinte 2 2/3', Oktave 2' open with bright=.
  addPipe(wGed, 1, 0.52 * (1 - 0.4 * bright), dt);
  if (bright > 0.15) addPipe(wPrin, 1, 0.34 * clamp((bright - 0.15) / 0.65, 0, 1), -dt * 0.6);
  if (bright > 0.35) addPipe(wGed, 2, 0.22 * clamp((bright - 0.35) / 0.5, 0, 1), dt * 0.8);
  if (bright > 0.68) addPipe(wGed, 3, 0.065 * clamp((bright - 0.68) / 0.32, 0, 1), -dt * 0.4);
  if (bright > 0.74) addPipe(wPrin, 4, 0.085 * clamp((bright - 0.74) / 0.26, 0, 1), dt * 0.9);
  // Subtle pipe chiff as wind meets the wooden labium.
  if (off <= 0) {
    const nz = noise(E, when, 0.09, 'white', s.seed ^ 0x3c);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = clamp(f * 2.25, 420, 4400); bp.Q.value = 1.9;
    const ng = ctx.createGain();
    const chiff = 0.045 * (0.5 + 0.65 * bright) * (0.55 + 0.45 * s.vel);
    ng.gain.setValueAtTime(0, when);
    ng.gain.linearRampToValueAtTime(chiff, when + 0.009);
    ng.gain.setTargetAtTime(0, when + 0.016, 0.018);
    nz.connect(bp); bp.connect(ng); ng.connect(lp);
    srcs.push(nz);
  }
  const stopAt = envelope(g.gain, s, when, off, 0.18, 0.036, s.short ? 0.05 : 0.09);
  for (const o of oscs) { o.start(when); o.stop(stopAt); }
  return handle(E, kill, srcs, stopAt);
}

function harp(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const vel = s.vel;
  const T60 = clamp(6 * Math.pow(2, (60 - m) / 20), 0.8, 12);
  const tau = T60 / 6.9;
  if (off > T60 * 0.5) return null;
  const mb = Math.round(m / 4) * 4;
  const w = wave(ctx, 'harp:' + mb, () => {
    const N = Math.max(4, Math.min(30, Math.floor(8000 / mtof(mb))));
    const a = [];
    for (let n = 1; n <= N; n++) a.push((0.2 + Math.abs(Math.sin(Math.PI * n * 0.13))) / Math.pow(n, 1.5));
    return a;
  });
  const kill = killer(E, out);
  const g = ctx.createGain(); g.connect(kill);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.3; lp.connect(g);
  const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.connect(lp);
  const o2 = ctx.createOscillator(); o2.setPeriodicWave(w); o2.frequency.value = f; o2.detune.value = 3;
  const g2 = ctx.createGain(); g2.gain.value = 0.35; o2.connect(g2); g2.connect(lp);
  const peak = 0.26 * Math.pow(vel, 1.25);
  const end = when + Math.max(0.05, s.d - off);
  const stopAt = Math.min(when + T60, end + 0.6);
  const lvl = off > 0 ? peak * Math.exp(-off / tau) : peak;
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(lvl, when + (off > 0 ? 0.03 : 0.003));
  g.gain.setTargetAtTime(0.00001, when + 0.004, tau);
  if (end < stopAt) g.gain.setTargetAtTime(0.00001, end, 0.12);
  const c0 = clamp(f * (3 + 10 * vel) * (0.6 + 0.8 * (s.bright || 0.5)), 400, 12000);
  lp.frequency.setValueAtTime(off > 0 ? c0 * 0.5 : c0, when);
  lp.frequency.setTargetAtTime(clamp(f * 1.8, 200, 4000), when + 0.01, tau * 0.35);
  o.start(when); o2.start(when); o.stop(stopAt); o2.stop(stopAt);
  return handle(E, kill, [o, o2], stopAt);
}

function keys(E, s, when, off, out) {
  // a soft electric piano: two FM pairs, one round, one a little tine
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const vel = s.vel;
  const T60 = clamp(5.5 * Math.pow(2, (60 - m) / 22), 1, 10);
  const tau = T60 / 6.9;
  if (off > T60 * 0.5) return null;
  const kill = killer(E, out);
  // 1:1 FM puts a sideband at 0 Hz; take it out
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = Math.min(f * 0.5, 60); hp.Q.value = 0.5;
  hp.connect(kill);
  const amp = ctx.createGain(); amp.connect(hp);
  const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = f;
  const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f;
  const mg = ctx.createGain();
  mod.connect(mg); mg.connect(car.frequency); car.connect(amp);
  const tine = ctx.createOscillator(); tine.type = 'sine'; tine.frequency.value = f; tine.detune.value = 4;
  const tmod = ctx.createOscillator(); tmod.type = 'sine'; tmod.frequency.value = f * 14;
  const tmg = ctx.createGain(); tmod.connect(tmg); tmg.connect(tine.frequency);
  const tg = ctx.createGain(); tg.gain.value = 0.22; tine.connect(tg); tg.connect(amp);
  const bright = s.bright != null ? s.bright : 0.5;
  const I0 = f * (0.6 + 2.2 * vel) * (0.5 + bright);
  const fresh = off <= 0;
  mg.gain.setValueAtTime(fresh ? I0 : I0 * 0.25, when);
  mg.gain.setTargetAtTime(f * 0.22, when + 0.002, 0.32);
  tmg.gain.setValueAtTime(fresh ? f * 2.2 * vel : 0, when);
  tmg.gain.setTargetAtTime(0, when + 0.001, 0.035);
  const peak = 0.24 * Math.pow(vel, 1.2);
  const end = when + Math.max(0.05, s.d - off);
  const stopAt = Math.min(when + T60, end + 0.9);
  const lvl = fresh ? peak : peak * 0.6 * Math.exp(-off / tau);
  amp.gain.setValueAtTime(0, when);
  amp.gain.linearRampToValueAtTime(lvl, when + (fresh ? 0.003 : 0.03));
  amp.gain.setTargetAtTime(lvl * 0.6, when + 0.004, 0.5);
  if (when + 1.2 < end) amp.gain.setTargetAtTime(0.00001, when + 1.2, tau);
  if (end < stopAt) amp.gain.setTargetAtTime(0.00001, end, 0.14);
  for (const o of [car, mod, tine, tmod]) { o.start(when); o.stop(stopAt); }
  return handle(E, kill, [car, mod, tine, tmod], stopAt);
}

function glass(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const vel = s.vel;
  const T60 = clamp(3.2 * Math.pow(2, (76 - m) / 24), 0.6, 6);
  if (off > T60 * 0.4) return null;
  const kill = killer(E, out);
  const sum = ctx.createGain(); sum.connect(kill);
  const parts = [[1, 1, T60], [2, 0.16, T60 * 0.4], [2.76, 0.1, 0.22], [5.4, 0.05, 0.08], [8.93, 0.025, 0.04]];
  const srcs = [];
  const peak = 0.2 * Math.pow(vel, 1.2);
  const end = when + Math.max(0.05, s.d - off);
  const stopAt = when + T60 + 0.05;
  for (const [ratio, a, t60] of parts) {
    if (f * ratio > 16000) continue;
    if (off > 0 && ratio > 2.1) continue;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * ratio;
    const g = ctx.createGain();
    const tau = t60 / 6.9;
    const lvl = peak * a * (off > 0 ? Math.exp(-off / tau) : 1);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(lvl, when + (off > 0 ? 0.03 : 0.0015));
    g.gain.setTargetAtTime(0.00001, when + 0.002, tau);
    if (s.short && end < stopAt) g.gain.setTargetAtTime(0.00001, end, 0.05);
    o.connect(g); g.connect(sum);
    o.start(when); o.stop(stopAt);
    srcs.push(o);
  }
  if (off <= 0) {
    const nz = noise(E, when, 0.03, 'white', s.seed);
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 5000;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(peak * 0.15, when); ng.gain.setTargetAtTime(0, when + 0.001, 0.004);
    nz.connect(hp); hp.connect(ng); ng.connect(sum);
  }
  return handle(E, kill, srcs, stopAt);
}

function bell(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const vel = s.vel;
  const T60 = clamp(7 * Math.pow(2, (67 - m) / 24), 1.5, 12);
  if (off > T60 * 0.4) return null;
  const kill = killer(E, out);
  const sum = ctx.createGain(); sum.connect(kill);
  const parts = [[0.5, 0.25, 1.1], [1, 1, 1], [1.183, 0.32, 0.7], [1.506, 0.22, 0.6], [2, 0.42, 0.5], [2.514, 0.14, 0.32], [3.011, 0.1, 0.25], [4.166, 0.06, 0.15]];
  const peak = 0.13 * Math.pow(vel, 1.15);
  const srcs = [];
  const stopAt = when + T60 + 0.05;
  const r = L.rng(s.seed);
  for (const [ratio, a, k] of parts) {
    if (f * ratio > 15000) continue;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.value = f * ratio; o.detune.value = (r() - 0.5) * 6;
    const g = ctx.createGain();
    const tau = (T60 * k) / 6.9;
    const lvl = peak * a * (off > 0 ? Math.exp(-off / tau) : 1);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(lvl, when + (off > 0 ? 0.03 : 0.002));
    g.gain.setTargetAtTime(0.00001, when + 0.003, tau);
    o.connect(g); g.connect(sum);
    o.start(when); o.stop(stopAt);
    srcs.push(o);
  }
  return handle(E, kill, srcs, stopAt);
}

function bass(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const vel = s.vel;
  if (off > 1.5) return null;
  const w = wave(ctx, 'bass', () => [1, 0.62, 0.34, 0.2, 0.12, 0.07, 0.045, 0.03, 0.02]);
  const kill = killer(E, out);
  const g = ctx.createGain(); g.connect(kill);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6; lp.connect(g);
  const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.connect(lp);
  const fresh = off <= 0;
  if (fresh) { o.detune.setValueAtTime(9, when); o.detune.setTargetAtTime(0, when + 0.005, 0.03); }
  const peak = 0.36 * Math.pow(vel, 1.1);
  const end = when + Math.max(0.05, s.d - off);
  const stopAt = end + 0.5;
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(fresh ? peak : peak * 0.4, when + (fresh ? 0.007 : 0.03));
  g.gain.setTargetAtTime(peak * 0.42, when + 0.01, 0.28);
  if (when + 0.6 < end) g.gain.setTargetAtTime(0.00001, when + 0.6, 1.9);
  g.gain.setTargetAtTime(0.00001, end, 0.07);
  const bright = s.bright != null ? s.bright : 0.5;
  lp.frequency.setValueAtTime(clamp(f * (5 + 6 * vel) * (0.6 + 0.8 * bright), 200, 3500), when);
  lp.frequency.setTargetAtTime(clamp(f * 2.6, 120, 1200), when + 0.01, 0.14);
  if (fresh) {
    const nz = noise(E, when, 0.06, 'pink', s.seed);
    const nlp = ctx.createBiquadFilter(); nlp.type = 'lowpass'; nlp.frequency.value = 500;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(peak * 0.5 * vel, when); ng.gain.setTargetAtTime(0, when + 0.001, 0.012);
    nz.connect(nlp); nlp.connect(ng); ng.connect(g);
  }
  o.start(when); o.stop(stopAt);
  return handle(E, kill, [o], stopAt);
}

// A small pop kit. A noise offset and three slightly separated hand
// transients give each backbeat a different, repeatable texture.
function kit(E, s, when, off, out) {
  if (off > 0.025) return null;
  const ctx = E.ctx, kill = killer(E, out), sources = [];
  const r = L.rng(s.seed);
  const gain = s.vel ** 1.2;
  function body(hz, settle, amount, decay) {
    const osc = ctx.createOscillator(), amp = ctx.createGain();
    osc.frequency.setValueAtTime(hz, when);
    osc.frequency.exponentialRampToValueAtTime(settle, when + 0.047);
    amp.gain.setValueAtTime(0, when);
    amp.gain.linearRampToValueAtTime(amount * gain, when + 0.003);
    amp.gain.exponentialRampToValueAtTime(0.00001, when + decay);
    osc.connect(amp); amp.connect(kill);
    osc.start(when); osc.stop(when + decay);
    sources.push(osc);
  }
  function burst(delay, freq, amount, decay, attack = 0.001) {
    const t = when + delay;
    const n = noise(E, t, decay, 'white', Math.floor(r() * 1e6));
    const bp = ctx.createBiquadFilter(), amp = ctx.createGain();
    bp.type = 'bandpass';
    bp.Q.value = 0.86;
    bp.frequency.value = Math.min(ctx.sampleRate * 0.46, freq * (0.88 + r() * 0.24));
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(gain * amount, t + attack);
    amp.gain.exponentialRampToValueAtTime(0.00001, t + decay);
    n.connect(bp); bp.connect(amp); amp.connect(kill);
    sources.push(n);
  }
  if (s.inst === 'drum') { body(92, 41, 0.95, 1.1); burst(0, 900, 0.2, 0.06); return handle(E, kill, sources, when + 1.1); }
  if (s.inst === 'cymbal') { burst(0, 7800, 0.3, 0.65, s.acc ? 0.003 : 0.5); return handle(E, kill, sources, when + 0.7); }
  switch (s.pts[0][1] % 12) {
    case 0: // C — kick
      body(143, 55, 0.83, 0.68);
      body(220, 110, 0.18, 0.28);
      burst(0, 2450, 0.29, 0.05);
      break;
    case 2: // D — handclap and rim
      body(245, 177, 0.21, 0.27);
      for (let i = 0; i < 3; i++) burst(i * 0.009 + r() * 0.003, 1450, 0.72, 0.071);
      burst(0.019, 2400, 0.47, 0.42);
      break;
    case 10: burst(0, 8200, 0.21, 0.64, 0.006); break;
    default: burst(0, 7600, 0.23, 0.17, 0.008);
  }
  return handle(E, kill, sources, when + 0.7);
}

function tick(E, s, when, off, out) {
  if (off > 0.02) return null;
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const vel = s.vel;
  const kill = killer(E, out);
  const peak = 0.3 * Math.pow(vel, 1.1);
  const nz = noise(E, when, 0.08, 'white', s.seed);
  const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = clamp(f * 2, 600, 9000); bp.Q.value = 4;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(peak, when); ng.gain.setTargetAtTime(0, when + 0.0005, 0.007);
  nz.connect(bp); bp.connect(ng); ng.connect(kill);
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
  const og = ctx.createGain();
  og.gain.setValueAtTime(0, when); og.gain.linearRampToValueAtTime(peak * 0.45, when + 0.001); og.gain.setTargetAtTime(0, when + 0.002, s.short ? 0.012 : 0.03);
  o.connect(og); og.connect(kill);
  o.start(when); o.stop(when + 0.25);
  return handle(E, kill, [o, nz], when + 0.25);
}

/* -------------------------------------------------------- held things */

function envelope(param, s, when, off, peak, attack, release) {
  // follow the sound's dynamic breakpoints, starting `off` seconds in
  const pts = s.amp.length ? s.amp : [[0, s.vel]];
  const dur = Math.max(0.05, s.d - off);
  const hardCut = !!(s.words && s.words.cut);
  const rel = hardCut ? 0.012 : release;
  const a = off > 0 ? 0.06 : Math.min(attack, dur * 0.5);
  param.setValueAtTime(0, when);
  param.linearRampToValueAtTime(peak * at(pts, off + a), when + a);
  for (const [t, v] of pts) {
    const relT = t - off;
    if (relT <= a + 0.005 || relT >= dur) continue;
    param.linearRampToValueAtTime(peak * v, when + relT);
  }
  param.linearRampToValueAtTime(peak * at(pts, s.d), when + dur);
  param.setTargetAtTime(0, when + dur, rel / 4);
  return when + dur + rel * 1.6;
}

function pad(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const kill = killer(E, out);
  const g = ctx.createGain(); g.connect(kill);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.7; lp.connect(g);
  const bright = s.bright != null ? s.bright : 0.5;
  lp.frequency.value = clamp(f * (1.6 + 4 * bright) * (0.7 + s.vel), 250, 5000);
  const lfo = ctx.createOscillator(); lfo.frequency.value = 0.09 + (s.seed % 100) / 1500;
  const lg = ctx.createGain(); lg.gain.value = lp.frequency.value * 0.18;
  lfo.connect(lg); lg.connect(lp.frequency);
  const srcs = [lfo];
  for (const dt of [-9, 0, 8]) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = dt;
    const og = ctx.createGain(); og.gain.value = dt ? 0.3 : 0.4;
    o.connect(og); og.connect(lp); srcs.push(o);
  }
  const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = f;
  const sg = ctx.createGain(); sg.gain.value = 0.35; sub.connect(sg); sg.connect(g); srcs.push(sub);
  const stopAt = envelope(g.gain, s, when, off, 0.085, clamp(s.d * 0.4, 0.15, 1.4), 1.6);
  for (const o of srcs) { o.start(when); o.stop(stopAt); }
  return handle(E, kill, srcs, stopAt);
}

function strings(E, s, when, off, out) {
  const ctx = E.ctx;
  const m = s.pts[0][1];
  const f = mtof(m, E.tuning, E.temperament);
  const kill = killer(E, out);
  const g = ctx.createGain(); g.connect(kill);
  const body = bodyChain(ctx, 'violin', g, m < 55 ? 0.55 : 1);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5;
  const bright = s.bright != null ? s.bright : 0.5;
  lp.frequency.value = clamp(f * (4 + 6 * bright) * (0.6 + s.vel), 600, 8000);
  lp.connect(body);
  const r = L.rng(s.seed);
  const srcs = [];
  const w = wave(ctx, 'bow', bowWave);
  for (const dt of [-11, -4, 4, 12]) {
    const o = ctx.createOscillator(); o.setPeriodicWave(w); o.frequency.value = f; o.detune.value = dt;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 4.8 + r() * 1.4;
    const lg = ctx.createGain(); lg.gain.value = 7 + 6 * (s.vib || 0.5);
    lfo.connect(lg); lg.connect(o.detune);
    const og = ctx.createGain(); og.gain.value = 0.25;
    o.connect(og); og.connect(lp);
    srcs.push(o, lfo);
  }
  const stopAt = envelope(g.gain, s, when, off, 0.07, clamp(s.d * 0.3, 0.12, 0.7), 0.7);
  for (const o of srcs) { o.start(when); o.stop(stopAt); }
  return handle(E, kill, srcs, stopAt);
}

/* --------------------------------------------- bowed, sung, blown lines */

const BODIES = {
  violin: [[275, 7, 6], [460, 5, 4.5], [565, 3, 6], [800, -2, 3], [1250, 3, 3], [1700, -3, 4], [2650, 6, 1.5], [3350, 3, 4], [4600, -4, 2]],
  viola: [[230, 7, 6], [390, 5, 4.5], [480, 3, 6], [700, -2, 3], [1050, 3, 3], [1450, -3, 4], [2300, 5, 1.5], [3000, 3, 4], [4100, -4, 2]],
  cello: [[110, 6, 5], [200, 6, 4], [290, 4, 5], [420, -2, 3], [600, 3, 3], [900, -2, 4], [1400, 4, 1.6], [2100, 2, 3], [3200, -5, 2]],
};
function bodyChain(ctx, kind, dest, scale = 1) {
  const list = BODIES[kind] || BODIES.violin;
  let node = dest;
  const shelf = ctx.createBiquadFilter();
  shelf.type = 'highshelf'; shelf.frequency.value = kind === 'cello' ? 3000 : 6000; shelf.gain.value = -9;
  shelf.connect(node); node = shelf;
  for (let i = list.length - 1; i >= 0; i--) {
    const [hz, db, q] = list[i];
    const b = ctx.createBiquadFilter();
    b.type = 'peaking'; b.frequency.value = hz * scale; b.gain.value = db; b.Q.value = q;
    b.connect(node); node = b;
  }
  return node;
}
function bowWave() {
  const r = L.rng(4417);
  const a = [];
  for (let n = 1; n <= 72; n++) a.push((1 / n) * (0.82 + r() * 0.36));
  return a;
}

// pitch, vibrato and the tiny life of a held note, shared by every line voice
function linePitch(E, s, osc, when, off, opts) {
  const ctx = E.ctx;
  const pts = s.pts;
  const dur = Math.max(0.05, s.d - off);
  let i0 = 0;
  while (i0 + 1 < pts.length && pts[i0 + 1][0] <= off) i0++;
  let curM = pts[i0][1];
  osc.frequency.setValueAtTime(mtof(curM, E.tuning, E.temperament), when);
  const changes = [];
  for (let i = i0 + 1; i < pts.length; i++) {
    const [rel, m, g] = pts[i];
    const t = when + rel - off;
    if (rel - off >= dur) break;
    osc.frequency.setValueAtTime(mtof(curM, E.tuning, E.temperament), t);
    osc.frequency.exponentialRampToValueAtTime(mtof(m, E.tuning, E.temperament), t + Math.max(0.012, g));
    changes.push(rel - off);
    curM = m;
  }
  // vibrato: blooms after the note settles; dips a little at each change of note
  const words = s.words || {};
  const r = L.rng(s.seed ^ 0x51f1);
  const lfo = ctx.createOscillator();
  lfo.type = 'sine';
  lfo.frequency.value = opts.rate + (r() - 0.5) * 0.5;
  const depth = ctx.createGain();
  const vib = s.vibShape != null ? s.vibShape : (s.vib != null ? s.vib : 0.6);
  let D = (opts.depth[0] + opts.depth[1] * vib) * (words.wide ? 1.7 : 1) * (words.still ? 0 : 1);
  const bloom = !!words.bloom;
  const delay = bloom ? Math.min(0.9, dur * 0.35) : opts.delay;
  const rise = bloom ? Math.min(1.6, dur * 0.4) : opts.rise;
  depth.gain.setValueAtTime(off > 0.3 ? D * 0.8 : 0, when);
  if (off <= 0.3) {
    depth.gain.setValueAtTime(0, when + Math.min(delay, dur * 0.4));
    depth.gain.linearRampToValueAtTime(D * (bloom ? 0.9 : 0.75), when + Math.min(delay + rise, dur * 0.7));
  }
  // long notes deepen as they're held
  if (dur > 1.6) depth.gain.linearRampToValueAtTime(D * (bloom ? 1.35 : 1.05), when + dur * 0.8);
  for (const c of changes) {
    if (c < 0.2) continue;
    depth.gain.linearRampToValueAtTime(D * 0.35, when + c + 0.03);
    depth.gain.linearRampToValueAtTime(D * 0.85, when + c + 0.32);
  }
  lfo.connect(depth); depth.connect(osc.detune);
  // rate drifts, as a hand does
  curve(lfo.frequency, Float32Array.from(wobble(s.seed ^ 0x77, dur, 4, 0.45), (x) => opts.rate + x), when, dur);
  // the note is found: a small scoop in, then a slow wander of a few cents
  const jit = ctx.createConstantSource();
  jit.offset.value = 1;
  const jg = ctx.createGain();
  const wob = wobble(s.seed ^ 0x2a, dur, 20, opts.wander, 0.92);
  if (off <= 0) {
    const n = Math.min(wob.length, Math.ceil(opts.scoopTime * 20) + 1);
    for (let k = 0; k < n; k++) wob[k] += opts.scoop * Math.pow(1 - k / n, 2);
  }
  curve(jg.gain, wob, when, dur);
  jit.connect(jg); jg.connect(osc.detune);
  return [lfo, jit];
}

// a natural swell on long held notes, and the bow's small unevenness
function lineLife(E, s, gainNode, when, off, amount) {
  const dur = Math.max(0.05, s.d - off);
  const w = wobble(s.seed ^ 0x99, dur, 20, amount, 0.8);
  const vals = new Float32Array(w.length);
  const shaped = s.amp.length > 2 || (s.words && Object.keys(s.words).length);
  for (let k = 0; k < w.length; k++) {
    const x = (k / (w.length - 1)) * dur + off;
    let swell = 1;
    if (!shaped && s.d > 1.4) { const u = x / s.d; swell = 1 + 0.14 * Math.sin(Math.PI * Math.min(1, u * 1.15)); }
    vals[k] = (1 + w[k]) * swell;
  }
  curve(gainNode.gain, vals, when, dur);
}

function bowed(kind) {
  return function (E, s, when, off, out) {
    const ctx = E.ctx;
    const kill = killer(E, out);
    const m0 = s.pts[0][1];
    const env = ctx.createGain();
    const life = ctx.createGain();
    env.connect(life); life.connect(kill);
    const scale = kind === 'cello' ? 1 : kind === 'viola' ? 1 : 1;
    const bodyIn = bodyChain(ctx, kind, env, scale);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.6; lp.connect(bodyIn);
    const osc = ctx.createOscillator();
    osc.setPeriodicWave(wave(ctx, 'bow', bowWave));
    osc.connect(lp);
    const bright = s.bright != null ? s.bright : 0.5;
    const top = kind === 'cello' ? 4200 : 7600;
    const bottom = kind === 'cello' ? 900 : 1700;
    // bow pressure: louder is brighter
    const pts = s.amp.length ? s.amp : [[0, s.vel]];
    const dur = Math.max(0.05, s.d - off);
    const cut = (v) => clamp(bottom + (top - bottom) * Math.pow(v, 0.75) * (0.55 + 0.9 * bright), 500, 12000);
    lp.frequency.setValueAtTime(cut(at(pts, off)), when);
    for (const [t, v] of pts) { if (t > off && t - off < dur) lp.frequency.linearRampToValueAtTime(cut(v), when + t - off); }
    const opts = kind === 'cello'
      ? { rate: 5.1, depth: [9, 20], delay: 0.22, rise: 0.5, wander: 2.5, scoop: -12, scoopTime: 0.09 }
      : { rate: 5.7, depth: [8, 18], delay: 0.18, rise: 0.42, wander: 2.2, scoop: -9, scoopTime: 0.07 };
    const extra = linePitch(E, s, osc, when, off, opts);
    lineLife(E, s, life, when, off, 0.045);
    // the bow on the string
    const nz = noise(E, when, dur + 0.5, 'white', s.seed);
    const nbp = ctx.createBiquadFilter(); nbp.type = 'bandpass'; nbp.frequency.value = kind === 'cello' ? 2200 : 4200; nbp.Q.value = 0.8;
    const ng = ctx.createGain();
    const breath = 0.06;
    ng.gain.setValueAtTime(off > 0 ? breath * 0.4 : breath * (s.acc ? 2.6 : 1.5), when);
    ng.gain.setTargetAtTime(breath * 0.35, when + 0.02, 0.08);
    ng.gain.setTargetAtTime(0, when + dur, 0.05);
    nz.connect(nbp); nbp.connect(ng); ng.connect(lp);
    const peak = (kind === 'cello' ? 0.3 : 0.24) * (m0 > 88 ? 0.85 : 1);
    const lowSoft = at(pts, 0) < 0.25;
    const attack = s.acc ? 0.03 : s.short ? 0.025 : lowSoft ? 0.2 : 0.085;
    const release = s.short ? 0.09 : 0.2;
    const stopAt = envelope(env.gain, s, when, off, peak, attack, release);
    osc.start(when); osc.stop(stopAt);
    for (const x of extra) { x.start(when); x.stop(stopAt); }
    return handle(E, kill, [osc, nz, ...extra], stopAt);
  };
}

const VOWELS = {
  mm: [[260, 1, 5], [1000, 0.08, 6], [2200, 0.04, 10]],
  oo: [[310, 1, 5], [860, 0.4, 7], [2250, 0.12, 11]],
  oh: [[460, 1, 6], [820, 0.5, 7], [2800, 0.1, 12]],
  ah: [[730, 1, 7], [1100, 0.55, 9], [2500, 0.22, 12]],
  ee: [[290, 1, 5], [2200, 0.35, 12], [2950, 0.25, 14]],
};
function hum(E, s, when, off, out) {
  const ctx = E.ctx;
  const kill = killer(E, out);
  const voice = E.c.voices[s.v];
  const vw = VOWELS[voice && voice.vowel] || VOWELS.mm;
  const m0 = s.pts[0][1];
  const env = ctx.createGain(); const life = ctx.createGain();
  env.connect(life); life.connect(kill);
  const sum = ctx.createGain(); sum.connect(env);
  const lift = 1 + clamp((m0 - 57) / 40, -0.1, 0.35) * 0.4;
  const src = ctx.createGain();
  for (const [hz, a, q] of vw) {
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz * lift; bp.Q.value = q;
    const g = ctx.createGain(); g.gain.value = a * 2.2;
    src.connect(bp); bp.connect(g); g.connect(sum);
  }
  const direct = ctx.createBiquadFilter(); direct.type = 'lowpass';
  direct.frequency.value = (voice && voice.vowel === 'mm') || !voice ? 650 : 1400;
  const dg = ctx.createGain(); dg.gain.value = 0.55;
  src.connect(direct); direct.connect(dg); dg.connect(sum);
  const osc = ctx.createOscillator();
  osc.setPeriodicWave(wave(ctx, 'glottal', () => { const a = []; for (let n = 1; n <= 40; n++) a.push(n === 1 ? 1 : 0.9 / Math.pow(n, 1.9)); return a; }));
  osc.connect(src);
  const extra = linePitch(E, s, osc, when, off, { rate: 5.0, depth: [12, 20], delay: 0.3, rise: 0.55, wander: 3.5, scoop: -28, scoopTime: 0.14 });
  lineLife(E, s, life, when, off, 0.06);
  const dur = Math.max(0.05, s.d - off);
  const nz = noise(E, when, dur + 0.5, 'pink', s.seed);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(off > 0 ? 0.05 : 0.16, when); ng.gain.setTargetAtTime(0.05, when + 0.05, 0.15);
  const nbp = ctx.createBiquadFilter(); nbp.type = 'bandpass'; nbp.frequency.value = 1600; nbp.Q.value = 0.6;
  nz.connect(nbp); nbp.connect(ng); ng.connect(src);
  const stopAt = envelope(env.gain, s, when, off, 0.26, s.acc ? 0.05 : 0.13, 0.26);
  osc.start(when); osc.stop(stopAt);
  for (const x of extra) { x.start(when); x.stop(stopAt); }
  return handle(E, kill, [osc, nz, ...extra], stopAt);
}

function flute(E, s, when, off, out) {
  const ctx = E.ctx;
  const kill = killer(E, out);
  const env = ctx.createGain(); const life = ctx.createGain();
  env.connect(life); life.connect(kill);
  const osc = ctx.createOscillator();
  osc.setPeriodicWave(wave(ctx, 'flute', () => [1, 0.22, 0.08, 0.035, 0.015]));
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5000;
  osc.connect(lp); lp.connect(env);
  const extra = linePitch(E, s, osc, when, off, { rate: 5.0, depth: [5, 12], delay: 0.25, rise: 0.5, wander: 2, scoop: -6, scoopTime: 0.06 });
  lineLife(E, s, life, when, off, 0.07);
  const dur = Math.max(0.05, s.d - off);
  const f0 = mtof(s.pts[0][1], E.tuning, E.temperament);
  const nz = noise(E, when, dur + 0.5, 'white', s.seed);
  const nbp = ctx.createBiquadFilter(); nbp.type = 'bandpass'; nbp.frequency.value = clamp(f0 * 2.2, 800, 9000); nbp.Q.value = 1.2;
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(off > 0 ? 0.03 : 0.22, when); ng.gain.setTargetAtTime(0.035, when + 0.03, 0.05);
  nz.connect(nbp); nbp.connect(ng); ng.connect(env);
  const stopAt = envelope(env.gain, s, when, off, 0.22, s.acc ? 0.03 : 0.06, 0.12);
  osc.start(when); osc.stop(stopAt);
  for (const x of extra) { x.start(when); x.stop(stopAt); }
  return handle(E, kill, [osc, nz, ...extra], stopAt);
}

/* ------------------------------------------------------------- a room */

function room(E, s, when, off, out) {
  // people talking somewhere near: a few murmuring voices and the air of a room
  // higher bright= brings one closer, crisper speaker forward; (cut) stops dead mid-syllable
  const ctx = E.ctx;
  const kill = killer(E, out);
  const env = ctx.createGain(); env.connect(kill);
  const bright = s.bright != null ? s.bright : 0.5;
  const close = clamp((bright - 0.5) * 2, 0, 1); // 0 = classic room bed, 1 = close speaker
  const hardCut = !!(s.words && s.words.cut);
  const tail = hardCut ? 0.025 : 0.6;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600 + close * 1900; lp.Q.value = 0.3; lp.connect(env);
  const dur = Math.max(0.1, s.d - off);
  const full = s.d;
  const level = clamp(at(s.amp, off), 0.05, 1);
  const talkers = close > 0.45 ? Math.max(1, Math.round(1 + (1 - close) * 2)) : Math.round(2 + level * 5);
  const r = L.rng(s.seed);
  const srcs = [];
  const RATE = 25;
  const glottal = wave(ctx, 'glottal', () => { const a = []; for (let n = 1; n <= 40; n++) a.push(n === 1 ? 1 : 0.9 / Math.pow(n, 1.9)); return a; });
  for (let k = 0; k < talkers; k++) {
    const kr = L.rng(s.seed + k * 7919);
    const base = close > 0.45 && k === 0 ? 112 + kr() * 28 : (kr() < 0.5 ? 95 + kr() * 45 : 175 + kr() * 70);
    const n = Math.ceil(full * RATE) + 2;
    const pitch = new Float32Array(n), f1 = new Float32Array(n), f2 = new Float32Array(n), amp = new Float32Array(n);
    let talking = close > 0.45 && k === 0 ? true : kr() < 0.5;
    let left = close > 0.45 && k === 0 ? 1.4 + kr() * 1.8 : 0.5 + kr() * 2.5, syl = 0, sylLen = 0.18, phraseT = 0;
    let p = base, ff1 = 500, ff2 = 1500, tf1 = 500, tf2 = 1500;
    for (let i = 0; i < n; i++) {
      const dt = 1 / RATE;
      const tCur = i * dt;
      // if (cut), keep the primary voice speaking through the last moment so the stop lands mid-syllable
      const forceSpeak = hardCut && k === 0 && tCur >= Math.max(0, full - 0.75);
      left -= dt;
      if (left <= 0) {
        talking = forceSpeak ? true : !talking;
        left = talking ? 0.8 + kr() * 3.2 : (close > 0.45 ? 0.28 + kr() * 0.65 : 0.4 + kr() * 2.4);
        phraseT = 0;
      }
      if (forceSpeak) talking = true;
      phraseT += dt;
      syl -= dt;
      if (syl <= 0) {
        sylLen = 0.11 + kr() * (close > 0.45 ? 0.15 : 0.2);
        syl = sylLen;
        tf1 = 300 + kr() * 520; tf2 = 900 + kr() * 1500;
      }
      const sylPhase = 1 - syl / sylLen;
      const sylAmp = Math.sin(Math.PI * clamp(sylPhase, 0, 1));
      const decl = 1 - Math.min(0.18, phraseT * 0.05);
      p += ((base * decl * (1 + (kr() - 0.5) * 0.35)) - p) * 0.25;
      ff1 += (tf1 - ff1) * 0.5; ff2 += (tf2 - ff2) * 0.5;
      pitch[i] = p; f1[i] = ff1; f2[i] = ff2;
      amp[i] = talking ? ((close > 0.45 && k === 0 ? 0.42 : 0.3) + 0.7 * sylAmp) * (0.65 + 0.35 * kr()) : 0;
    }
    const sl = (arr) => arr.subarray(Math.min(arr.length - 2, Math.floor(off * RATE)));
    const o = ctx.createOscillator(); o.setPeriodicWave(glottal);
    const b1 = ctx.createBiquadFilter(); b1.type = 'bandpass'; b1.Q.value = 4 + close * 1.6;
    const b2 = ctx.createBiquadFilter(); b2.type = 'bandpass'; b2.Q.value = 6 + close * 1.8;
    const g = ctx.createGain(); g.gain.value = 0;
    const g2 = ctx.createGain(); g2.gain.value = 0.45 + close * 0.18;
    const pn = ctx.createStereoPanner(); pn.pan.value = close > 0.45 && k === 0 ? (r() * 2 - 1) * 0.2 : (r() * 2 - 1) * 0.75;
    o.connect(b1); o.connect(b2); b1.connect(g); b2.connect(g2); g2.connect(g); g.connect(pn); pn.connect(lp);
    curve(o.frequency, sl(pitch), when, dur);
    curve(b1.frequency, sl(f1), when, dur);
    curve(b2.frequency, sl(f2), when, dur);
    curve(g.gain, sl(amp), when, dur);
    o.start(when); o.stop(when + dur + tail);
    srcs.push(o);
  }
  // the air of the room
  const nz = noise(E, when, dur + tail, 'pink', s.seed);
  const nl = ctx.createBiquadFilter(); nl.type = 'lowpass'; nl.frequency.value = 520 + close * 680;
  const ng = ctx.createGain(); ng.gain.value = 0.5 - close * 0.40;
  nz.connect(nl); nl.connect(ng); ng.connect(lp);
  srcs.push(nz);
  const attack = s.acc ? 0.025 : Math.min(1.5, dur * 0.3);
  const release = hardCut ? 0.012 : 1.5;
  const peak = close > 0.45 ? 0.18 : 0.13;
  const stopAt = envelope(env.gain, s, when, off, peak, attack, release);
  return handle(E, kill, srcs, stopAt);
}

// Plucked string and struck bar share an excitation, but not a spectrum.
// Each mode has its own decay. Listen for the wooden "tok" to disappear
// first, leaving just the note in the resonator, or a pair of beating strings.
function resonantAttack(E, s, when, off, out) {
  const bar = s.inst === 'marimba';
  const ctx = E.ctx, r = L.rng(s.seed ^ 0x682a);
  const m = s.pts[0][1], freq = mtof(m, E.tuning, E.temperament);
  const b = s.bright, v = s.vel;
  const hard = clamp(b * 0.6 + v * 0.38 + (s.acc ? 0.10 : 0), 0, 1);
  const tau = bar ? clamp(0.48 * (220 / freq) ** 0.72, 0.105, 0.88)
    : clamp(0.78 * (220 / freq) ** 0.62, 0.24, 1.35);
  const release = s.short ? 0.055 : bar ? 0.47 : 0.19;
  const lifetime = Math.min(s.d + release, 7 * tau);
  if (off >= lifetime - 0.005) return null;

  const kill = killer(E, out), sources = [], end = when + lifetime - off;
  const damp = ctx.createGain();
  damp.connect(kill);
  damp.gain.setValueAtTime(0, when);
  damp.gain.linearRampToValueAtTime(1, when + Math.min(off ? 0.02 : 0.0015, (end - when) * 0.3));
  damp.gain.setTargetAtTime(0, when + Math.max(0.015, s.d - off), release / 5);
  const peak = (bar ? 0.36 : 0.30) * Math.pow(v, 1.15);
  function mode(ratio, amount, life, attack, cents = 0) {
    const hz = freq * ratio;
    const a = amount * peak * Math.exp(-off / life);
    if (hz > Math.min(13500, ctx.sampleRate * 0.43) || Math.abs(a) < 0.00006) return;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = hz;
    if (!bar) {
      o.detune.setValueAtTime(cents + 7 * v * Math.exp(-off / 0.04), when);
      o.detune.setTargetAtTime(cents, when, 0.04);
    }
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(a, when + attack);
    g.gain.setTargetAtTime(0, when + attack, life);
    o.connect(g); g.connect(damp);
    o.start(when); o.stop(Math.min(end, when + attack + 8 * life));
    sources.push(o);
  }

  if (bar) {
    // The low bars are cut to tune the first overtone near 4f and
    // the next near 10f. High bars approach a free beam's modal ratios.
    const high = clamp((m - 68) / 22, 0, 1);
    const onset = 0.005 - hard * 0.003;
    mode(1, 0.76, tau, onset);
    mode(0.999, 0.39, tau * 0.69, 0.024);
    mode(4.006 - 1.2 * high, 0.08 + 0.53 * hard, 0.034 + tau * 0.13, onset);
    mode(9.97 - 4.5 * high, 0.035 + 0.54 * hard ** 2, 0.027, 0.0018);
    mode(18.4 - 9 * high, 0.32 * hard ** 2, 0.012, 0.0015);
  } else {
    // String displacement depends on where the finger left it.
    // The bridge-side pluck has fewer cancellations in the low harmonics.
    const pos = 0.245 - 0.157 * b + 0.024 * (r() - 0.5);
    const stiff = 0.000045 * Math.max(1, freq / 300);
    for (let n = 1; n <= 11; n++) {
      const ratio = n * Math.sqrt((1 + stiff * n * n) / (1 + stiff));
      const amp = Math.sin(Math.PI * n * pos) / (Math.sin(Math.PI * pos) * n ** (1.65 - hard * 0.38));
      const life = tau / (1 + 0.062 * (n * n - 1));
      mode(ratio, amp * (n === 1 ? 0.78 : 1), life, 0.0035);
      if (n <= 2) mode(ratio, amp * 0.30, life * 1.26, 0.015, -2.7 + r() * 0.7);
    }
    mode(105 / freq, 0.14, 0.045, 0.007);
    mode(204 / freq, 0.105, 0.04, 0.004);
  }

  if (off === 0) {
    const burst = noise(E, when, 0.09, 'white', s.seed);
    const bp = ctx.createBiquadFilter(), g = ctx.createGain();
    bp.type = 'bandpass'; bp.Q.value = bar ? 0.88 : 1.35;
    bp.frequency.value = (bar ? 550 : 1150) + hard * 1950;
    g.gain.setValueAtTime(peak * (bar ? 0.75 : 0.39) * (0.28 + hard), when);
    g.gain.setTargetAtTime(0, when, bar ? 0.006 : 0.010);
    burst.connect(bp); bp.connect(g); g.connect(damp);
    sources.push(burst);
  }
  return handle(E, kill, sources, end);
}

// Reed and lip. Breath pressure drives the harmonic envelope independently
// of level, so a crescendo inside a sustained slur can change its colour.
function wind(E, s, when, off, out) {
  const reed = s.inst === 'clarinet';
  const ctx = E.ctx, kill = killer(E, out);
  const dur = Math.max(0.05, s.d - off);
  const env = ctx.createGain(), life = ctx.createGain();
  env.connect(life); life.connect(kill);
  const osc = ctx.createOscillator(), lp = ctx.createBiquadFilter();
  const body = ctx.createBiquadFilter();
  body.type = 'peaking'; body.frequency.value = reed ? 1460 : 835;
  body.Q.value = reed ? 1.28 : 0.81; body.gain.value = reed ? 2.6 : 3.7;
  lp.type = 'lowpass'; lp.Q.value = -1.5;
  osc.connect(lp); lp.connect(body); body.connect(env);
  const bright = s.bright;
  if (reed) {
    // The closed tube favours odd harmonics, less strongly in the upper register.
    const band = clamp(Math.round((s.pts[0][1] - 60) / 4), 0, 5);
    osc.setPeriodicWave(wave(ctx, 'reed:' + band, () => [
      1, 0.064 + 0.041 * band, 0.55 - 0.055 * band, 0.064, 0.31 - 0.03 * band,
      0.058, 0.24, 0.042, 0.14, 0.029, 0.10, 0.019, 0.075, 0.01, 0.06,
    ]));
  } else {
    osc.setPeriodicWave(wave(ctx, 'flugel', () => [
      1, 0.81, 0.54, 0.39, 0.29, 0.225, 0.166, 0.128, 0.092, 0.074, 0.061,
      0.043, 0.036, 0.029, 0.019, 0.015, 0.012, 0.009, 0.006,
    ]));
  }
  const extra = linePitch(E, s, osc, when, off, reed ?
    { rate: 4.9, depth: [0, 8], delay: 0.31, rise: 0.51, wander: 2.5, scoop: -5, scoopTime: 0.05 } :
    { rate: 5.3, depth: [2, 16], delay: 0.19, rise: 0.43, wander: 3.8, scoop: s.acc ? -10 : -22, scoopTime: 0.095 });
  lineLife(E, s, life, when, off, reed ? 0.073 : 0.094);
  const attack = s.acc ? 0.022 : reed ? 0.043 : 0.072;
  const stop = envelope(env.gain, s, when, off, reed ? 0.255 : 0.283, attack, reed ? 0.115 : 0.17);
  const cutoff = (vol, note) => {
    const f = mtof(note, E.tuning, E.temperament);
    const p = vol * (0.53 + 0.94 * bright);
    return clamp(reed ? f * 1.7 + 390 + p * 2680 : f * 1.23 + 180 + p * p * 3200, 260, 10100);
  };
  let i = 0;
  while (i + 1 < s.pts.length && s.pts[i + 1][0] <= off) i++;
  const start = cutoff(at(s.amp, off), s.pts[i][1]);
  lp.frequency.setValueAtTime(off ? start : start * (s.acc ? 1.26 : 0.56), when);
  const a = Math.min(attack * 1.4, dur * 0.42);
  lp.frequency.exponentialRampToValueAtTime(start, when + a);
  for (const [t, vol] of s.amp) {
    if (t <= off + a || t > s.d) continue;
    while (i + 1 < s.pts.length && s.pts[i + 1][0] <= t) i++;
    lp.frequency.exponentialRampToValueAtTime(cutoff(vol, s.pts[i][1]), when + t - off);
  }
  lp.frequency.setTargetAtTime(420, when + dur, 0.044);
  const air = noise(E, when, stop - when, 'white', s.seed), form = ctx.createBiquadFilter(), g = ctx.createGain();
  form.type = 'bandpass'; form.frequency.value = reed ? 2280 : 1660; form.Q.value = 1.21;
  g.gain.setValueAtTime(off ? 0.028 : s.acc ? 0.29 : 0.16, when);
  g.gain.setTargetAtTime(reed ? 0.031 : 0.021, when + 0.012, 0.026);
  air.connect(form); form.connect(g); g.connect(env);
  for (const src of [osc, ...extra]) { src.start(when); src.stop(stop); }
  return handle(E, kill, [osc, ...extra, air], stop);
}

const VOICES = {
  nylon: resonantAttack, marimba: resonantAttack, clarinet: wind, flugel: wind,
  horn: wind, cymbal: kit, drum: kit,
  piano, fortepiano, organ, harp, keys, glass, bell, bass, tick, kit, pad, strings, room, hum, flute,
  violin: bowed('violin'), viola: bowed('viola'), cello: bowed('cello'),
};

/* ----------------------------------------------------- wav, for keeping */

function encodeWav(buffer) {
  const ch = buffer.numberOfChannels, n = buffer.length, sr = buffer.sampleRate;
  const data = new DataView(new ArrayBuffer(44 + n * ch * 2));
  const str = (o, s) => { for (let i = 0; i < s.length; i++) data.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); data.setUint32(4, 36 + n * ch * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  data.setUint32(16, 16, true); data.setUint16(20, 1, true); data.setUint16(22, ch, true);
  data.setUint32(24, sr, true); data.setUint32(28, sr * ch * 2, true); data.setUint16(32, ch * 2, true);
  data.setUint16(34, 16, true); str(36, 'data'); data.setUint32(40, n * ch * 2, true);
  const chans = [];
  for (let c = 0; c < ch; c++) chans.push(buffer.getChannelData(c));
  const r = L.rng(1);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const dither = (r() - r()) / 32768;
      const v = clamp(chans[c][i] + dither, -1, 1);
      data.setInt16(o, v < 0 ? v * 0x8000 : v * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([data], { type: 'audio/wav' });
}

root.MelodyAudio = { Engine, prepare, completeBank, VOICES, ROOMS, TRIM, encodeWav, paramValue, mtof };
})(typeof globalThis !== 'undefined' ? globalThis : this);
