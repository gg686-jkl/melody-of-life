// The composer's ear. Input is an AudioBuffer (or the same interface over
// PCM), never a score. A frame owns [i/4, (i+1)/4) and nothing beyond it.
(function (root) {
'use strict';
const HZ = 4, BEFORE = 5 * HZ, AFTER = 3 * HZ, MEMORY = 180 * HZ;
const N = 4096, MIN_MATCH = 0.85;
const hann = Float64Array.from({length: N}, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1)));
const cos = hann.map((_, i) => Math.cos(2 * Math.PI * i / N));
const sin = hann.map((_, i) => Math.sin(2 * Math.PI * i / N));

// In-place radix-2 FFT. Power is added across channels, so a sound
// panned hard left or out of phase on the right is still represented.
function spectrum(re, power) {
  const im = new Float64Array(N);
  for (let i = 1, j = 0; i < N; i++) {
    let bit = N >> 1;
    while (j & bit) { j ^= bit; bit >>= 1; }
    j ^= bit;
    if (j > i) { const v = re[i]; re[i] = re[j]; re[j] = v; }
  }
  for (let half = 1; half < N; half *= 2) {
    const step = N / (2 * half);
    for (let i = 0; i < N; i += half * 2) {
      for (let j = i, k = 0; j < i + half; j++, k += step) {
        const b = j + half;
        const r = cos[k] * re[b] + sin[k] * im[b];
        const q = cos[k] * im[b] - sin[k] * re[b];
        re[b] = re[j] - r; im[b] = im[j] - q;
        re[j] += r; im[j] += q;
      }
    }
  }
  for (let i = 1; i < power.length; i++) power[i] += re[i] ** 2 + im[i] ** 2;
}

function frame(channels, sr, index) {
  const start = Math.floor(index * sr / HZ), end = Math.floor((index + 1) * sr / HZ);
  const n = end - start, bins = new Float64Array(N / 2);
  let energy = 0;
  for (const channel of channels) {
    const x = new Float64Array(N);
    // Average small groups to fit one quarter second into the FFT.
    const span = Math.min(n, N);
    for (let j = 0, pos = start; j < span; j++) {
      const stop = start + Math.floor((j + 1) * n / span);
      let sum = 0, count = 0;
      while (pos < stop) {
        const v = channel[pos++];
        sum += v; count++; energy += v * v;
      }
      x[j] = sum / count * hann[Math.floor(j * N / span)];
    }
    spectrum(x, bins);
  }
  const db = 10 * Math.log10(1e-12 + energy / (n * channels.length));
  const bands = new Float32Array(84); // C1–B7
  const hzStep = Math.min(n, N) * HZ / N;
  let total = 0;
  for (let i = 1; i < bins.length; i++) {
    const hz = i * hzStep;
    if (hz < 30) continue;
    total += bins[i];
    if (i === bins.length - 1 || bins[i] <= bins[i-1] || bins[i] < bins[i+1]) continue;
    const delta = 0.5 * (bins[i-1] - bins[i+1]) / (bins[i-1] - 2*bins[i] + bins[i+1]);
    const pitch = 45 + 12 * Math.log2((i + delta) * hzStep / 440);
    const k = Math.round(pitch);
    if (k >= 0 && k < bands.length) bands[k] += bins[i];
  }
  let norm = 0, top = 0;
  for (let k = 0; k < bands.length; k++) {
    if (bands[k] > bands[top]) top = k;
    norm += Math.sqrt(bands[k]);
  }
  const peak = db < -65 || !total || bands[top] < total * 0.025 ? null : top + 24;
  for (let k = 0; k < bands.length; k++) bands[k] = norm ? Math.sqrt(Math.sqrt(bands[k]) / norm) : 0;
  return { db, bands, peak };
}

// Compare two equally long histories. A pair of silences cannot be evidence
// for a tune. A quieter return can match even if the level is quite different.
function similarity(frames, a, b, length, floor = 0) {
  let sum = 0;
  for (let i = length - 1; i >= 0; i--) {
    const x = frames[a+i], y = frames[b+i];
    if (x.db > -65 && y.db > -65) {
      let dot = 0;
      for (let k = 0; k < x.bands.length; k++) dot += x.bands[k] * y.bands[k];
      sum += dot * (1 - Math.min(0.2, Math.abs(x.db - y.db) / 100));
    }
    if (sum + i < floor * length) return 0;
  }
  return Math.min(1, sum / length);
}

