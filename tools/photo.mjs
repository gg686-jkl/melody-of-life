// Pure-Node frequency photo & close-up loupe (reads FLAC/MP3/WAV).
// Reads only PCM audio — never the score, title, story or voice names.
//
// usage:
//   node tools/photo.mjs recording.flac photo.png
//   node tools/photo.mjs recording.flac closeup.png --from 0:52 --to 1:05
//   node tools/photo.mjs recording.flac closeup.png --from 0:52 --to 1:05 --fmin 60 --fmax 2200
//   node tools/photo.mjs before.flac diff.png --compare after.flac [--from 0:40 --to 1:10]
import fs from 'node:fs';
import zlib from 'node:zlib';
import { readAudio } from './read-audio.mjs';

const USAGE = `usage: node tools/photo.mjs <audio.flac|mp3|wav> <out.png> [options]
  --from <time>      start time in seconds or m:ss (default 0)
  --to <time>        end time in seconds or m:ss (default end)
  --fmin <hz>        lowest frequency (default 35)
  --fmax <hz>        highest frequency (default 14000)
  --compare <audio>  write a diverging A/B photo (teal = A louder, amber = B louder)`;

const W = 1200, H = 552;
const X0 = 58, X1 = 1184, Y0 = 14, Y1 = 418;
const WY0 = 428, WY1 = 492;
const PW = X1 - X0, PH = Y1 - Y0;
const RANGE = 60, DIFF_RANGE = 24;
const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const PALETTE = [
  [0.00, [4, 6, 15]], [0.14, [8, 13, 32]], [0.28, [22, 24, 68]],
  [0.42, [62, 38, 100]], [0.55, [128, 43, 92]], [0.68, [197, 72, 72]],
  [0.80, [245, 127, 74]], [0.90, [255, 187, 112]], [1.00, [255, 240, 198]],
];
const DIFF_PALETTE = [
  [0.00, [186, 250, 245]], [0.18, [88, 206, 206]], [0.36, [24, 92, 118]],
  [0.50, [9, 12, 26]], [0.64, [118, 44, 62]], [0.82, [238, 132, 74]], [1.00, [255, 238, 192]],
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
const DIFF_LUT = buildLut(DIFF_PALETTE);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Compact 5x7 pixel font for axes and pitch labels (zero native deps).
const FONT5 = {
  '0': ['01110','10001','10011','10101','11001','10001','01110'],
  '1': ['00100','01100','00100','00100','00100','00100','01110'],
  '2': ['01110','10001','00001','00110','01000','10000','11111'],
  '3': ['11110','00001','00001','01110','00001','00001','11110'],
  '4': ['00010','00110','01010','10010','11111','00010','00010'],
  '5': ['11111','10000','11110','00001','00001','10001','01110'],
  '6': ['00110','01000','10000','11110','10001','10001','01110'],
  '7': ['11111','00001','00010','00100','01000','01000','01000'],
  '8': ['01110','10001','10001','01110','10001','10001','01110'],
  '9': ['01110','10001','10001','01111','00001','00010','01100'],
  ':': ['00000','00100','00100','00000','00100','00100','00000'],
  '.': ['00000','00000','00000','00000','00000','01100','01100'],
  '-': ['00000','00000','00000','11111','00000','00000','00000'],
  ' ': ['00000','00000','00000','00000','00000','00000','00000'],
  'A': ['01110','10001','10001','11111','10001','10001','10001'],
  'B': ['11110','10001','10001','11110','10001','10001','11110'],
  'C': ['01110','10001','10000','10000','10000','10001','01110'],
  'D': ['11100','10010','10001','10001','10001','10010','11100'],
  'E': ['11111','10000','10000','11110','10000','10000','11111'],
  'F': ['11111','10000','10000','11110','10000','10000','10000'],
  'G': ['01110','10001','10000','10111','10001','10001','01110'],
  'b': ['10000','10000','11110','10001','10001','10001','11110'],
  'k': ['10000','10000','10010','10100','11000','10100','10010'],
  'l': ['01100','00100','00100','00100','00100','00100','01110'],
  'e': ['00000','00000','01110','10001','11111','10000','01110'],
  'v': ['00000','00000','10001','10001','10001','01010','00100'],
  'o': ['00000','00000','01110','10001','10001','10001','01110'],
  'm': ['00000','00000','11010','10101','10101','10001','10001'],
  'z': ['00000','00000','11111','00010','00100','01000','11111'],
  't': ['00100','00100','11110','00100','00100','00100','00011'],
  'a': ['00000','00000','01110','00001','01111','10001','01111'],
  'r': ['00000','00000','10110','11001','10000','10000','10000'],
  'd': ['00001','00001','01111','10001','10001','10001','01111'],
  'u': ['00000','00000','10001','10001','10001','10011','01101'],
  'i': ['00100','00000','01100','00100','00100','00100','01110'],
  'n': ['00000','00000','11110','10001','10001','10001','10001'],
  's': ['00000','00000','01111','10000','01110','00001','11110'],
  'T': ['11111','00100','00100','00100','00100','00100','00100'],
  'M': ['10001','11011','10101','10101','10001','10001','10001'],
  'L': ['10000','10000','10000','10000','10000','10000','11111'],
  '#': ['01010','11111','01010','01010','11111','01010','00000'],
  '/': ['00001','00010','00010','00100','01000','01000','10000'],
};

function makeFft(n) {
  const bits = Math.round(Math.log2(n));
  const rev = new Uint32Array(n);
  for (let i = 0; i < n; i++) { let x = i, y = 0; for (let b = 0; b < bits; b++) { y = (y << 1) | (x & 1); x >>= 1; } rev[i] = y; }
  const twr = new Float64Array(n / 2), twi = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) { const a = -2 * Math.PI * k / n; twr[k] = Math.cos(a); twi[k] = Math.sin(a); }
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) {
      const half = len >> 1, stride = n / len;
      for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) {
        const wr = twr[k * stride], wi = twi[k * stride];
        const a = i + k, b = a + half;
        const tr = re[b] * wr - im[b] * wi, ti = re[b] * wi + im[b] * wr;
        re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
      }
    }
  };
}

