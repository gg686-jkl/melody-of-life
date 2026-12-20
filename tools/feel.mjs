// A composer's feeling pass over rendered audio (pure PCM, never reads the score).
// Looks for what you notice on a first listen: breaths and silences, sudden
// harmonic/color turns, low-end weight vs brightness, sustained notes that
// breathe vs freeze, and (with --lead/--backing) places where the melody hides.
//
// usage:
//   node tools/feel.mjs recording.flac
//   node tools/feel.mjs recording.flac --from 0:40 --to 1:35
//   node tools/feel.mjs full.flac --lead lead.flac --backing backing.flac
import { readAudio } from './read-audio.mjs';

const USAGE = `usage: node tools/feel.mjs <audio.flac|mp3|wav> [options]
  --from <time>        start time in seconds or m:ss
  --to <time>          end time in seconds or m:ss
  --lead <audio>       optional soloed melody mix for clarity checking
  --backing <audio>    optional backing mix for clarity checking`;

const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const HOP_SEC = 0.2;
const FFT = 4096;

function parseTime(v) {
  if (!/^(?:\d+:)?\d+(?:\.\d+)?$/.test(v)) throw Error(`Invalid time "${v}".\n${USAGE}`);
  return v.split(':').reduce((t, n) => t * 60 + Number(n), 0);
}
function clock(sec) {
  const tenths = Math.max(0, Math.round(sec * 10));
  const m = Math.floor(tenths / 600), s = (tenths % 600) / 10;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(1)}`;
}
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

function analyze(wav, fromSec = 0, toSec = wav.duration) {
  const sr = wav.sampleRate;
  const from = Math.max(0, Math.min(wav.duration, fromSec));
  const to = Math.max(from + HOP_SEC, Math.min(wav.duration, toSec));
  const fft = makeFft(FFT), half = FFT >> 1, binHz = sr / FFT;
  const re = new Float32Array(FFT), im = new Float32Array(FFT);
  const win = new Float32Array(FFT);
  for (let i = 0; i < FFT; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / (FFT - 1));
  const hop = Math.round(HOP_SEC * sr);
  const frames = [];

  for (let t = from; t < to - 0.05; t += HOP_SEC) {
    const center = Math.round(t * sr), start = center - half;
    let sumSq = 0, cnt = 0;
    const h0 = Math.max(0, center - (hop >> 1)), h1 = Math.min(wav.length, center + (hop >> 1));
    for (let i = h0; i < h1; i++) { sumSq += wav.mono[i] * wav.mono[i]; cnt++; }
    const rms = Math.sqrt(sumSq / Math.max(1, cnt));
    const db = 20 * Math.log10(rms + 1e-7);

    re.fill(0); im.fill(0);
    const i0 = Math.max(0, -start), i1 = Math.min(FFT, wav.length - start);
    for (let i = i0; i < i1; i++) re[i] = wav.mono[start + i] * win[i];
    fft(re, im);

    const chroma = new Float64Array(12);
    const mag = new Float32Array(half + 1);
    let totE = 0, lowE = 0, lowMidE = 0, midE = 0, hiE = 0, centNum = 0, peakMag = 0, peakBin = 0;
    for (let k = 2; k <= half; k++) {
      const f = k * binHz;
      if (f < 40 || f > 12000) continue;
      const m = Math.hypot(re[k], im[k]);
      mag[k] = m;
      const e = m * m;
      totE += e;
      centNum += f * e;
      if (f < 140) lowE += e;
      else if (f < 2000) midE += e;
      else hiE += e;
      if (f >= 180 && f <= 550) lowMidE += e;
      if (f >= 55 && f <= 2600) {
        const midi = 69 + 12 * Math.log2(f / 440);
        const pc = ((Math.round(midi) % 12) + 12) % 12;
        chroma[pc] += m;
        if (m > peakMag) { peakMag = m; peakBin = k; }
      }
    }
    // Track strong local spectral peaks between 330–2400 Hz to spot sustained semitone rubs.
    const rubPairs = [];
    if (peakMag > 0) {
      const kMin = Math.max(3, Math.ceil(330 / binHz));
      const kMax = Math.min(half - 1, Math.floor(2400 / binHz));
      const floor = peakMag * 0.30;
      const peaks = [];
      for (let k = kMin; k <= kMax; k++) {
        const m = mag[k];
        if (m >= floor && m > mag[k - 1] && m > mag[k + 1]) {
          const denom = mag[k - 1] - 2 * m + mag[k + 1];
          const delta = Math.abs(denom) > 1e-12 ? Math.max(-0.5, Math.min(0.5, 0.5 * (mag[k - 1] - mag[k + 1]) / denom)) : 0;
          const midi = 69 + 12 * Math.log2(((k + delta) * binHz) / 440);
          peaks.push({ midi, m });
        }
      }
      for (let i = 0; i < peaks.length; i++) {
        for (let j = i + 1; j < peaks.length; j++) {
          const diff = peaks[j].midi - peaks[i].midi;
          if (diff > 1.35) break;
          if (diff >= 0.75) {
            const a = Math.round(peaks[i].midi), b = Math.round(peaks[j].midi);
            if (b - a === 1) {
              const na = NOTE_NAMES[((a % 12) + 12) % 12] + (Math.floor(a / 12) - 1);
              const nb = NOTE_NAMES[((b % 12) + 12) % 12] + (Math.floor(b / 12) - 1);
              rubPairs.push({ key: `${na}/${nb}`, ratio: Math.min(peaks[i].m, peaks[j].m) / peakMag });
            }
          }
        }
      }
    }
    const norm = Math.sqrt(chroma.reduce((s, x) => s + x * x, 0)) || 1;
    for (let i = 0; i < 12; i++) chroma[i] /= norm;
    const peakMidi = peakBin ? Math.round(69 + 12 * Math.log2((peakBin * binHz) / 440)) : null;
    frames.push({
      t, db,
      lowShare: totE > 0 ? lowE / totE : 0,
      lowMidShare: totE > 0 ? lowMidE / totE : 0,
      hiShare: totE > 0 ? hiE / totE : 0,
      centroid: totE > 0 ? centNum / totE : 0,
      chroma,
      rubPairs,
      peakHz: peakBin * binHz,
      peakName: peakMidi != null ? NOTE_NAMES[((peakMidi % 12) + 12) % 12] + (Math.floor(peakMidi / 12) - 1) : '·',
    });
  }
  return frames;
}

const topPitchClasses = (c, n = 3) =>
  Array.from(c).map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, n).filter((x) => x[0] > 0.2).map((x) => NOTE_NAMES[x[1]]).join(' ');

function avgChroma(frames, a, b) {
  const out = new Float64Array(12);
  let n = 0;
  for (let i = Math.max(0, a); i < Math.min(frames.length, b); i++) {
    if (frames[i].db < -50) continue;
    for (let k = 0; k < 12; k++) out[k] += frames[i].chroma[k];
    n++;
  }
  const norm = Math.sqrt(out.reduce((s, x) => s + x * x, 0)) || 1;
  if (n > 0) for (let k = 0; k < 12; k++) out[k] /= norm;
  return { c: out, n };
}
const cosine = (a, b) => a.reduce((s, x, i) => s + x * b[i], 0);

function describeSilence(dur) {
  if (dur < 0.9) return 'quick breath';
  if (dur < 2.2) return 'held breath';
  return 'long pause (check if it feels like the end)';
}

function main() {
  const argv = process.argv.slice(2), pos = [];
  let from = 0, to = null, leadPath = null, backPath = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return console.log(USAGE);
    else if (a === '--from') from = parseTime(argv[++i]);
    else if (a === '--to') to = parseTime(argv[++i]);
    else if (a === '--lead') leadPath = argv[++i];
    else if (a === '--backing') backPath = argv[++i];
    else pos.push(a);
  }
  if (pos.length !== 1) throw Error(USAGE);
  const wav = readAudio(pos[0]);
  const end = to ?? wav.duration;
  const F = analyze(wav, from, end);
  if (F.length < 4) throw Error('Window too short to feel.');

  const dbs = F.map((f) => f.db).sort((a, b) => a - b);
  const active = F.filter((f) => f.db > dbs[Math.floor(dbs.length * 0.1)] - 6 && f.db > -58);
  const peakF = F.reduce((a, b) => (b.db > a.db ? b : a));
  const quietF = active.length ? active.reduce((a, b) => (b.db < a.db ? b : a)) : F[0];
  const medianDb = dbs[Math.floor(dbs.length * 0.5)];
  const lowThresh = Math.max(-54, peakF.db - 26);

  console.log(`# Feeling pass · ${clock(from)} → ${clock(end)} (${(end - from).toFixed(1)}s)`);
  console.log(`(Audio only — never reads the score or names.)\n`);

  // 1 · Dynamic shape
  const avgLow = active.reduce((s, f) => s + f.lowShare, 0) / Math.max(1, active.length);
  const avgCent = active.reduce((s, f) => s + f.centroid, 0) / Math.max(1, active.length);
  console.log(`## Shape & weight`);
  console.log(`- Fullest moment: **${clock(peakF.t)}** (${peakF.db.toFixed(1)} dB, leaning on ${peakF.peakName})`);
  console.log(`- Quietest active moment: **${clock(quietF.t)}** (${quietF.db.toFixed(1)} dB) · dynamic span ${(peakF.db - quietF.db).toFixed(1)} dB · median ${medianDb.toFixed(1)} dB`);
  console.log(`- Warmth & brightness: centroid **${Math.round(avgCent)} Hz**, low end (<140 Hz) **${Math.round(avgLow * 100)}%** of energy`);

  // Flag stretches where bass swallows the texture (> 55% below 140 Hz)
  const heavy = [];
  for (let i = 0; i < F.length; i++) {
    if (F[i].db > lowThresh && F[i].lowShare > 0.55) {
      if (!heavy.length || F[i].t - heavy[heavy.length - 1].end > 1.2) heavy.push({ start: F[i].t, end: F[i].t + HOP_SEC, max: F[i].lowShare });
      else { heavy[heavy.length - 1].end = F[i].t + HOP_SEC; heavy[heavy.length - 1].max = Math.max(heavy[heavy.length - 1].max, F[i].lowShare); }
    }
  }
  const realHeavy = heavy.filter((h) => h.end - h.start >= 1.2);
  if (realHeavy.length) {
    console.log(`- Bass-heavy windows (>55% below 140 Hz): ` + realHeavy.map((h) => `${clock(h.start)}–${clock(h.end)} (${Math.round(h.max * 100)}%)`).join(', '));
  }

  // 2 · Silences and breaths (skipping leading/trailing fade-out tail)
  const pauses = [];
  let inGap = false, gs = 0;
  for (let i = 0; i < F.length; i++) {
    const quiet = F[i].db < Math.max(-52, peakF.db - 28);
    if (quiet && !inGap) { inGap = true; gs = F[i].t; }
    else if (!quiet && inGap) {
      inGap = false;
      const dur = F[i].t - gs;
      if (dur >= 0.6 && gs > from + 0.5) pauses.push({ start: gs, end: F[i].t, dur });
    }
  }
  console.log(`\n## Breaths & silences`);
  if (!pauses.length) console.log(`- No hush longer than 0.6s inside this window.`);
  else for (const p of pauses.slice(0, 12)) console.log(`- **${clock(p.start)}–${clock(p.end)}** (${p.dur.toFixed(1)}s) — ${describeSilence(p.dur)}`);
  // How it ends: a long run of silence at the very end usually means the score outlasts its music.
  if (Math.abs(end - wav.duration) < 0.3) {
    let k = F.length - 1;
    while (k >= 0 && F[k].db < -80) k--;
    const lastSound = k >= 0 ? Math.min(end, F[k].t + HOP_SEC) : from;
    const tailSil = end - lastSound;
    if (tailSil >= 4) console.log(`- **Ends in silence:** the last ${tailSil.toFixed(1)}s (from ${clock(lastSound)}) are below -80 dB. A full render adds about 4s of reverb tail, so this much silence usually means the last scene runs on after the music stops. If the piece is over by then, end it sooner.`);
    else console.log(`- The ending: sound until ${clock(lastSound)}, then ${tailSil.toFixed(1)}s below -80 dB.`);
  }

  // 3 · Biggest harmonic / color turns (local chroma novelty over 2.4s before vs 2.4s after)
  const winN = Math.round(2.4 / HOP_SEC);
  const turns = [];
  for (let i = winN; i < F.length - winN; i++) {
    const bef = avgChroma(F, i - winN, i), aft = avgChroma(F, i, i + winN);
    if (bef.n < 3 || aft.n < 3) continue;
    const dist = 1 - cosine(bef.c, aft.c);
    if (dist > 0.34) turns.push({ t: F[i].t, dist, from: topPitchClasses(bef.c), to: topPitchClasses(aft.c) });
  }
  turns.sort((a, b) => b.dist - a.dist);
  const picked = [];
  for (const x of turns) if (picked.every((y) => Math.abs(y.t - x.t) > 5)) { picked.push(x); if (picked.length >= 6) break; }
  picked.sort((a, b) => a.t - b.t);
  console.log(`\n## Harmonic & color turns`);
  if (!picked.length) console.log(`- Stays in one harmonic color throughout.`);
  else for (const x of picked) console.log(`- **${clock(x.t)}** (${Math.round(x.dist * 100)}% shift): ${x.from || '·'} → ${x.to || '·'}`);

  // 4 · Longest sustained held notes (checking whether they breathe or sit flat)
  const holds = [];
  let hs = 0;
  for (let i = 1; i <= F.length; i++) {
    const same = i < F.length && F[i].db > lowThresh && F[i - 1].db > lowThresh && F[i].peakName === F[i - 1].peakName;
    if (!same) {
      const dur = (i - hs) * HOP_SEC;
      if (dur >= 1.6 && F[hs].db > lowThresh) {
        const seg = F.slice(hs, i);
        const meanDb = seg.reduce((s, f) => s + f.db, 0) / seg.length;
        const spreadDb = Math.max(...seg.map((f) => f.db)) - Math.min(...seg.map((f) => f.db));
        holds.push({ start: F[hs].t, end: F[i - 1].t + HOP_SEC, dur, name: F[hs].peakName, meanDb, spreadDb });
      }
      hs = i;
    }
  }
  holds.sort((a, b) => b.dur - a.dur);
  if (holds.length) {
    console.log(`\n## Held moments (where a single pitch lingers)`);
    for (const h of holds.slice(0, 5)) {
      const feel = h.spreadDb >= 4.5 ? 'swells/breathes' : h.spreadDb >= 2 ? 'gentle motion' : 'very steady';
      console.log(`- **${clock(h.start)}–${clock(h.end)}** (${h.dur.toFixed(1)}s on ${h.name}): ${feel} (${h.spreadDb.toFixed(1)} dB range)`);
    }
  }

  // 5 · Sustained minor-second rubs (≥330 Hz) and low-mid crowding (180–550 Hz)
  const openRubs = new Map();
  const rubHits = [];
  const flushRub = (key, r) => {
    if (r.end - r.start >= 0.6) rubHits.push({ key, start: r.start, end: r.end, peak: r.peak });
  };
  for (let i = 0; i < F.length; i++) {
    const cur = new Map();
    if (F[i].db > lowThresh) for (const p of F[i].rubPairs) {
      const prev = cur.get(p.key);
      if (prev == null || p.ratio > prev) cur.set(p.key, p.ratio);
    }
    for (const [key, r] of [...openRubs.entries()]) {
      if (!cur.has(key)) { flushRub(key, r); openRubs.delete(key); }
    }
    for (const [key, ratio] of cur) {
      const r = openRubs.get(key);
      if (!r) openRubs.set(key, { start: F[i].t, end: F[i].t + HOP_SEC, peak: ratio });
      else { r.end = F[i].t + HOP_SEC; r.peak = Math.max(r.peak, ratio); }
    }
  }
  for (const [key, r] of openRubs) flushRub(key, r);
  rubHits.sort((a, b) => a.start - b.start);

  const crowdDb = Math.max(-44, peakF.db - 12);
  const crowded = [];
  for (let i = 0; i < F.length; i++) {
    if (F[i].db > crowdDb && F[i].lowMidShare > 0.75) {
      if (!crowded.length || F[i].t - crowded[crowded.length - 1].end > 0.8) crowded.push({ start: F[i].t, end: F[i].t + HOP_SEC, max: F[i].lowMidShare });
      else { crowded[crowded.length - 1].end = F[i].t + HOP_SEC; crowded[crowded.length - 1].max = Math.max(crowded[crowded.length - 1].max, F[i].lowMidShare); }
    }
  }
  const realCrowd = crowded.filter((c) => c.end - c.start >= 2.4);

  console.log(`\n## Rubs & crowding (spectral hints)`);
  if (!rubHits.length && !realCrowd.length) {
    console.log(`- No sustained minor-second rubs (≥330 Hz) or loud low-mid crowding (180–550 Hz) flagged.`);
  } else {
    for (const r of rubHits.slice(0, 6)) console.log(`- Close rub **${r.key}** at **${clock(r.start)}–${clock(r.end)}** (${(r.end - r.start).toFixed(1)}s, weaker peak ${Math.round(r.peak * 100)}% of lead peak) — intentional tension or clash?`);
    if (realCrowd.length) console.log(`- Low-mid concentration (>75% in 180–550 Hz while loud): ` + realCrowd.slice(0, 6).map((c) => `${clock(c.start)}–${clock(c.end)} (${Math.round(c.max * 100)}%)`).join(', ') + ' — normal for a solo mid-range instrument; listen for mud only when voices overlap.');
  }

  // 6 · Optional lead vs backing clarity check
  if (leadPath && backPath) {
    const LF = analyze(readAudio(leadPath), from, end);
    const BF = analyze(readAudio(backPath), from, end);
    const n = Math.min(LF.length, BF.length);
    const masked = [];
    let leadActive = 0, clearCnt = 0;
    for (let i = 0; i < n; i++) {
      if (LF[i].db < -48) continue;
      leadActive++;
      const margin = LF[i].db - BF[i].db;
      if (margin >= 2) clearCnt++;
      if (margin < -1.5 && BF[i].db > -45) {
        if (!masked.length || LF[i].t - masked[masked.length - 1].end > 0.8) masked.push({ start: LF[i].t, end: LF[i].t + HOP_SEC, worst: margin });
        else { masked[masked.length - 1].end = LF[i].t + HOP_SEC; masked[masked.length - 1].worst = Math.min(masked[masked.length - 1].worst, margin); }
      }
    }
    console.log(`\n## Lead vs. backing clarity`);
    if (!leadActive) return console.log('- No lead above the analysis threshold. Clarity not measured.');
    console.log(`- Melody sits ≥2 dB above backing for **${Math.round(100 * clearCnt / Math.max(1, leadActive))}%** of active lead time.`);
    const real = masked.filter((m) => m.end - m.start >= 0.8).slice(0, 6);
    if (!real.length) console.log(`- No long stretches where the backing swallows the lead.`);
    else for (const m of real) console.log(`- Backing ahead of lead **${clock(m.start)}–${clock(m.end)}** (worst ${m.worst.toFixed(1)} dB)`);
  }
}

try { main(); } catch (e) { console.error(e.message || e); process.exitCode = 1; }