// Both windows, including what came next last time, must be entirely
// in the past. Never use the continuation to choose the precedent.
function recall(frames, at) {
  let best = null;
  for (let old = at - BEFORE - AFTER; old >= Math.max(BEFORE, at - MEMORY); old--) {
    const match = similarity(frames, old - BEFORE, at - BEFORE, BEFORE, best?.match);
    if (match > (best?.match || 0)) best = { at, old, match };
  }
  return best;
}

function scan(audio, { until = Infinity, pauseAfter = Infinity } = {}) {
  const frames = [], encounters = [];
  const channels = Array.from({length: audio.numberOfChannels}, (_, c) => audio.getChannelData(c));
  const limit = Math.floor(Math.min(until, audio.length / audio.sampleRate) * HZ);
  for (let i = 0; i < limit; i++) {
    frames.push(frame(channels, audio.sampleRate, i));
    const at = frames.length;
    if (at % 2) continue;
    const m = recall(frames, at);
    if (!m || m.match < MIN_MATCH) continue;
    encounters.push(m);
    if (at / HZ >= pauseAfter) return { frames, encounters, pause: m };
  }
  return { frames, encounters };
}

function compare(frames, m) {
  if (m.at + AFTER > frames.length) return null;
  // Silence can fulfill a pause, even though it cannot establish a match.
  let bothQuiet = 0;
  for (let i = 0; i < AFTER; i++) {
    if (frames[m.old+i].db <= -65 && frames[m.at+i].db <= -65) bothQuiet++;
  }
  return similarity(frames, m.old, m.at, AFTER) + bothQuiet / AFTER;
}

const time = i => {
  const t = i / HZ;
  return Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0');
};
function note(m) {
  if (m == null) return '·';
  return ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'][m % 12] + (Math.floor(m / 12) - 1);
}
function trace(frames, start, end, origin = 0) {
  const lines = [];
  for (let i = start; i < end; i += HZ) {
    const row = frames.slice(i, Math.min(end, i + HZ));
    const db = Math.round(10 * Math.log10(row.reduce((sum, x) => sum + 10 ** (x.db / 10), 0) / row.length));
    lines.push(time(i + origin) + '  ' + String(db).padStart(4) + ' dB  ' + row.map(x => note(x.peak).padEnd(4)).join(' ').trimEnd());
  }
  return lines.join('\n');
}

// Choose places to revisit only after the pass. This editorial step is
// deliberately separate from choosing the next note's precedent.
function revisit({frames, encounters}) {
  const candidates = encounters.filter(m => m.at + AFTER <= frames.length)
    .map(m => ({ ...m, next: compare(frames, m) }));
  const picks = [];
  const choose = score => {
    const available = candidates.filter(m => picks.every(p => Math.abs(p.at - m.at) >= BEFORE + AFTER));
    available.sort((a, b) => score(b) - score(a));
    if (available.length) picks.push(available[0]);
  };
  choose(m => m.match - m.next);
  choose(m => m.match + m.next);
  choose(m => m.match);
  return picks.sort((a, b) => a.at - b.at);
}

const legend = 'Each row gives one second of sound. The number is RMS level in dBFS. Each pitch is the strongest spectral peak in a quarter second. It may be bass or an overtone. A dot means no clear peak.';
function passage(frames, start, end) {
  return ['```', trace(frames, start, end), '```'].join('\n');
}
function describe(frames, m, reveal) {
  const lines = [
    '## Pause at ' + time(m.at),
    'The last five seconds resemble ' + time(m.old - BEFORE) + ' to ' + time(m.old) + '.',
    'Coming into the pause', passage(frames, m.at - BEFORE, m.at),
    'What followed the earlier passage', passage(frames, m.old, m.old + AFTER),
  ];
  if (reveal && m.at < frames.length) {
    lines.push('What followed this time', passage(frames, m.at, Math.min(frames.length, m.at + AFTER)));
  }
  return lines.join('\n\n');
}

function report(result) {
  const { frames, pause } = result;
  const lines = ['# A listening pass', 'Only the rendered audio was used. ' + legend];
  if (pause) {
    lines.push(describe(frames, pause, false), 'Before continuing, say what you expect to hear. You can disagree with the earlier passage.');
  } else {
    const picks = revisit(result);
    if (!picks.length) lines.push('No close five-second return found. Choose a place yourself from the trace.');
    else {
      lines.push('These passages came back in the recording. Compare the two continuations. Which would you keep, and what would you change next?');
      for (const m of picks) lines.push(describe(frames, m, true));
    }
    lines.push('## Through the whole recording', passage(frames, 0, frames.length));
  }
  return lines.join('\n\n') + '\n';
}

const api = { frame, MEMORY, note, MIN_MATCH, report, describe, revisit, scan, recall, compare, time, trace, HZ, BEFORE, AFTER };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.MelodyEar = api;
})(globalThis);