function analyze(wav, from, to, fMin, fMax) {
  const sr = wav.sampleRate;
  const f0 = clamp(from, 0, wav.duration), t1 = clamp(to, Math.min(wav.duration, f0 + 0.05), wav.duration);
  const span = Math.max(0.05, t1 - f0);
  const s0 = Math.floor(f0 * sr), s1 = Math.max(s0 + 1, Math.min(wav.length, Math.ceil(t1 * sr)));
  const sliceLen = s1 - s0;
  const fftSize = span <= 12 ? 4096 : 8192;
  const half = fftSize >> 1, binHz = sr / fftSize;
  const fft = makeFft(fftSize);
  const re = new Float32Array(fftSize), im = new Float32Array(fftSize), mag = new Float32Array(half + 1);
  const win = new Float32Array(fftSize);
  for (let i = 0; i < fftSize; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (fftSize - 1));
  const lo = new Uint16Array(PH), hi = new Uint16Array(PH);
  for (let j = 0; j < PH; j++) {
    const u0 = (PH - 1 - j) / PH, u1 = (PH - j) / PH;
    let a = Math.round((fMin * Math.pow(fMax / fMin, u0)) / binHz);
    let b = Math.round((fMin * Math.pow(fMax / fMin, u1)) / binHz);
    a = clamp(a, 1, half - 1); b = clamp(b, a, half);
    lo[j] = a; hi[j] = b;
  }
  const levels = new Float32Array(PW);
  const spec = new Float32Array(PW * PH);
  let maxLevel = -Infinity, maxDb = -Infinity;
  for (let x = 0; x < PW; x++) {
    const a = s0 + Math.floor(x * sliceLen / PW);
    const b = s0 + Math.max(Math.floor(x * sliceLen / PW) + 1, Math.floor((x + 1) * sliceLen / PW));
    let sum = 0, cnt = 0;
    for (let i = a; i < b && i < wav.length; i++) { sum += wav.mono[i] * wav.mono[i]; cnt++; }
    levels[x] = 20 * Math.log10(Math.sqrt(sum / Math.max(1, cnt)) + 1e-7);
    if (levels[x] > maxLevel) maxLevel = levels[x];
    const start = (s0 + Math.floor((x + 0.5) * sliceLen / PW)) - half;
    re.fill(0); im.fill(0);
    const i0 = Math.max(0, -start), i1 = Math.min(fftSize, wav.length - start);
    for (let i = i0; i < i1; i++) re[i] = wav.mono[start + i] * win[i];
    fft(re, im);
    for (let k = 0; k <= half; k++) mag[k] = Math.hypot(re[k], im[k]);
    for (let j = 0; j < PH; j++) {
      let v = 0;
      for (let k = lo[j]; k <= hi[j]; k++) if (mag[k] > v) v = mag[k];
      const db = 20 * Math.log10(v + 1e-8);
      spec[j * PW + x] = db;
      if (db > maxDb) maxDb = db;
    }
  }
  return { from: f0, to: t1, span, fftSize, levels, maxLevel, spec, maxDb };
}

