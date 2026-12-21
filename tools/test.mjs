// The promises the language makes, checked. Run: node tools/test.mjs
//
//   - every piece compiles without warnings
//   - the same file and the same take always give the same piece
//   - "vary from t" never changes anything before t
//   - a kept version (written back into the file) plays exactly like the live one
//   - swapping an instrument changes nothing but that voice's sound
//   - nonsense never crashes the compiler; it gets warnings
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const L = require('../src/language.js');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

let failed = 0, passed = 0;
function check(name, ok, detail = '') {
  if (ok) { passed++; return; }
  failed++;
  console.log(`  ✗ ${name}${detail ? ': ' + detail : ''}`);
}
const sig = (c) => JSON.stringify(c.sounds.map((s) => [s.v, s.inst, +s.t.toFixed(4), +s.d.toFixed(4), s.pts.map((p) => p[1]), +s.vel.toFixed(4)]));

// Phrase modifiers and note shapes are not nested slurs. Check the actual
// gestures, transformed pitches and pedal timing, not just parser acceptance.
{
  const source = `melody: 1
title: Phrases
tempo: 60
seed: 43
voice lyric: violin sample=solo
voice floor: piano sample=upright
phrase seedline: C4:1 D4 E4 F4 G4 A4
phrase horizon: D4:2 E4:2
scene "1"
  lyric: _:8 mf ( seedline(turn F4, +12) )
scene "2"
  lyric: seedline(turn F4, first 4) seedline(rev, vary 0.3)
scene "3"
  lyric: ( F5:4(pp<mf>p bloom) E5:2 D5:2 ) ( A4:4(still) ) ( F#5:3(swell) E5:1 D5:2(sigh) )
scene "4" length=32
  floor: { pp ped [D2 A2 F#3]:4 { A4:1 | F#4:1 | E4:1 | _:1 }*4 [B1 F#2 D3]:4 horizon unped }*loop`;
  const result = L.compile(source);
  const line = result.sounds.filter(s => s.v === 0);
  const floor = result.sounds.filter(s => s.v === 1);
  const pitches = sounds => sounds.flatMap(s => s.pts.map(p => p[1])).join(',');
  check('combined syntax is clean', !result.warnings.length);
  check('transformed call in one bow', Math.abs(line[0].t - 8) < 0.01 && line[0].pts.length === 6 && pitches([line[0]]) === '74,76,77,79,81,83');
  check('turn happens before first 4', pitches(line.slice(1,5)) === '62,64,65,67');
  check('rev and vary preserve note count and seeded variation', line.length === 14 &&
    pitches(line.slice(5,11)) !== '69,67,65,64,62,60' && sig(result) === sig(L.compile(source)));
  check('shapes in slurs preserve three gestures', line.slice(11).map(s => s.pts.length).join() === '3,1,3' &&
    line[11].amp[0][1] < line[11].amp[1][1] && line[13].amp.at(-1)[1] < line[13].amp.at(-2)[1]);
  check('looped choices preserve the scene boundary', result.scenes[3].end === 74 &&
    floor.filter(s => s.pts[0][1] === 38).map(s => s.t.toFixed(2)).join() === '42.00,58.00');
  check('pedal releases at first loop boundary', floor[0].t + floor[0].d === 58);
  check('undefined loop phrase warns', L.compile(source.replace('phrase horizon: D4:2 E4:2', '')).warnings.length > 0);
}

const pieces = fs.readdirSync(path.join(root, 'pieces')).filter((f) => f.endsWith('.mld')).sort();
for (const f of pieces) {
  const text = fs.readFileSync(path.join(root, 'pieces', f), 'utf8');
  console.log(f);
  const a = L.compile(text);
  check(`${f} compiles cleanly`, a.warnings.length === 0, a.warnings.map((w) => `line ${w.line}: ${w.msg}`).join('; '));
  check(`${f} has sounds`, a.sounds.length > 0);
  check(`${f} is deterministic`, sig(a) === sig(L.compile(text)));
  check(`${f} has a finite length`, isFinite(a.duration) && a.duration > 5, String(a.duration));
  for (const s of a.sounds) {
    if (!(s.d > 0) || !isFinite(s.t) || s.t < 0 || s.pts.some((p) => !isFinite(p[1]))) { check(`${f} sound ${s.id} is sane`, false, JSON.stringify(s).slice(0, 160)); break; }
  }

  // vary from several points: nothing before t may change
  for (const frac of [0.1, 0.35, 0.6, 0.85]) {
    const t = Math.round(a.duration * frac * 100) / 100;
    for (const seed of [1, 99, 123456]) {
      const take = { vary: [{ t, seed }] };
      const b = L.compile(text, take);
      const d = L.firstDifference(a, b);
      check(`${f} vary from ${L.clock(t, true)} (seed ${seed}) leaves the past alone`, d >= t - 0.05, `first difference at ${L.clock(d, true)}`);
      // and a kept version replays exactly
      const kept = L.writeTake(text, take, 'test');
      const k = L.compile(kept);
      check(`${f} kept version at ${L.clock(t, true)} replays exactly`, sig(k) === sig(b));
      check(`${f} kept version reads cleanly`, k.warnings.length === 0, k.warnings.map((w) => w.msg).join('; '));
    }
  }

  // a swap changes only that voice's instrument
  const v = a.voices[0];
  const other = v.inst === 'violin' ? 'piano' : 'violin';
  const sw = L.compile(text, { swap: { [v.name]: other } });
  const mine = (c) => sig({ sounds: c.sounds.filter((s) => s.v !== v.index) });
  check(`${f} swapping ${v.name} leaves the others alone`, mine(sw) === mine(a));
  check(`${f} swapping ${v.name} changes it`, sw.sounds.filter((s) => s.v === v.index).every((s) => s.inst === other));
}

// Recordings are opt-in and never change the written notes.
const part = 'voice hand: piano\nscene "solo"\n  hand: A4:3 D5:3 C5:1 A4:2';
const acoustic = part.replace('piano', 'piano sample=upright');
const sampled = L.compile(acoustic);
check('recordings preserve the timeline', sig(sampled) === sig(L.compile(part)));
check('synthesis remains the default', !L.compile(part).voices[0].sample);
check('recording survives a kept version', L.compile(L.writeTake(acoustic, {}, 'test')).voices[0].sample === 'upright');
check('unavailable recording warns', L.compile(acoustic.replace('upright', 'missing')).warnings.length > 0);
const bank = JSON.parse(fs.readFileSync(path.join(root, 'assets/chamber.json'), 'utf8'));
for (const [name, notes] of Object.entries(bank)) {
  check(name + ' contains pitched Ogg samples', Object.keys(notes).length > 0 &&
    Object.entries(notes).every(([m, data]) => Number.isFinite(+m) && Buffer.from(data, 'base64').subarray(0, 4).toString() === 'OggS'));
}

