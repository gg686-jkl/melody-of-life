// Follow the melody through the sound. Usage: node tools/follow.mjs piece.mld [--from 0:10] [--to 0:40] [--json out.json]
//        --lead lead.wav --backing backing.wav  use stems that are already rendered
// The score says what each lead note was meant to be. The rendered sound says when it really spoke,
// at what pitch, and whether the other players covered it. This puts the two side by side.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import L from '../src/language.js';
import { readAudio } from './read-audio.mjs';

const run = promisify(execFile), here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2), file = args.find((a, i) => !a.startsWith('--') && !(args[i - 1] || '').startsWith('--'));
const opt = (n) => { const i = args.indexOf('--' + n); return i < 0 ? null : args[i + 1]; };
if (!file) { console.error('Usage: node tools/follow.mjs piece.mld [--from 0:10] [--to 0:40] [--json out.json]'); process.exit(1); }
const c = L.compile(fs.readFileSync(file, 'utf8'));
if (!c.hasLead) { console.error('No scene names a lead= voice, so there is no main melody to follow.'); process.exit(1); }
const clockArg = (v, d) => v == null ? d : v.includes(':') ? v.split(':').reduce((a, b) => a * 60 + +b, 0) : parseFloat(v);
const from = clockArg(opt('from'), 0), to = clockArg(opt('to'), isFinite(c.duration) ? c.duration : 120);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'follow-'));
const cleanup = () => fs.rmSync(dir, { recursive: true, force: true });
process.on('exit', cleanup);
const [lead, back] = await Promise.all(['lead', 'backing'].map(async (mix) => {
  if (opt(mix)) { const audio = readAudio(opt(mix)); return { x: audio.mono, rate: audio.sampleRate }; }
  const out = path.join(dir, mix + '.wav');
  await run(process.execPath, [path.join(here, 'render.mjs'), file, out, '--mix', mix, '--to', String(Math.min(c.duration, to + 1)), '--tail', '1'], { maxBuffer: 1 << 26 });
  const audio = readAudio(out);
  return { x: audio.mono, rate: audio.sampleRate };
}));
const SR = lead.rate, hz = (m) => c.meta.tuning * 2 ** ((m - 69) / 12);

// Strength of one frequency around a moment (a short Hann window).
function tone(x, f, t, win) {
  const n = Math.floor(win * SR), a = Math.floor(t * SR) - (n >> 1), w = 2 * Math.PI * f / SR, k = 2 * Math.cos(w);
  let p = 0, q = 0;
  for (let i = 0; i < n; i++) { const s = (x[a + i] || 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / n)) + k * p - q; q = p; p = s; }
  return Math.sqrt(Math.max(0, p * p + q * q - k * p * q)) * 4 / n;
}
const voiceOf = (x, m, t, win) => { let e = 0; for (let h = 1; h <= 3; h++) if (hz(m) * h < SR * 0.45) e += tone(x, hz(m) * h, t, win) ** 2; return Math.sqrt(e); };
const db = (v) => 20 * Math.log10(v + 1e-7);

const all = [];
for (const s of c.sounds) if (!s.muted && s.fam !== 'ambient' && !['tick', 'kit', 'drum', 'cymbal'].includes(s.inst)) s.pts.forEach(([t, m], i) => {
  const end = s.pts[i + 1] ? s.pts[i + 1][0] : s.d;
  all.push({ t: s.t + t, d: end - t, m, voice: c.voices[s.v].name, inst: s.inst, lead: s.lead, vel: s.vel, joined: i > 0 });
});
all.sort((a, b) => a.t - b.t || b.m - a.m);
const notes = all.filter((n) => n.lead && n.t >= from - 1e-6 && n.t < to && n.d > 0.08);
for (const n of notes) {
  const win = Math.max(0.04, Math.min(0.09, 5 / hz(n.m))), track = [];
  for (let t = n.t - 0.02; t < n.t + Math.min(n.d, 1.6); t += 0.01) track.push([t, voiceOf(lead.x, n.m, t, win)]);
  const top = Math.max(...track.map((p) => p[1])), hit = track.find((p) => p[1] >= top * 0.5);
  n.level = db(top); n.late = Math.max(0, Math.round((hit[0] - n.t) * 1000));
  const mid = n.t + Math.min(n.d * 0.55, 0.7), w = Math.min(0.5, Math.max(0.12, n.d * 0.8));
  let best = -1; n.cents = 0;
  for (let q = -60; q <= 60; q += 4) { const v = tone(lead.x, hz(n.m + q / 100), mid, w); if (v > best) { best = v; n.cents = q; } }
  // Covered: everybody else is stronger on this note's own frequencies, or simply much louder.
  let own = 0, other = 0;
  for (let h = 1; h <= 3; h++) for (const q of [-0.8, 0, 0.8]) { own += tone(lead.x, hz(n.m + q) * h, mid, 0.1) ** 2; other += tone(back.x, hz(n.m + q) * h, mid, 0.1) ** 2; }
  n.cover = Math.round(10 * Math.log10((other + 1e-12) / (own + 1e-12)));
  n.rubs = all.filter((o) => o.voice !== n.voice && [1, 11, 13].includes(Math.abs(o.m - n.m)))
    .map((o) => ({ voice: o.voice, m: o.m, for: Math.min(o.t + o.d, n.t + n.d) - Math.max(o.t, n.t) })).filter((r) => r.for > 0.3);
}
const words = [];
let flagged = 0;
for (const n of notes) {
  const say = [];
  if (n.late > (n.joined ? 180 : 130)) say.push(`speaks ${n.late} ms late`);
  if (Math.abs(n.cents) >= 20) say.push(`${n.cents > 0 ? '+' : ''}${n.cents} cents`);
  if (n.cover >= 0) say.push(`covered by ${n.cover} dB`);
  for (const r of n.rubs) say.push(`half step against ${r.voice} ${L.midiName(r.m)} for ${r.for.toFixed(1)}s`);
  n.say = say; if (say.length) flagged++;
}
let at = -1;
for (const n of notes) {
  const sc = c.scenes.findIndex((s) => n.t >= s.t - 1e-6 && n.t < s.end - 1e-6);
  if (sc !== at) { at = sc; words.push(`\nscene ${sc + 1}`); }
  words.push(`  ${L.clock(n.t, true).padStart(8)}  ${n.voice.padEnd(8)} ${(n.joined ? '⌣' : ' ') + L.midiName(n.m).padEnd(4)} ${n.d.toFixed(2).padStart(5)}s  ${n.level.toFixed(0).padStart(4)} dB  ${String(n.late).padStart(4)} ms  ${n.say.join(' · ')}`);
}
const late = notes.map((n) => n.late).sort((a, b) => a - b), spread = late.length ? late[Math.floor(late.length * 0.9)] - late[Math.floor(late.length * 0.1)] : 0;
console.log(`${notes.length} melody notes followed in the sound · typical start ${late[late.length >> 1]} ms after the written moment, spread ${spread} ms · ${flagged} notes to look at`);
console.log('time, voice, pitch, length and half steps come from the score; level, start, cents and cover are measured in the rendered sound.');
console.log('None of this is a rule. A covered note or a half step may be exactly what the story wants.');
console.log(words.join('\n'));
if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(notes, null, 1));
