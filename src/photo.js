/* Melody of Life · the frequency photo
 *
 * A photograph made from a rendered sound: time runs across, pitch rises
 * upward, brightness is loudness, and the level runs underneath. It receives
 * an AudioBuffer and nothing else — never the score, the story or the names.
 *
 * Pass { from, to, fmin, fmax, pitches } to develop a close-up loupe of any
 * stretch of the sound.
 */
(function (root) {
'use strict';

const W = 1200, H = 552;
const X0 = 58, X1 = 1184, Y0 = 14, Y1 = 418;
const WY0 = 428, WY1 = 492;
const PW = X1 - X0, PH = Y1 - Y0;   // 1126 × 404
const FMIN = 35, FMAX = 14000;
const RANGE = 60;                   // dB between the background and the brightest mark
const FONT = '12px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SMALL = '11px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

// The same night-to-amber light as the rest of the instrument.
const PALETTE = [
  [0.00, [4, 6, 15]],
  [0.14, [8, 13, 32]],
  [0.28, [22, 24, 68]],
  [0.42, [62, 38, 100]],
  [0.55, [128, 43, 92]],
  [0.68, [197, 72, 72]],
  [0.80, [245, 127, 74]],
  [0.90, [255, 187, 112]],
  [1.00, [255, 240, 198]],
];

function buildLut(stops) {
  const lut = new Uint8Array(1024 * 3);
  for (let i = 0; i < 1024; i++) {
    const u = i / 1023;
    let k = 0;
    while (k < stops.length - 2 && u > stops[k + 1][0]) k++;
    const a = stops[k], b = stops[k + 1];
    const f = b[0] === a[0] ? 0 : (u - a[0]) / (b[0] - a[0]);
    for (let c = 0; c < 3; c++) lut[i * 3 + c] = Math.round(a[1][c] + (b[1][c] - a[1][c]) * f);
  }
  return lut;
}
const LUT = buildLut(PALETTE);

const fftCache = new Map();
function makeFft(n) {
  if (fftCache.has(n)) return fftCache.get(n);
  const bits = Math.round(Math.log2(n));
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let x = i, y = 0;
    for (let b = 0; b < bits; b++) { y = (y << 1) | (x & 1); x >>= 1; }
    rev[i] = y;
  }
  const twr = new Float64Array(n / 2), twi = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) {
    const a = -2 * Math.PI * k / n;
    twr[k] = Math.cos(a); twi[k] = Math.sin(a);
  }
  const fft = function fft(re, im) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        let t = re[i]; re[i] = re[j]; re[j] = t;
        t = im[i]; im[i] = im[j]; im[j] = t;
      }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, stride = n / len;
      for (let i = 0; i < n; i += len) {
        for (let k = 0; k < half; k++) {
          const wr = twr[k * stride], wi = twi[k * stride];
          const a = i + k, b = a + half;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr; im[b] = im[a] - ti;
          re[a] += tr; im[a] += ti;
        }
      }
    }
  };
  fftCache.set(n, fft);
  return fft;
}