const solo = JSON.parse(fs.readFileSync(path.join(root, 'assets/solo.json'), 'utf8'));
const orchestra = { ...JSON.parse(fs.readFileSync(path.join(root, 'assets/orchestra.json'), 'utf8')), ...JSON.parse(fs.readFileSync(path.join(root, 'assets/bows.json'), 'utf8')) };
for (const [name, notes] of Object.entries(orchestra)) check(name + ' is recorded', Object.values(notes).every((d) => Buffer.from(d, 'base64').subarray(0, 4).toString() === 'OggS'));
{
  // players: together knows every older recording, and only a score that asks for it changes.
  const src = fs.readFileSync(path.join(root, 'src/audio.js'), 'utf8');
  const table = new Function('return {' + src.split('const SPEAK = {')[1].split('\n};')[0] + '}')();
  const known = (name, rows) => Object.keys(rows).every((k) => table[name] && Array.isArray(table[name][k]) && table[name][k].length === 3 && table[name][k][0] < 1.5 && Math.abs(table[name][k][1]) <= 6);
  check('every older recording has its measured start and level', [...Object.entries(bank), ...Object.entries(solo)].every(([n, r]) => known(n, r)));
  const say = (h) => L.compile('melody: 1\n' + h + 'voice a: violin sample=violins\nscene "x"\n  a: A4:1\n');
  {
    const tune = 'tempo: 90\nseed: 7\nvoice hand: piano loose=0.3\nscene "a"\n  hand: C4:1 E4 { G4 | A4 | B4 }*4\nscene "b"\n  hand: ( D4:1 F4 ) A4:2\n';
    const plain = L.compile(tune), late = L.compile('wait: 2.5s\n' + tune), odd = L.compile('wait: soon\n' + tune);
    check('wait: moves every scene and changes nothing else', late.scenes[0].t === 2.5 && Math.abs(late.duration - plain.duration - 2.5) < 1e-6 && !late.warnings.length &&
      late.sounds.length === plain.sounds.length && late.sounds.every((s, i) => { const p = plain.sounds[i]; return Math.abs(s.t - p.t - 2.5) < 1e-6 && s.seed === p.seed && s.vel === p.vel && s.d === p.d && s.pts[0][1] === p.pts[0][1]; }));
    check('wait: asks for seconds', odd.warnings.length === 1 && odd.scenes[0].t === 0);
  }
  check('players: together is a choice', say('').meta.players === 'free' && say('players: together\n').meta.players === 'together' && !say('players: together\n').warnings.length && say('players: loud\n').warnings.length === 1);
  const bows = L.compile('melody: 1\nvoice a: violin sample=spic\nvoice b: strings sample=spics\nvoice c: violin sample=pluck\nscene "x"\n  a: { A5:0.25 }*8\n  b: { D3:0.25 }*8\n  c: A4:1\n');
  check('short bows and the plucked violin are accepted', !bows.warnings.length && bows.voices.map((v) => v.sample).join() === 'spic,spics,pluck', JSON.stringify(bows.warnings));
  const big = L.compile('melody: 1\nvoice a: organ sample=pipes\nvoice b: horn sample=horns\nvoice c: cymbal sample=cymbal\nvoice d: drum sample=drum\nscene "x"\n  a: C4:1\n  b: C4:1\n  c: C4:1!\n  d: C2:1\n');
  check('organ, horn, cymbal and drum are part of the palette', !big.warnings.length && big.sounds.length === 4);
}
for (const [name, notes] of Object.entries(solo)) {
  for (const [key, row] of Object.entries(notes)) {
    check(`${name} ${key} has audio`, Buffer.from(row.audio, 'base64').subarray(0, 4).toString() === 'OggS');
    if (name !== 'pizz') check(`${name} ${key} pitch contour`, row.cents.length >= 1000 &&
      row.cents.every(n => Number.isFinite(n) && Math.abs(n) < 100));
  }
}
for (const f of pieces) {
  const c = L.compile(fs.readFileSync(path.join(root, 'pieces', f), 'utf8'));
  for (const v of c.voices.filter(v => v.sample)) {
    check(`${f} has recordings for ${v.name}`, v.sample === 'ensemble' || !!bank[v.sample] || !!solo[v.sample] || !!orchestra[v.sample] || v.sample === 'cymbal' || v.sample === 'spics');
  }
}

// A listener can repeat an entire scene without changing the home take.
const circle = 'melody: 1\ntempo: 60\nscene "once"\n  piano: A4:2\nscene "again" stay length=8\n  piano: D3:4 A3:4\nscene "on"\n  piano: B4:2';
const circling = L.compile(circle);
check('stay marks only the requested scene', circling.scenes.map(s => s.stay).join() === 'false,true,false');
check('stay covers the written beats', circling.scenes[1].t === 2 && circling.scenes[1].end === 10);
check('stay leaves a hands-free performance alone', sig(circling) === sig(L.compile(circle.replace(' stay', ''))));

// Melodic roles are attached to the performance, never inferred from pitch.
const guide = fs.readFileSync(path.join(root, 'LANGUAGE.md'), 'utf8');
const example = L.compile(guide.split('```melody\n')[1].split('```')[0]);
check('first example plays cleanly', !example.warnings.length && example.hasLead);
check('the tune changes hands', example.scenes.length === 2 && example.scenes.every((s, i) => s.lead.length === 1 && s.lead[0] === example.voices[i].name) && example.voices[0].name !== example.voices[1].name);
const duet = L.compile('scene "one" lead=piano+violin\n  piano: C4\n  violin: E4\n  harp: C3');
check('both players carry a doubled line', duet.sounds.filter(s => s.lead).length === 2);
check('an absent player warns', L.compile('scene "one" lead=harp\n  piano: C4').warnings.length === 1);
const overlap = L.compile('scene "one" lead=piano\n  piano: D4:4\nscene "two" overlap=2\n  piano: B4:4');
check('a note keeps its role across an overlap', overlap.sounds[0].lead && !overlap.sounds[1].lead);
for (const text of pieces.map(f => fs.readFileSync(path.join(root, 'pieces', f), 'utf8'))) {
  const c = L.compile(text);
  const bare = L.compile(text.replace(/^(scene .*?) lead=[\w+-]+/gm, '$1'));
  check(c.meta.title + ' roles preserve the performance', sig(c) === sig(bare) && !bare.hasLead);
}

const rhythmExample = L.compile(`voice piano: piano
voice harp: harp
voice drums: kit
scene "side" lead=piano
  piano: C4:4
  harp: E4:4
  drums: C2 D2 F#2 A#2
scene "main" lead=harp
  piano: G4:4
  harp: D4:4`);