function blendPx(rgb, x, y, r, g, b, a) {
  if (x < 0 || x >= W || y < 0 || y >= H) return;
  const p = (y * W + x) * 3;
  rgb[p] = Math.round(rgb[p] * (1 - a) + r * a);
  rgb[p + 1] = Math.round(rgb[p + 1] * (1 - a) + g * a);
  rgb[p + 2] = Math.round(rgb[p + 2] * (1 - a) + b * a);
}
function hLine(rgb, x0, x1, y, r, g, b, a) { y = Math.round(y); for (let x = x0; x <= x1; x++) blendPx(rgb, x, y, r, g, b, a); }
function vLine(rgb, x, y0, y1, r, g, b, a) { x = Math.round(x); for (let y = y0; y <= y1; y++) blendPx(rgb, x, y, r, g, b, a); }
function drawText(rgb, text, x, y, align, r, g, b, a) {
  const tw = text.length * 6 - 1;
  let sx = align === 'right' ? x - tw : align === 'center' ? x - Math.floor(tw / 2) : x;
  const sy = Math.round(y - 3);
  for (const ch of text) {
    const gl = FONT5[ch] || FONT5[' '];
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) if (gl[gy][gx] === '1') blendPx(rgb, Math.round(sx + gx), sy + gy, r, g, b, a);
    sx += 6;
  }
}

const fmtTime = (sec, precise) => {
  sec = Math.max(0, sec);
  if (precise) { const m = Math.floor(sec / 60), s = sec - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1); }
  sec = Math.round(sec); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
};
const fmtHz = (f) => f < 1000 ? String(f) : ((f / 1000) === Math.round(f / 1000) ? f / 1000 : (f / 1000).toFixed(1)) + 'k';
const tickStep = (span) => [0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => span / s <= 9) || 900;

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) { c ^= buf[i]; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); }
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type, data) {
  const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'ascii');
  const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}