function fmtHz(f) {
  if (f < 1000) return String(f);
  const k = f / 1000;
  return (k === Math.round(k) ? String(k) : k.toFixed(1)) + 'k';
}
function fmtTime(sec, precise = false) {
  sec = Math.max(0, sec);
  if (precise) {
    const m = Math.floor(sec / 60), s = sec - m * 60;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
  }
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? h + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0')
    : m + ':' + String(s).padStart(2, '0');
}
function tickStep(span) {
  for (const s of [0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) if (span / s <= 9) return s;
  return 900;
}
const nextTick = () => new Promise((resolve) => setTimeout(resolve, 0));
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function chooseFftSize(span, opts) {
  if (opts.fft) return opts.fft;
  // Tighter window when zoomed close so attacks and vibrato waves stay crisp.
  return span <= 12 ? 4096 : 8192;
}

function sampleMono(left, right, i) {
  return right ? (left[i] + right[i]) * 0.5 : left[i];
}

function analyzeSpec(audio, fromSec, toSec, opts = {}) {
  const sr = audio.sampleRate || 44100;
  const length = Math.max(1, audio.length);
  const fullDur = length / sr;
  const from = clamp(fromSec ?? 0, 0, fullDur);
  const to = clamp(toSec ?? fullDur, Math.min(fullDur, from + 0.05), fullDur);
  const span = Math.max(0.05, to - from);
  const s0 = Math.floor(from * sr);
  const s1 = Math.max(s0 + 1, Math.min(length, Math.ceil(to * sr)));
  const sliceLen = s1 - s0;
  const left = audio.getChannelData(0);
  const right = audio.numberOfChannels > 1 ? audio.getChannelData(1) : null;

  const fMin = clamp(opts.fmin ?? FMIN, 20, sr * 0.4);
  const fMax = clamp(opts.fmax ?? FMAX, fMin * 1.5, sr * 0.45);
  const fftSize = chooseFftSize(span, opts);
  const half = fftSize >> 1;
  const binHz = sr / fftSize;

  // 1 · RMS level ribbon for the visible window.
  const levels = new Float32Array(PW);
  let maxLevel = -Infinity;
  for (let x = 0; x < PW; x++) {
    const a = s0 + Math.floor(x * sliceLen / PW);
    const b = s0 + Math.max(Math.floor(x * sliceLen / PW) + 1, Math.floor((x + 1) * sliceLen / PW));
    let sum = 0, cnt = 0;
    for (let i = a; i < b && i < length; i++) {
      const v = sampleMono(left, right, i);
      sum += v * v; cnt++;
    }
    const rms = Math.sqrt(sum / Math.max(1, cnt));
    levels[x] = 20 * Math.log10(rms + 1e-7);
    if (levels[x] > maxLevel) maxLevel = levels[x];
  }
  if (!isFinite(maxLevel)) maxLevel = -60;

  // 2 · Log-pitch Hann-windowed STFT for the visible window.
  const fft = makeFft(fftSize);
  const re = new Float32Array(fftSize), im = new Float32Array(fftSize), mag = new Float32Array(half + 1);
  const win = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (fftSize - 1));
  const lo = new Uint16Array(PH), hi = new Uint16Array(PH);
  for (let j = 0; j < PH; j++) {
    const t0 = (PH - 1 - j) / PH, t1 = (PH - j) / PH;
    const fl = fMin * Math.pow(fMax / fMin, t0), fh = fMin * Math.pow(fMax / fMin, t1);
    let a = Math.round(fl / binHz), b = Math.round(fh / binHz);
    a = clamp(a, 1, half - 1); b = clamp(b, a, half);
    lo[j] = a; hi[j] = b;
  }
  const spec = new Float32Array(PW * PH);
  let maxDb = -Infinity;
  return {
    sr, length, fullDur, from, to, span, s0, s1, sliceLen, left, right,
    fMin, fMax, fftSize, half, lo, hi, levels, maxLevel, spec, maxDb,
    computeColumn(x) {
      const center = s0 + Math.floor((x + 0.5) * sliceLen / PW);
      const start = center - half;
      re.fill(0); im.fill(0);
      const i0 = Math.max(0, -start), i1 = Math.min(fftSize, length - start);
      for (let i = i0; i < i1; i++) re[i] = sampleMono(left, right, start + i) * win[i];
      fft(re, im);
      for (let k = 0; k <= half; k++) mag[k] = Math.hypot(re[k], im[k]);
      for (let j = 0; j < PH; j++) {
        let v = 0;
        for (let k = lo[j]; k <= hi[j]; k++) if (mag[k] > v) v = mag[k];
        const db = 20 * Math.log10(v + 1e-8);
        spec[j * PW + x] = db;
        if (db > this.maxDb) this.maxDb = db;
      }
    },
  };
}