check('the rhythm example compiles', !rhythmExample.warnings.length && rhythmExample.hasLead);
check('kit uses all four strokes', new Set(rhythmExample.sounds.filter(s => s.inst === 'kit').map(s => s.pts[0][1])).size === 4);
const harp = rhythmExample.sounds.filter(s => s.inst === 'harp');
check('the harp moves from side to main melody', harp.some(s => s.lead) && harp.some(s => !s.lead));

// A map turned round on the table: mirror in the key, turn = mirror + backwards.
const mapOf = (body) => L.compile('key: D major\ntempo: 60\nphrase m: D5:1/2 E5 ( F#5:1 A5:2~ ) G5:1/2\nvoice a: violin\nscene "s"\n  a: ' + body);
const pitches = (c) => c.sounds.map((s) => s.pts.map((p) => L.midiName(p[1])).join('>'));
const plain = mapOf('m'), mirrorF = mapOf('m(mirror F#5)'), turned = mapOf('m(turn)'), twice = mapOf('m(turn, turn)');
check('mirror flips around the axis, in key', pitches(mirrorF).join(' ') === 'A5 G5 F#5>D5>E5', pitches(mirrorF).join(' '));
check('turn twice brings the map home', sig(twice) === sig(plain) && !twice.warnings.length);
check('turn plays the phrase backwards', turned.sounds.map((s) => s.t.toFixed(2)).join(',') === '0.00,3.50,4.00', turned.sounds.map((s) => s.t.toFixed(2)).join(','));
check('turn keeps the length of the phrase', Math.abs(turned.duration - plain.duration) < 0.01);
check('turn keeps the slur and moves the slide', pitches(turned).join(' ') === 'E5>D5>F#5 G5 A5', pitches(turned).join(' '));
check('mirror between two pitches', pitches(mapOf('m(mirror D5 E5, first 2)')).join(' ') === 'E5 D5', pitches(mapOf('m(mirror D5 E5, first 2)')).join(' '));
check('transposition moves the turned result', pitches(mapOf('m(turn F#5, -12)')).join(' ') === 'E4>D4>F#4 G4 A4', pitches(mapOf('m(turn F#5, -12)')).join(' '));
check('a bad axis warns', mapOf('m(mirror Q4)').warnings.length === 1);

// Microtonal cents, phone= perspective, and hard (cut) stop.
const contemp = L.compile('melody: 1\nvoice v: violin phone=0.8\nvoice r: room bright=0.9\nscene "s"\n  v: Bb4-31c:2 E5+11c:2\n  r: p C4:3s!(cut)');
check('contemporary features compile cleanly', contemp.warnings.length === 0, contemp.warnings.map((w) => w.msg).join('; '));
check('phone= parameter is preserved on voice', Math.abs(contemp.voices[0].phone - 0.8) < 1e-6);
const cv = contemp.sounds.filter((s) => s.inst === 'violin');
const cr = contemp.sounds.find((s) => s.inst === 'room');
check('microtonal cents shift midi precisely', cv.length === 2 && Math.abs(cv[0].pts[0][1] - (70 - 0.31)) < 1e-4 && Math.abs(cv[1].pts[0][1] - (76 + 0.11)) < 1e-4);
check('cut shape keyword is preserved on room', !!(cr && cr.words.cut));

// nonsense: the compiler must answer with warnings, never throw
console.log('nonsense');
const r = L.rng(7);
const bits = ['A4', ':2', '[', ']', '{', '}', '(', ')', '|', '*loop', '*3', 'scene', '"x', '"', 'voice', 'phrase', 'p', '<', '>', 'ped', 'echo', 'at=', 'tempo=0', 'tempo=-5', 'muffle=2', 'wander(', 'wander(0)', ':0', ':-1', '_', '?', '^', '/', '~', ',', '\n', '\n  ', 'x:', 'piano:', 'oct=99', 'key=Z', 'length=0', 'Cb-1', 'G#12', '1/0', ':1/0'];
for (let i = 0; i < 400; i++) {
  let s = i % 3 ? 'melody: 1\nvoice a: piano\nscene "s"\n  a: ' : '';
  const n = 5 + Math.floor(r() * 60);
  for (let j = 0; j < n; j++) s += bits[Math.floor(r() * bits.length)] + (r() < 0.6 ? ' ' : '');
  try {
    const c = L.compile(s);
    if (c.sounds.some((x) => !isFinite(x.t) || !isFinite(x.d))) { check('nonsense gives finite sounds', false, JSON.stringify(s)); }
    else passed++;
  } catch (e) {
    check('nonsense never throws', false, `${e.message} for ${JSON.stringify(s).slice(0, 200)}`);
  }
}
// real pieces, damaged the way a hurried edit damages them
console.log('damaged pieces');
const texts = pieces.map((f) => fs.readFileSync(path.join(root, 'pieces', f), 'utf8'));
for (let i = 0; i < 240; i++) {
  let s = texts[i % texts.length];
  const edits = 1 + Math.floor(r() * 12);
  for (let j = 0; j < edits; j++) {
    const at = Math.floor(r() * s.length);
    const len = 1 + Math.floor(r() * 30);
    const k = r();
    if (k < 0.4) s = s.slice(0, at) + s.slice(at + len);
    else if (k < 0.7) s = s.slice(0, at) + s.slice(at, at + len) + s.slice(at);
    else { const b = Math.floor(r() * s.length); s = s.slice(0, at) + s.slice(b, b + len) + s.slice(at); }
  }
  try {
    const c = L.compile(s);
    if (c.sounds.some((x) => !isFinite(x.t) || !isFinite(x.d) || x.d <= 0)) check('damaged pieces give sane sounds', false, `case ${i}`);
    else passed++;
  } catch (e) {
    check('damaged pieces never throw', false, `case ${i}: ${e.stack.split('\n').slice(0, 3).join(' / ')}`);
  }
}
check('an empty file is fine', (() => { try { L.compile(''); return true; } catch (e) { return false; } })());