function writePng(outPath, rgb) {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    const row = y * (1 + W * 3);
    raw[row] = 0;
    Buffer.from(rgb.buffer, y * W * 3, W * 3).copy(raw, row + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(outPath, png);
}

function drawGuidesAndAxes(rgb, from, to, fMin, fMax, labelRight) {
  const span = to - from, usePitches = span <= 45;
  const yFor = (f) => Y1 - Math.log(f / fMin) / Math.log(fMax / fMin) * PH;
  if (usePitches) {
    const octaves = Math.log2(fMax / fMin);
    const degrees = octaves <= 3.5 ? [0, 2, 4, 5, 7, 9, 11] : octaves <= 5.5 ? [0, 4, 7] : [0, 7];
    for (let m = 12; m <= 108; m++) {
      const f = mtof(m); if (f < fMin || f > fMax) continue;
      const pc = m % 12; if (!degrees.includes(pc)) continue;
      const y = yFor(f), isC = pc === 0, isG = pc === 7;
      hLine(rgb, X0, X1 - 1, y, isC ? 255 : 236, isC ? 228 : 233, isC ? 188 : 244, isC ? 0.20 : isG ? 0.09 : 0.05);
      if (isC || (octaves <= 5.5 && isG) || (octaves <= 2.8 && degrees.includes(pc))) {
        drawText(rgb, NOTE_NAMES[pc] + (Math.floor(m / 12) - 1), X0 - 8, y, 'right', 255, 236, 208, isC ? 0.80 : 0.50);
      }
    }
  } else {
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
      if (f < fMin || f > fMax) continue;
      const y = yFor(f);
      hLine(rgb, X0, X1 - 1, y, 236, 233, 244, 0.08);
      drawText(rgb, fmtHz(f), X0 - 8, y, 'right', 236, 233, 244, 0.55);
    }
  }
  hLine(rgb, X0, X1 - 1, WY1, 236, 233, 244, 0.12);
  hLine(rgb, X0, X1 - 1, Y0, 236, 233, 244, 0.18);
  hLine(rgb, X0, X1 - 1, Y1 - 1, 236, 233, 244, 0.18);
  vLine(rgb, X0, Y0, Y1 - 1, 236, 233, 244, 0.18);
  vLine(rgb, X1 - 1, Y0, Y1 - 1, 236, 233, 244, 0.18);
  const step = tickStep(span), precise = step < 2;
  const ticks = [from];
  for (let t = Math.ceil(from / step) * step; t < to - step * 0.15; t += step) if (t > from + step * 0.15) ticks.push(t);
  ticks.push(to);
  for (let i = 0; i < ticks.length; i++) {
    const t = ticks[i], x = X0 + ((t - from) / span) * PW;
    if (i > 0 && i < ticks.length - 1) vLine(rgb, x, Y0, WY1, 236, 233, 244, 0.07);
    drawText(rgb, fmtTime(t, precise), x, H - 30, i === 0 ? 'left' : i === ticks.length - 1 ? 'right' : 'center', 236, 233, 244, 0.58);
  }
  if (labelRight) drawText(rgb, labelRight, X1, H - 12, 'right', 236, 233, 244, 0.45);
}

function parseTime(v) {
  if (!/^(?:\d+:)?\d+(?:\.\d+)?$/.test(v)) throw Error(`Invalid time "${v}".\n${USAGE}`);
  return v.split(':').reduce((t, n) => t * 60 + Number(n), 0);
}