function drawGuides(b, fMin, fMax, from, to, opts = {}) {
  const span = to - from;
  const usePitches = opts.pitches ?? span <= 45;
  b.font = FONT; b.textBaseline = 'middle'; b.textAlign = 'right';
  const yFor = (f) => Y1 - Math.log(f / fMin) / Math.log(fMax / fMin) * PH;

  if (usePitches) {
    // Musical pitch grid: C every octave brightest, plus G (and E/A when tight) faintly.
    const octaves = Math.log2(fMax / fMin);
    const degrees = octaves <= 3.5 ? [0, 2, 4, 5, 7, 9, 11] : octaves <= 5.5 ? [0, 4, 7] : [0, 7];
    for (let m = 12; m <= 108; m++) {
      const f = mtof(m);
      if (f < fMin || f > fMax) continue;
      const pc = m % 12;
      if (!degrees.includes(pc)) continue;
      const y = yFor(f);
      const isC = pc === 0;
      const isG = pc === 7;
      b.strokeStyle = isC ? 'rgba(255,228,188,0.16)' : isG ? 'rgba(236,233,244,0.08)' : 'rgba(236,233,244,0.045)';
      b.lineWidth = 1;
      b.beginPath(); b.moveTo(X0 + 0.5, Math.round(y) + 0.5); b.lineTo(X1 - 0.5, Math.round(y) + 0.5); b.stroke();
      if (isC || (octaves <= 5.5 && isG) || (octaves <= 2.8 && degrees.includes(pc))) {
        const oct = Math.floor(m / 12) - 1;
        b.fillStyle = isC ? 'rgba(255,232,198,0.72)' : 'rgba(236,233,244,0.46)';
        b.fillText(NOTE_NAMES[pc] + oct, X0 - 9, y);
      }
    }
  } else {
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      if (f < fMin || f > fMax) continue;
      const y = yFor(f);
      b.strokeStyle = 'rgba(236,233,244,0.07)'; b.lineWidth = 1;
      b.beginPath(); b.moveTo(X0 + 0.5, Math.round(y) + 0.5); b.lineTo(X1 - 0.5, Math.round(y) + 0.5); b.stroke();
      b.fillStyle = 'rgba(236,233,244,0.52)';
      b.fillText(fmtHz(f), X0 - 9, y);
    }
  }
}

function drawAxes(b, from, to, labelRight) {
  const span = Math.max(0.01, to - from);
  const step = tickStep(span);
  const precise = step < 2;
  b.strokeStyle = 'rgba(236,233,244,0.09)'; b.lineWidth = 1;
  b.beginPath(); b.moveTo(X0 + 0.5, WY1 + 0.5); b.lineTo(X1 - 0.5, WY1 + 0.5); b.stroke();
  b.strokeStyle = 'rgba(236,233,244,0.15)';
  b.strokeRect(X0 + 0.5, Y0 + 0.5, PW - 1, PH - 1);

  b.font = FONT; b.textBaseline = 'alphabetic';
  const first = Math.ceil(from / step) * step;
  const ticks = [from];
  for (let t = first; t < to - step * 0.15; t += step) if (t > from + step * 0.15) ticks.push(t);
  ticks.push(to);
  for (let i = 0; i < ticks.length; i++) {
    const t = ticks[i];
    const x = X0 + ((t - from) / span) * PW;
    if (i > 0 && i < ticks.length - 1) {
      b.strokeStyle = 'rgba(236,233,244,0.06)'; b.beginPath();
      b.moveTo(Math.round(x) + 0.5, Y0); b.lineTo(Math.round(x) + 0.5, WY1); b.stroke();
    }
    if (i === 0) b.textAlign = 'left';
    else if (i === ticks.length - 1) b.textAlign = 'right';
    else b.textAlign = 'center';
    b.fillStyle = 'rgba(236,233,244,0.52)';
    b.fillText(fmtTime(t, precise), x, H - 28);
  }
  if (labelRight) {
    b.textAlign = 'right'; b.font = SMALL; b.fillStyle = 'rgba(236,233,244,0.40)';
    b.fillText(labelRight, X1, H - 10);
  }
}