// Things a composer tripped over, answered plainly.
{
  const H = 'melody: 1\n';
  const one = (src) => L.compile(H + src);
  const chord = one('voice a: strings sample=ensemble\nscene "x"\n  a: p [C3 G3 E4]:4(pp<f>p) [D3 A3]:2(cut)\n');
  check('a chord takes a shape', !chord.warnings.length && chord.sounds.filter((s) => s.amp.length === 3).length === 3,
    chord.warnings.map((w) => w.msg).join(' | '));
  check('every note of a chord gets the cut', chord.sounds.filter((s) => s.words && s.words.cut).length === 2);
  const named = one('voice a: flute sample=flute\nphrase f_home: A4:1 B4\nscene "x"\n  a: f_home f_home(+2 last 3) A4\n');
  check('a phrase name that reads as a note says why, once', named.warnings.length === 1 && /starts like the note F/.test(named.warnings[0].msg),
    named.warnings.map((w) => w.msg).join(' | '));
  const echo = one('voice a: flute sample=flute\nvoice second: muffle=0.58 echo a late 2\nscene "x"\n  a: A4:1\n');
  check('a voice line without its instrument says so', /starts with its instrument/.test(echo.warnings[0].msg) && /inside a scene/.test(echo.warnings[0].msg));
  const echoZero = one('voice a: piano sample=upright\nvoice b: piano sample=upright\nscene "x"\n  a: C4:1 E4\n  b: echo a late 1 0 keep 100%\n');
  check('echo accepts explicit 0 transposition', !echoZero.warnings.length && echoZero.sounds.filter((s) => s.v === 1).every((s, i) => s.pts[0][1] === echoZero.sounds.filter((x) => x.v === 0)[i].pts[0][1]),
    echoZero.warnings.map((w) => w.msg).join(' | '));
  const echoPlusZero = one('voice a: piano sample=upright\nvoice b: piano sample=upright\nscene "x"\n  a: C4:1\n  b: echo a late 1 +0\n');
  check('echo accepts explicit +0 transposition', !echoPlusZero.warnings.length,
    echoPlusZero.warnings.map((w) => w.msg).join(' | '));
  const echoBareNum = one('voice a: piano sample=upright\nvoice b: piano sample=upright\nscene "x"\n  a: C4:1\n  b: echo a late 1 70\n');
  check('echo still rejects stray bare numbers', echoBareNum.warnings.some((w) => /don't know "70"/.test(w.msg)));
  const odd = one('voice a: oboe\nscene "x"\n  a: A4:1\n');
  check('an unknown instrument names only the recordings', /piano, violin, viola, cello, bass, strings, flute, horn, organ, harp, glass, cymbal and drum/.test(odd.warnings[0].msg) && !/marimba/.test(odd.warnings[0].msg));
}

// Out-of-range pitch hints pinpoint scene, timestamp, pitch, and source line while staying advisory.
{
  const { inspect } = await import('./inspect-core.mjs');
  const os = await import('node:os');
  const path = await import('node:path');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-inspect-'));
  const scoreFile = path.join(tmp, 'stretch.mld');
  const src = [
    'melody: 1',
    'tempo: 60',
    'voice low: cello sample=cellos',
    'voice air: room',
    'voice tap: tick',
    'phrase drop: G2:1 F2:1 C2:1',
    'scene "first"',
    '  low: G2:2',
    '  air: pp C4:2',
    '  tap: p C4:1',
    'scene "second"',
    '  low: drop',
    '  ',
  ].join('\n');
  fs.writeFileSync(scoreFile, src);
  const lines = [];
  const oldLog = console.log;
  const oldCode = process.exitCode;
  process.exitCode = undefined;
  console.log = (...a) => lines.push(a.join(' '));
  try {
    inspect(L, { cellos: [43, 47, 50, 53, 57, 60, 64] }, [scoreFile, '--strict']);
    const exitCode = process.exitCode;
    const out = lines.join('\n');
    check('out-of-range hints stay advisory under --strict', !exitCode, 'exitCode=' + exitCode);
    check('out-of-range hint reports scene, timestamp, pitch, and line',
      /~ low: 1 note below F2, up to 7 semitones under the lowest recording \(G2\)/.test(out) &&
      /at scene 2 @ 0:04\.00 C2 \(line 6\)/.test(out), out);
    check('the summary line counts range and silence hints, not only warnings', /0 warnings · 1 range hint · 0 silence hints/.test(out), out.split('\n')[0]);
    check('room and tick are labeled (ambient), not (synthesized)',
      /room \(ambient\)/.test(out) && /tick \(ambient\)/.test(out) && !/room \(synthesized\)/.test(out) && !/tick \(synthesized\)/.test(out), out);
  } finally {
    console.log = oldLog;
    process.exitCode = oldCode;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// The world a score is drawn in: night unless it asks for paper, water or lights, and a word
// it doesn't know is said out loud, never silently drawn some other way.
{
  const body = '\nvoice a: piano\nvoice b: violin\nscene "s" tempo=80\n  a: C4:1 D4:1 E4:2\n  b: G4:4\n';
  const world = (head) => L.compile('melody: 1\ntitle: W\n' + head + body);
  check('a score is drawn at night by default', world('').meta.world === 'night' && !world('').warnings.length);
  check('world: paper is read, in any case', world('world: paper\n').meta.world === 'paper' && world('world: Paper\n').meta.world === 'paper'
    && !world('world: paper\n').warnings.length);
  const odd = world('world: sea\n');
  check('an unknown world falls back to night with a warning naming the worlds', odd.meta.world === 'night'
    && odd.warnings.some((w) => /world "sea"/.test(w.msg) && /night, paper/.test(w.msg)), JSON.stringify(odd.warnings));
  check('world changes nothing that sounds', sig(world('world: paper\n')) === sig(world('')));
  check('"world" is a header word, so no voice takes it', !world('world: paper\n').voices.some((v) => v.name === 'world'));
  check('world: water and world: lights are read', world('world: water\n').meta.world === 'water' && world('world: Lights\n').meta.world === 'lights'
    && !world('world: water\n').warnings.length && !world('world: lights\n').warnings.length);
  const worldOf = (f) => L.compile(fs.readFileSync(path.join(root, 'pieces', f), 'utf8')).meta.world;
  check('The Other Sunday asks for paper', worldOf('02-the-other-sunday.mld') === 'paper');
  const four = ['01-two-floors.mld', '02-the-other-sunday.mld', '03-dont-finish-yet.mld', '04-someone-already-ordered-yours.mld'].map(worldOf);
  check('each of the four pieces lives in its own world', four.join() === 'night,paper,water,lights', four.join());

  // Draw both worlds without a browser: a stand-in canvas that accepts every call and counts the curves.
  let curves = 0, rings = 0, images = 0;
  const ctx = new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : k === 'createRadialGradient' || k === 'createLinearGradient' ? () => ({ addColorStop() {} })
      : k === 'bezierCurveTo' ? () => { curves++; } : k === 'ellipse' ? () => { rings++; } : k === 'drawImage' ? () => { images++; } : () => {}),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  const stub = () => ({ width: 0, height: 0, clientWidth: 1280, clientHeight: 720, getContext: () => ctx });
  const had = { document: globalThis.document, MelodyLanguage: globalThis.MelodyLanguage };
  globalThis.document = { createElement: stub };
  globalThis.MelodyLanguage = L;
  try {
    require('../src/view.js');
    const V = globalThis.MelodyView;
    check('the listener can pick as written, universe, minimal, paper, water or lights', V.WALLPAPERS.map((w) => w.id).join() === 'auto,universe,minimal,paper,water,lights');
    const v = new V.View(stub());
    const sunday = L.compile(fs.readFileSync(path.join(root, 'pieces/02-the-other-sunday.mld'), 'utf8'));
    const floors = L.compile(fs.readFileSync(path.join(root, 'pieces/01-two-floors.mld'), 'utf8'));
    v.setPiece(sunday);
    check('as written, a paper score is drawn on paper', v.world() === 'paper');
    v.setPiece(floors);
    check('as written, any other score is drawn in the starry sky', v.world() === 'universe');
    v.setWallpaper('paper');
    check('the listener can put any score on paper', v.world() === 'paper');
    v.setWallpaper('nonsense');
    check('an unknown background choice goes back to as written', v.wallpaper === 'auto');
    v.setPiece(sunday);
    let threw = '';
    curves = 0;
    try { for (const t of [0, 0.5, 7, 16.2, 29.4, 61, 140, 205]) v.draw(t, { labels: true }); } catch (e) { threw = e.stack; }
    check('paper draws a whole piece without an error', !threw, threw);
    check('paper draws birds', curves > 200, String(curves));
    // A drawing can use the same ink birds on its own sky, without drawing the clock.
    const oldPicture = globalThis.MelodyPicture;
    try {
      globalThis.MelodyPicture = require('../src/picture.js');
      const drawBirds = (instrument, layer) => {
        const piece = L.compile('picture:\n  sky #faf4ee\n' + layer +
          'voice a: ' + instrument + '\nscene "test" lead=a\n  a: G4:1 D5:1');
        curves = 0;
        v.setPiece(piece);
        v.draw(0.5);
        return !piece.warnings.length && v.world() === 'picture' && curves;
      };
      check('flock brings the paper birds to a picture', drawBirds('piano', '  flock\n') > 0);
      check('flock skips clock ticks', drawBirds('tick', '  flock\n') === 0);
      check('pictures without flock stay clear', drawBirds('piano', '') === 0);
      // A voice can have a flock of its own: its ink, in formation, and nobody drawn twice.
      const twoFlocks = L.compile('picture:\n  sky #faf4ee\n  flock side\n  flock b loose=0 speed=90 size=1.5 fill=#1c4c86 stroke=#1672d6\n  flock lead\n' +
        'voice a: violin\nvoice b: piano\nvoice c: piano\nscene "test" lead=a\n  a: G4:1 D5:1\n  b: G3:1 D4:1\n  c: C3:1 E3:1');
      check('flock takes voices, ink and formation', !twoFlocks.warnings.length, JSON.stringify(twoFlocks.warnings));
      v.setPiece(twoFlocks);
      const flying = v.painter.items.filter((i) => i.kind === 'flock').map((i) => twoFlocks.sounds.filter((s) => i.member(s)).map((s) => twoFlocks.voices[s.v].name).join(''));
      check('each voice flies in exactly one flock', flying.join() === 'cc,bb,aa', flying.join());
      curves = 0; v.draw(0.5);
      check('named flocks are drawn', curves > 0);
    } finally {
      globalThis.MelodyPicture = oldPicture;
      v.setPiece(sunday);
    }
    v.setWallpaper('universe');
    threw = '';
    try { for (const t of [0, 16.2, 140]) v.draw(t); } catch (e) { threw = e.stack; }
    check('the starry sky still draws the same piece', !threw, threw);
    const dont = L.compile(fs.readFileSync(path.join(root, 'pieces/03-dont-finish-yet.mld'), 'utf8'));
    const ordered = L.compile(fs.readFileSync(path.join(root, 'pieces/04-someone-already-ordered-yours.mld'), 'utf8'));
    v.setWallpaper('auto');
    v.setPiece(dont);
    check('as written, a water score is drawn on water', v.world() === 'water');
    threw = ''; rings = 0;
    try { for (const t of [0, 0.5, 7, 16.2, 29.4, 61, 140, 180]) v.draw(t, { labels: true }); } catch (e) { threw = e.stack; }
    check('water draws a whole piece without an error', !threw, threw);
    check('water draws rings', rings > 100, String(rings));
    v.setPiece(ordered);
    check('as written, a lights score is drawn in lights', v.world() === 'lights');
    threw = ''; images = 0;
    try { for (const t of [0, 0.5, 7, 16.2, 29.4, 61, 140, 180]) v.draw(t, { labels: true }); } catch (e) { threw = e.stack; }
    check('lights draws a whole piece without an error', !threw, threw);
    check('lights draws lights', images > 300, String(images));
    v.setWallpaper('water');
    threw = '';
    try { v.setPiece(floors); for (const t of [0, 16.2, 140]) v.draw(t); v.setWallpaper('lights'); for (const t of [0, 16.2, 140]) v.draw(t); } catch (e) { threw = e.stack; }
    check('the listener can put any score on water or in lights', !threw, threw);
  } finally {
    globalThis.document = had.document;
    globalThis.MelodyLanguage = had.MelodyLanguage;
  }
}

// Echoed notes name their echo in range hints, and inspect prints what chance actually chose.
{
  const { inspect } = await import('./inspect-core.mjs');
  const os = await import('node:os');
  const path = await import('node:path');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-inspect-'));
  const scoreFile = path.join(tmp, 'chance.mld');
  fs.writeFileSync(scoreFile, ['melody: 1', 'title: Probe', 'seed: 7', 'voice keys: piano sample=upright', 'voice shadow: violin sample=violins',
    'scene "one" tempo=90', '  keys: C4:1 { E4 | G4 }:1 A4? B4:1 C5:1', '  shadow: echo keys late 1.5 +24',
    'scene "two"', '  keys: D4:1 E4:1'].join('\n'));
  const lines = [];
  const oldLog = console.log;
  console.log = (...a) => lines.push(a.join(' '));
  try {
    inspect(L, { violins: [55, 60, 67] }, [scoreFile]);
  } finally {
    console.log = oldLog;
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const out = lines.join('\n');
  check('a range hint on an echoed note names the written note and the echo that moved it',
    /C6 \(from keys C4, line 7, raised by echo \+24, line 8\)/.test(out), out);
  const rolled = out.split('\n').filter((l) => /^ {4}keys · scene/.test(l));
  check('inspect shows the notes chance chose, only for the scene that rolled', /chance, as seed 7 rolled it/.test(out)
    && rolled.length === 1 && /scene 1 "one" 0:00\.00: C4 (E4|G4)( A4)? B4 C5$/.test(rolled[0]), out);
  const c = L.compile('melody: 1\nseed: 7\nvoice keys: piano\nvoice shadow: violin\nscene "one" tempo=90\n  keys: C4:1 { E4 | G4 }:1\n  shadow: echo keys late 1.5 +12\n');
  check('echoed sounds remember their echo; written ones carry nothing extra',
    c.sounds.filter((x) => x.via).every((x) => x.via.echo === 'keys' && x.via.transpose === 12) && c.sounds.some((x) => x.via) && c.sounds.some((x) => !('via' in x)));
}

// feel says when a render ends in a long silence, and says nothing alarming when it doesn't.
{
  const os = await import('node:os');
  const path = await import('node:path');
  const { execFileSync } = await import('node:child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-feel-'));
  const wavOf = (soundSec, silentSec) => {
    const sr = 22050, n = Math.round((soundSec + silentSec) * sr), b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < Math.round(soundSec * sr); i++) b.writeInt16LE(Math.round(9000 * Math.sin(2 * Math.PI * (220 + 110 * Math.floor(i / sr)) * i / sr)), 44 + i * 2);
    return b;
  };
  const feelOf = (soundSec, silentSec) => {
    const file = path.join(tmp, `t${soundSec}-${silentSec}.wav`);
    fs.writeFileSync(file, wavOf(soundSec, silentSec));
    return execFileSync(process.execPath, [path.join(root, 'tools/feel.mjs'), file], { encoding: 'utf8' });
  };
  try {
    const long = feelOf(6, 9), short = feelOf(6, 1.5);
    check('feel flags a long silence at the very end', /Ends in silence:\*\* the last (8\.\d|9\.\d)s \(from 0:06/.test(long), long);
    check('feel only notes a short ending tail', !/Ends in silence/.test(short) && /The ending: sound until 0:06/.test(short), short);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// Round 2 regressions: automation order, echoes, takes, scheduler, chance, and robustness.
{
  // R2-01: automation events from multiple voices are sorted chronologically.
  const auto = L.compile('melody: 1\ntempo: 60\nvoice keys: piano loose=0\nvoice bow: violin loose=0\nscene "1" length=6\n  keys: C4:4 vol=0 C4:2\n  bow: E4:1 vol=0 E4:5');
  check('automation params are sorted chronologically across voices',
    auto.params.length === 2 && auto.params[0].t === 1 && auto.params[0].v === 1 && auto.params[1].t === 4 && auto.params[1].v === 0,
    JSON.stringify(auto.params));

  // R2-02 & R2-07 & R2-13: implicit-length delayed echo, circular echo warning, keep 0%.
  const echoImp = L.compile('melody: 1\ntempo: 60\nvoice tune: piano loose=0\nvoice shadow: harp loose=0\nscene "1"\n  tune: C4:1 D4 E4 F4\n  shadow: echo tune late 2 -12');
  check('implicit-length scene keeps full delayed echo',
    !echoImp.warnings.length && echoImp.scenes[0].end === 6 && echoImp.sounds.filter((s) => s.v === 1).length === 4,
    JSON.stringify(echoImp.sounds));
  const echoZero = L.compile('melody: 1\ntempo: 60\nvoice tune: piano loose=0\nvoice shadow: harp loose=0\nscene "1" length=6\n  tune: C4:1 D4 E4 F4\n  shadow: echo tune late 2 -12 keep 0%');
  check('echo keep 0% drops all echo notes', !echoZero.warnings.length && echoZero.sounds.filter((s) => s.v === 1).length === 0);
  const echoBadKeep = L.compile('melody: 1\ntempo: 60\nvoice tune: piano loose=0\nvoice shadow: harp loose=0\nscene "1" length=6\n  tune: C4:1\n  shadow: echo tune late 1 keep nope');
  check('echo keep with non-numeric value warns', echoBadKeep.warnings.some((w) => /keep/.test(w.msg)));
  const echoCycle = L.compile('melody: 1\ntempo: 60\nvoice a: piano\nvoice b: harp\nvoice low: cello\nscene "1" length=4\n  a: echo b late 1\n  b: echo a late 1\n  low: C3:4');
  check('circular echo dependencies warn for each unresolved voice',
    echoCycle.warnings.length === 2 && echoCycle.warnings.every((w) => /cycle|never resolves/.test(w.msg)),
    JSON.stringify(echoCycle.warnings));

  // R2-03 & R2-04: explicit null swap and false mute override embedded directives and round-trip.
  const embedded = 'melody: 1\ntempo: 60\nseed: 1\nvoice tune: piano loose=0\nvoice shadow: harp loose=0\nscene "1"\n  tune: { C4:1 | E4:1 }*4\n  shadow: C4:4\nvary: from 0:02 seed 999\nswap: tune flute\nmute: shadow\n';
  const orig = L.compile(embedded);
  const rewritten = L.writeTake(embedded, orig.take, '');
  const reopened = L.compile(rewritten);
  check('writeTake preserves merged embedded take directives', sig(orig) === sig(reopened) && rewritten.includes('vary: from 0:02') && rewritten.includes('swap: tune flute') && rewritten.includes('mute: shadow'));
  const undone = L.compile(embedded, { swap: { tune: null }, mute: { shadow: false } });
  check('explicit null swap and false mute override embedded take',
    undone.voices[0].inst === 'piano' && !undone.voices[1].muted && !undone.take.swap.tune && !undone.take.mute.shadow);
  const undoneSaved = L.writeTake(embedded, undone.take, '');
  check('writeTake drops undone swap/mute while keeping vary',
    undoneSaved.includes('vary: from 0:02') && !/^swap:/m.test(undoneSaved) && !/^mute:/m.test(undoneSaved));

  // R2-06: omitted optional group preserves elapsed time and sticky duration.
  const grpSrc = (seed) => `melody: 1\ntempo: 60\nseed: ${seed}\nvoice tune: piano loose=0\nscene "1"\n  tune: C4:2 { D4 E4 }?50 G4`;
  const g0 = L.compile(grpSrc(0)), g1 = L.compile(grpSrc(1));
  check('optional group keeps onset and duration whether played or omitted',
    g0.sounds.length === 2 && g1.sounds.length === 4 && g0.sounds[1].t === 6 && g1.sounds[3].t === 6 && g0.duration === g1.duration,
    JSON.stringify({ g0: g0.sounds.map((s) => s.t), g1: g1.sounds.map((s) => s.t) }));

  // R2-08: dynamics-only chance is detected by firstDifference.
  const dynSrc = 'melody: 1\ntempo: 60\nseed: 1\nvoice keys: piano loose=0\nscene "1"\n  keys: { p C4:1 | f C4:1 }';
  const dynA = L.compile(dynSrc), dynB = L.compile(dynSrc, { vary: [{ t: 0, seed: 2 }] });
  check('firstDifference detects dynamics-only variation', dynA.sounds[0].vel !== dynB.sounds[0].vel && L.firstDifference(dynA, dynB) === 0);

  // R2-09: future duration variation never retroactively changes earlier hairpin dynamics.
  const preSrc = 'melody: 1\ntempo: 60\nseed: 1\nvoice keys: piano loose=0\nscene "1"\n  keys: p < C4:1 C4 { D4:1 | D4:5 } f E4:1';
  const preA = L.compile(preSrc), preB = L.compile(preSrc, { vary: [{ t: 2, seed: 5 }] });
  check('prefix dynamics stay invariant when future choice shifts hairpin endpoint',
    preA.duration !== preB.duration && preA.sounds[1].vel === preB.sounds[1].vel &&
    JSON.stringify(preA.sounds[1].amp) === JSON.stringify(preB.sounds[1].amp) && L.firstDifference(preA, preB) === 2,
    JSON.stringify({ a: preA.sounds[1].vel, b: preB.sounds[1].vel, diff: L.firstDifference(preA, preB) }));

  // R2-14: voice identifier "constructor" compiles without throwing.
  const ctor = L.compile('melody: 1\nvoice constructor: piano sample=upright\nscene "1"\n  constructor: C4:1');
  check('voice named constructor compiles without error', !ctor.warnings.length && ctor.sounds.length === 1);

  // R2-05, R2-10, R2-11: deterministic Player scheduler checks.
  const had = { L: globalThis.MelodyLanguage, A: globalThis.MelodyAudio, C: globalThis.MelodyCompanion };
  globalThis.MelodyLanguage = L;
  const trace = [];
  globalThis.MelodyCompanion = class {
    constructor() { this.active = false; }
    detach() {} clear() {} reset() {} async attach() {}
  };
  globalThis.MelodyAudio = {
    prepare: async () => {},
    Engine: class {
      constructor(ctx, c) { this.c = c; this.out = { disconnect() {}, gain: { setTargetAtTime() {} } }; }
      settle() {} setMute() {} setMix() {}
      automate(p, when) { trace.push({ kind: 'auto', v: p.v, t: p.t, when }); }
      play(s, when) {
        const entry = { kind: 'play', t: s.t, when, stopped: false };
        trace.push(entry);
        return { end: when + s.d, stop() { entry.stopped = true; } };
      }
    },
  };
  try {
    require('../src/player.js');
    const P = globalThis.MelodyPlayer;
    const makePlayer = (c) => {
      const p = new P.Player();
      p.ctx = { currentTime: 0 };
      p.load(c, 0); p.build(); p.playing = true; p.dirty = false;
      p.startFrom(0, 0);
      return p;
    };
    // R2-01 scheduler order
    trace.length = 0;
    const pa = makePlayer(auto);
    pa.tick();
    pa.ctx.currentTime = 0.7; pa.tick();
    pa.ctx.currentTime = 3.7; pa.tick();
    const bowAuto = trace.find((x) => x.kind === 'auto' && x.v === 1);
    check('player schedules earlier voice automation on time', bowAuto && Math.abs(bowAuto.when - 1) < 1e-6, JSON.stringify(trace));

    // R2-05 replace does not drop near-future attack
    trace.length = 0;
    const repScore = L.compile('melody: 1\ntempo: 60\nvoice keys: piano loose=0\nscene "1" length=1\n  keys: C4:0.1 D4 E4 F4 G4');
    const pr = makePlayer(repScore);
    pr.tick();
    pr.ctx.currentTime = 0.085;
    pr.replace(repScore, null);
    pr.tick();
    const liveAt01 = trace.filter((x) => x.kind === 'play' && Math.abs(x.t - 0.1) < 1e-6 && !x.stopped);
    check('player replace preserves near-future attack without dropping', liveAt01.length === 1, JSON.stringify(trace));

    // R2-10 setLoop does not duplicate queued attack
    trace.length = 0;
    const loopScore = L.compile('melody: 1\ntempo: 60\nvoice keys: piano loose=0\nscene "1" length=4s stay\n  keys: C4:3.9s D4:0.1s\nscene "2"\n  keys: E4:1s');
    const pl = makePlayer(loopScore);
    pl.ctx.currentTime = 3.885; pl.tick();
    pl.setLoop(0, 4); pl.tick();
    const liveAt39 = trace.filter((x) => x.kind === 'play' && Math.abs(x.t - 3.9) < 1e-6 && !x.stopped);
    const liveAt40 = trace.filter((x) => x.kind === 'play' && Math.abs(x.t - 4.0) < 1e-6 && !x.stopped);
    check('player setLoop avoids duplicate queued attack and cancels scene 2', liveAt39.length === 1 && liveAt40.length === 0, JSON.stringify(trace));

    // R2-11 open score has finite player horizon and clamps seek
    const openScore = L.compile('melody: 1\ntempo: 60\nvoice tune: piano loose=0\nscene "1" open\n  tune: { C4:2 D4 }*loop');
    const po = makePlayer(openScore);
    po.seek(3601);
    check('player gives open score a finite compiled horizon and clamps seek',
      po.end === 3603.5 && po.now() === 3600,
      JSON.stringify({ end: po.end, now: po.now() }));
  } finally {
    globalThis.MelodyLanguage = had.L;
    globalThis.MelodyAudio = had.A;
    globalThis.MelodyCompanion = had.C;
  }
}

// picture: the composer's own drawing, kept in the score. Only shapes, colours and times; nothing that runs.
{
  const head = ['melody: 1', 'title: Drawn', 'tempo: 60'];
  const music = ['voice keys: piano sample=upright loose=0', 'voice bow: violin sample=solo loose=0',
    'scene "1" lead=keys', '  keys: D5:1 B4 D5 B4', '  bow: _:4', 'scene "2" lead=bow', '  bow: ( E4:1 G4 ) E4 G4'];
  const withPicture = (...lines) => L.compile([...head, 'picture:', ...lines.map((l) => '  ' + l), ...music].join('\n'));
  const plain = L.compile([...head, ...music].join('\n'));
  const drawn = withPicture('sky #17233f #3c4a6b #d08b63', 'sky #000 #fff from=scene2 fade=2  // night', '# a comment', 'ridge lead base=560 height=18 fill=#234/#89a',
    'ridge bow base=560 down', 'notes keys light #ffe2b0 on=ridge', 'path 0 560 "M0 0 L10 -20 Z" at=scene2+1 swing=keys:25', 'circle 1200 300 40 fill=#fff>#f00 alpha=0>1 over=2',
    'water 560 mirror=0.7', 'stars 80 to=scene2', 'rect 0 0 10 10 at=0:01..0:06 many=5', 'view speed=40 whole=end-2 over=2');
  check('a picture reads without warnings', !drawn.warnings.length && drawn.picture.items.length === 11, JSON.stringify(drawn.warnings));
  const strip = (c) => JSON.stringify(c.sounds.map(({ line, ...x }) => x));
  check('a picture never changes the music', strip(plain) === strip(drawn) && plain.duration === drawn.duration && plain.picture === null);
  const by = (k) => drawn.picture.items.filter((i) => i.kind === k);
  check('picture times follow the scenes', by('sky')[1].from === 4 && by('path')[0].at === 5 && by('view')[0].whole === drawn.duration - 2);
  const says = (line, re) => { const c = withPicture('sky #000', line); return c.warnings.length === 1 && c.warnings[0].line === 6 && re.test(c.warnings[0].msg) || JSON.stringify(c.warnings); };
  for (const [name, line, re] of [
    ['an unknown thing', 'banana 3', /can't draw "banana"/], ['a missing number', 'circle 1 2', /circle wants 3 numbers/],
    ['an unknown setting', 'rect 0 0 5 5 zoom=2', /don't know "zoom="/], ['an unknown voice', 'ridge tuba', /no voice "tuba"/],
    ['a scene that is not there', 'circle 1 2 3 from=scene9', /no scene 9/], ['a bad colour', 'circle 1 2 3 fill=red', /wants a colour/], ['a note that is not one', 'circle 1 2 3 only=H', /should name notes/],
    ['a path that is not a path', 'path 0 0 "javascript:alert(1)"', /like the d="" of an SVG path/],
    ['a link in a note shape', 'notes keys "url(https://example.com/x.svg)"', /like the d="" of an SVG path/],
  ]) { const r = says(line, re); check('picture: ' + name + ' is pointed to by line', r === true, r); }
  {
    const { Painter } = require('../src/picture.js');
    const c = L.compile('melody: 1\ntempo: 60\npicture:\n  circle 1 2 3 pulse=a only=F#\n  circle 1 2 3 pulse=a only=F#4,A4\n  circle 1 2 3 pulse=a\nvoice a: violin sample=solo\nscene "x"\n  a: ( F#4:1 A4:2 ) F#5:1\n');
    const on = new Painter(c).items.map((i) => i.pulse.on.map((o) => o.m + '@' + Math.round(o.t) + '+' + Math.round(o.d)).join(' '));
    check('only= follows one pitch, in a slur too, for as long as it sounds', !c.warnings.length && on[0].startsWith('66@0+1 78@3') && on[1] === '66@0+1 69@1+2' && on[2].split(' ').length === 3, JSON.stringify(on));
  }
  const many = withPicture('sky #000', ...Array.from({ length: 12 }, () => 'circle 1 2 3 many=400'));
  check('a picture has a limit', many.warnings.some((w) => /more than 2400/.test(w.msg)) && many.picture.items.length < 9);
  check('a comment in a picture is not a colour', withPicture('sky #123 #456 # dawn', 'circle 1 2 3 fill=#fff // sun').warnings.length === 0);

  // Draw it without a browser, and check that the drawing follows the notes.
  let calls = {};
  const ctx = new Proxy({}, {
    get: (o, k) => (k in o ? o[k] : /^create.*Gradient$/.test(k) ? () => ({ addColorStop() {} }) : (...a) => { (calls[k] = calls[k] || []).push(a); }),
    set: (o, k, v) => { o[k] = v; return true; },
  });
  const stub = () => ({ width: 1600, height: 900, clientWidth: 1600, clientHeight: 900, getContext: () => ctx });
  const had = { document: globalThis.document, Path2D: globalThis.Path2D };
  globalThis.document = { createElement: stub };
  globalThis.Path2D = class { constructor(d) { this.d = d; } };
  try {
    const { Painter, measure } = require('../src/picture.js');
    const p = new Painter(drawn);
    let threw = '';
    const cv = stub();
    try { for (const [w, h] of [[1600, 900], [390, 844], [2560, 700]]) for (const t of [0, 0.5, 3.9, 4.2, 6, 7.9, 30]) p.draw(cv, ctx, w, h, t); } catch (e) { threw = e.stack; }
    check('a picture draws at every size and moment without an error', !threw, threw);
    check('a picture draws its paths, land and water', calls.fill.length > 40 && calls.lineTo.length > 1000 && calls.drawImage.length > 100);
    p.draw(cv, ctx, 1600, 900, 0);
    const up = p.items.find((i) => i.kind === 'ridge' && !i.down), down = p.items.find((i) => i.down);
    check('the land rises when a note sounds, not before', p.rise(up, 1, 0.99) < p.rise(up, 1, 1.9) - 5 && p.rise(up, 3, 0.5) === 0);
    check('a higher note makes a higher peak, and a lower one a deeper reflection', p.rise(up, 2, 9) > p.rise(up, 1, 9) && p.rise(down, 4, 9) > p.rise(down, 5, 9));
    const wave = p.items.find((i) => i.swing).swing;
    check('a swing changes sides with every note', p.swingAt(wave, 0.6) > 0.9 && p.swingAt(wave, 1.6) < -0.9 && p.swingAt(wave, 2.6) > 0.9);
    p.place(100);
    check('at the end the whole piece fits in the frame', p.landX(0) >= 0 && p.landX(drawn.duration) <= 1600 && p.landX(drawn.duration) - p.landX(0) > 1200);
    check('it knows a bright sky from a dark one', new Painter(withPicture('sky #fff #eee')).bright(0) && !new Painter(withPicture('sky #012')).bright(0));
    const m = measure('M10 10 l20 0 v30 h-20 z');
    check('a path is measured, relative steps included', m.x0 === 10 && m.x1 === 30 && m.y1 === 40 && m.len > 95 && m.len < 125, JSON.stringify(m));
  } finally { Object.assign(globalThis, had); }

  // The public form of a score keeps the drawing and drops the comments in it.
  const { arrangement } = await import('./program.mjs');
  const pub = arrangement([...head, 'story: |', '  PRIVATE', 'picture:', '  # for PRIVATE', '  sky #123 #456 # PRIVATE', '  circle 1 2 3 fill=#fff // PRIVATE', '', ...music].join('\n'));
  check('the public form keeps the picture and drops its comments', !/PRIVATE/.test(pub) && /  sky #123 #456\n  circle 1 2 3 fill=#fff\n/.test(pub), pub);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