function main() {
  const argv = process.argv.slice(2), pos = [];
  let from = 0, to = null, fMin = 35, fMax = 14000, comparePath = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return console.log(USAGE);
    else if (a === '--from') from = parseTime(argv[++i]);
    else if (a === '--to') to = parseTime(argv[++i]);
    else if (a === '--fmin') fMin = Number(argv[++i]);
    else if (a === '--fmax') fMax = Number(argv[++i]);
    else if (a === '--compare') comparePath = argv[++i];
    else pos.push(a);
  }
  if (pos.length !== 2) throw Error(USAGE);
  const wavA = readAudio(pos[0]);
  const fM = clamp(fMax, fMin * 1.5, wavA.sampleRate * 0.45);
  const rgb = new Uint8Array(W * H * 3);
  for (let i = 0; i < W * H; i++) { rgb[i * 3] = 5; rgb[i * 3 + 1] = 6; rgb[i * 3 + 2] = 13; }

  if (comparePath) {
    const wavB = readAudio(comparePath);
    const tEnd = to ?? Math.min(wavA.duration, wavB.duration);
    const A = analyze(wavA, from, tEnd, fMin, fM);
    const B = analyze(wavB, from, tEnd, fMin, fM);
    const topDb = Math.max(A.maxDb, B.maxDb), gate = topDb - 52;
    for (let j = 0; j < PH; j++) for (let x = 0; x < PW; x++) {
      const a = A.spec[j * PW + x], b = B.spec[j * PW + x];
      const energy = clamp((Math.max(a, b) - gate) / 36, 0, 1);
      const u = clamp(0.5 + 0.5 * clamp((b - a) / DIFF_RANGE, -1, 1) * energy, 0, 1);
      const c = ((u * 1023) | 0) * 3, p = ((Y0 + j) * W + (X0 + x)) * 3;
      rgb[p] = DIFF_LUT[c]; rgb[p + 1] = DIFF_LUT[c + 1]; rgb[p + 2] = DIFF_LUT[c + 2];
    }
    const mid = Math.round((WY0 + WY1) / 2), amp = (WY1 - WY0) / 2;
    hLine(rgb, X0, X1 - 1, mid, 236, 233, 244, 0.16);
    for (let x = 0; x < PW; x++) {
      const v = clamp((B.levels[x] - A.levels[x]) / DIFF_RANGE, -1, 1);
      const h = Math.max(1, Math.round(Math.abs(v) * amp));
      const yStart = v >= 0 ? mid - h : mid;
      for (let y = yStart; y < yStart + h; y++) blendPx(rgb, X0 + x, y, v >= 0 ? 245 : 88, v >= 0 ? 158 : 206, v >= 0 ? 92 : 206, 0.78);
    }
    drawText(rgb, 'B-A', X0 - 8, mid, 'right', 236, 233, 244, 0.5);
    drawGuidesAndAxes(rgb, A.from, A.to, fMin, fM, 'B louder amber / A louder teal');
    writePng(pos[1], rgb);
    console.log(`wrote diff photo ${pos[1]} (${fmtTime(A.from, true)} - ${fmtTime(A.to, true)}, FFT ${A.fftSize})`);
  } else {
    const A = analyze(wavA, from, to ?? wavA.duration, fMin, fM);
    const floor = A.maxDb - RANGE, span = Math.max(1e-6, RANGE);
    for (let j = 0; j < PH; j++) for (let x = 0; x < PW; x++) {
      const u = clamp((A.spec[j * PW + x] - floor) / span, 0, 1);
      const c = ((u * 1023) | 0) * 3, p = ((Y0 + j) * W + (X0 + x)) * 3;
      rgb[p] = LUT[c]; rgb[p + 1] = LUT[c + 1]; rgb[p + 2] = LUT[c + 2];
    }
    const floorL = A.maxLevel - 38;
    for (let x = 0; x < PW; x++) {
      const u = clamp((A.levels[x] - floorL) / 38, 0, 1);
      const topY = Math.round(WY1 - u * (WY1 - WY0));
      for (let y = topY; y < WY1; y++) {
        const g = 1 - (y - WY0) / (WY1 - WY0);
        blendPx(rgb, X0 + x, y, Math.round(96 + 159 * g), Math.round(43 + 173 * g), Math.round(92 + 72 * g), 0.35 + 0.55 * g);
      }
      blendPx(rgb, X0 + x, topY, 255, 230, 194, 0.85);
    }
    drawText(rgb, 'level', X0 - 8, (WY0 + WY1) / 2, 'right', 236, 233, 244, 0.45);
    const zoomed = A.from > 0.05 || A.to < wavA.duration - 0.05;
    drawGuidesAndAxes(rgb, A.from, A.to, fMin, fM, zoomed ? `zoom ${fmtTime(A.span, true)}s FFT ${A.fftSize}` : '');
    writePng(pos[1], rgb);
    console.log(`wrote photo ${pos[1]} (${fmtTime(A.from, true)} - ${fmtTime(A.to, true)}, ${Math.round(fMin)}-${Math.round(fM)} Hz, FFT ${A.fftSize})`);
  }
}

try { main(); } catch (e) { console.error(e.message || e); process.exitCode = 1; }