function drawLevelRibbon(b, levels, maxLevel) {
  const floorLevel = maxLevel - 38, lspan = Math.max(1e-6, maxLevel - floorLevel);
  const ys = new Float32Array(PW);
  for (let x = 0; x < PW; x++) {
    const u = clamp((levels[x] - floorLevel) / lspan, 0, 1);
    ys[x] = WY1 - u * (WY1 - WY0);
  }
  const grad = b.createLinearGradient(0, WY0, 0, WY1);
  grad.addColorStop(0, 'rgba(255,216,164,0.88)');
  grad.addColorStop(0.55, 'rgba(222,119,95,0.66)');
  grad.addColorStop(1, 'rgba(96,43,92,0.32)');
  b.beginPath();
  b.moveTo(X0, WY1);
  for (let x = 0; x < PW; x++) b.lineTo(X0 + x + 0.5, ys[x]);
  b.lineTo(X1, WY1); b.closePath(); b.fillStyle = grad; b.fill();
  b.beginPath();
  for (let x = 0; x < PW; x++) { const px0 = X0 + x + 0.5, py = ys[x]; if (x) b.lineTo(px0, py); else b.moveTo(px0, py); }
  b.strokeStyle = 'rgba(255,230,194,0.82)'; b.lineWidth = 1.25; b.stroke();
  b.fillStyle = 'rgba(236,233,244,0.42)'; b.font = SMALL; b.textAlign = 'right'; b.textBaseline = 'middle';
  b.fillText('level', X0 - 9, (WY0 + WY1) / 2);
}

/* Build the photograph. Resolves to { base, duration, from, to, plot, levels }. */
async function photograph(audio, opts = {}) {
  const sr = audio.sampleRate || 44100;
  const fullDur = Math.min(Math.max(1, audio.length) / sr, opts.duration ?? Math.max(1, audio.length) / sr);
  const progress = typeof opts.onProgress === 'function' ? opts.onProgress : null;
  const emit = (f) => { if (progress) progress(f); };

  const A = analyzeSpec(audio, opts.from ?? 0, opts.to ?? fullDur, opts);
  for (let x = 0; x < PW; x++) {
    A.computeColumn(x);
    if ((x & 47) === 47) { emit(0.02 + 0.86 * (x + 1) / PW); await nextTick(); }
  }
  if (!isFinite(A.maxDb)) A.maxDb = 0;

  const img = new ImageData(PW, PH);
  const px = img.data;
  const top = A.maxDb, floor = top - RANGE, span = Math.max(1e-6, top - floor);
  for (let j = 0; j < PH; j++) {
    for (let x = 0; x < PW; x++) {
      const u = clamp((A.spec[j * PW + x] - floor) / span, 0, 1);
      const c = ((u * 1023) | 0) * 3, p = (j * PW + x) * 4;
      px[p] = LUT[c]; px[p + 1] = LUT[c + 1]; px[p + 2] = LUT[c + 2]; px[p + 3] = 255;
    }
  }
  await nextTick();

  const base = document.createElement('canvas');
  base.width = W; base.height = H;
  const b = base.getContext('2d');
  b.fillStyle = '#05060d'; b.fillRect(0, 0, W, H);
  const tile = document.createElement('canvas');
  tile.width = PW; tile.height = PH;
  tile.getContext('2d').putImageData(img, 0, 0);
  b.drawImage(tile, X0, Y0);

  drawGuides(b, A.fMin, A.fMax, A.from, A.to, opts);
  emit(0.92);
  drawLevelRibbon(b, A.levels, A.maxLevel);
  const zoomed = A.from > 0.05 || A.to < fullDur - 0.05;
  drawAxes(b, A.from, A.to, zoomed ? `zoom · ${fmtTime(A.span, true)} window · FFT ${A.fftSize}` : '');
  emit(1);
  const plot = { x0: X0, x1: X1, y0: Y0, y1: Y1, waveY0: WY0, waveY1: WY1 };
  return { base, duration: fullDur, from: A.from, to: A.to, plot, levels: A.levels };
}

root.MelodyPhoto = { photograph, formatTime: fmtTime };
})(typeof globalThis !== 'undefined' ? globalThis : this);
