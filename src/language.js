/* Melody of Life · the score language
 *
 * Turns the text of a .mld file into a timeline of sounds.
 * Pure: no DOM, no audio. The same text, take and seed always compile
 * to the same timeline, note for note. That is what lets you go back.
 */
(function (root) {
'use strict';

const LANGUAGE_VERSION = 1;
const HORIZON = 3600;          // seconds compiled for a piece that never ends
const MAX_ATOMS = 150000;      // per part, a guard against runaway loops

/* ---------------------------------------------------------------- utils */

function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
function hash(...parts) { return fnv(parts.join('\u241f')); }
function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const round = (x, n = 4) => Math.round(x * 10 ** n) / 10 ** n;

/* ---------------------------------------------------------- instruments */

// fam: how a line is played. bowed/sung/blown voices bind slurred notes into one
// breath; struck voices ring and decay; held voices swell; ambient is a place.
const INSTRUMENTS = {
  piano:      { fam: 'struck', lo: 21, hi: 108, color: '#d6e4ff', about: 'a grand piano, close and warm' },
  fortepiano: { fam: 'struck', lo: 21, hi: 108, color: '#f3d7ad', about: 'an 18th-century wooden fortepiano: crisp escapement, fast singing decay, clean knee-lever damping' },
  organ:      { fam: 'held',   lo: 24, hi: 103, color: '#e6c38d', about: 'a steady pipe organ: Gedackt wood flute to Principal plenum via bright=' },
  violin:     { fam: 'bowed',  lo: 55, hi: 100, color: '#ffc994', about: 'a solo violin: bow, vibrato, the way a note is held' },
  viola:   { fam: 'bowed',  lo: 48, hi: 88,  color: '#f4b48a', about: 'a darker violin' },
  cello:   { fam: 'bowed',  lo: 36, hi: 76,  color: '#e89a72', about: 'a solo cello' },
  hum:     { fam: 'sung',   lo: 45, hi: 79,  color: '#ffb0c8', about: 'someone humming; vowel=mm|oo|ah' },
  flute:   { fam: 'blown',  lo: 60, hi: 96,  color: '#d2f1ff', about: 'a breathy wooden flute' },
  clarinet: { fam: 'blown', lo: 50, hi: 91, color: '#a1cec0', about: 'a dark hollow single reed, opening to a ringing clarion' },
  flugel:   { fam: 'blown', lo: 54, hi: 84, color: '#ffab72', about: 'round flugelhorn with a soft lip attack and a burnished swell' },
  nylon:    { fam: 'struck', lo: 40, hi: 88, color: '#e6a884', about: 'fingerstyle nylon guitar, plucked from neck to bridge via bright=' },
  marimba:  { fam: 'struck', lo: 36, hi: 96, color: '#edcf77', about: 'tuned wooden bars with resonators, soft to hard mallets via bright=' },
  glass:   { fam: 'struck', lo: 60, hi: 108, color: '#9becff', about: 'struck glass, a tap of light' },
  bell:    { fam: 'struck', lo: 48, hi: 100, color: '#fff0a8', about: 'a small bell, long ring' },
  harp:    { fam: 'struck', lo: 28, hi: 103, color: '#c4ffd6', about: 'plucked strings' },
  keys:    { fam: 'struck', lo: 28, hi: 100, color: '#ffd77a', about: 'a soft electric piano' },
  bass:    { fam: 'struck', lo: 28, hi: 60,  color: '#b892ff', about: 'an upright bass, plucked' },
  kit:     { fam: 'struck', lo: 24, hi: 96, color: '#ffaf7d', about: 'kick, handclap and shaker' },
  tick:    { fam: 'struck', lo: 36, hi: 108, color: '#e4e4ff', about: 'a small dry tap, a click, a key being pressed' },
  pad:     { fam: 'held',   lo: 24, hi: 96,  color: '#86a9ff', about: 'a soft synthetic haze' },
  strings: { fam: 'held',   lo: 28, hi: 96,  color: '#ffbfa3', about: 'a quiet string section' },
  horn:    { fam: 'blown',  lo: 36, hi: 79,  color: '#ffc27a', about: 'a French horn, round and far; brassy when loud' },
  cymbal:  { fam: 'struck', lo: 0, hi: 127, color: '#ffeec2', about: 'a cymbal: a held note swells into its end, an accent is a crash; pitch is ignored' },
  drum:    { fam: 'struck', lo: 0, hi: 127, color: '#c98f6a', about: 'a great bass drum; pitch is ignored' },
  room:    { fam: 'ambient', lo: 0, hi: 127, color: '#ffe2b8', about: 'people talking in a room; pitch is ignored' },
};
const ALIASES = {
  'grand': 'piano', 'grand-piano': 'piano', 'stein': 'fortepiano', 'pianoforte': 'fortepiano', 'clavier': 'fortepiano',
  'pipe-organ': 'organ', 'church-organ': 'organ', 'positiv': 'organ', 'fiddle': 'violin', 'violoncello': 'cello',
  'voice': 'hum', 'humming': 'hum', 'singer': 'hum', 'vocal': 'hum',
  'celesta': 'glass', 'musicbox': 'glass', 'music-box': 'glass', 'glockenspiel': 'glass',
  'nylon-guitar': 'nylon', 'classical-guitar': 'nylon', 'flugelhorn': 'flugel',
  'chime': 'bell', 'chimes': 'bell', 'guitar': 'harp', 'pluck': 'harp',
  'epiano': 'keys', 'e-piano': 'keys', 'rhodes': 'keys', 'electric-piano': 'keys',
  'upright': 'bass', 'contrabass': 'bass', 'double-bass': 'bass',
  'click': 'tick', 'tap': 'tick', 'typing': 'tick',
  'synth': 'pad', 'haze': 'pad', 'ensemble': 'strings', 'section': 'strings',
  'ambience': 'room', 'crowd': 'room', 'murmur': 'room', 'chatter': 'room', 'bar': 'room',
};
function instName(s) {
  if (!s) return null;
  s = String(s).toLowerCase().trim();
  if (INSTRUMENTS[s]) return s;
  return ALIASES[s] || null;
}
const CONTINUOUS = { bowed: true, sung: true, blown: true };

/* ---------------------------------------------------------------- pitch */

const LETTER = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const NOTE_RE = /^([A-Ga-g])(##|#|bb|b|♯|♭)?(-?\d)?([+-]\d+(?:\.\d+)?c)?/i;
function noteCore(word) {
  const m = NOTE_RE.exec(word);
  if (!m) return null;
  // A lone lowercase letter followed by letters is a word, not a note (e.g. "echo", "bell").
  const after = word.slice(m[0].length);
  if (!m[3] && !m[4] && /^[a-z]/i.test(after)) return null;
  let pc = LETTER[m[1].toLowerCase()];
  const acc = m[2] || '';
  if (acc === '#' || acc === '♯') pc += 1; else if (acc === '##') pc += 2;
  else if (acc === 'b' || acc === '♭') pc -= 1; else if (acc === 'bb') pc -= 2;
  const cents = m[4] ? clamp(parseFloat(m[4]), -200, 200) : 0;
  return { pc, oct: m[3] != null ? parseInt(m[3], 10) : null, cents, len: m[0].length };
}
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
function midiName(m) { m = Math.round(m); return NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1); }

const MODES = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10],
  'harmonic-minor': [0, 2, 3, 5, 7, 8, 11], 'melodic-minor': [0, 2, 3, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10], phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10], locrian: [0, 1, 3, 5, 6, 8, 10],
  pentatonic: [0, 2, 4, 7, 9], 'minor-pentatonic': [0, 3, 5, 7, 10],
  blues: [0, 3, 5, 6, 7, 10], 'whole-tone': [0, 2, 4, 6, 8, 10],
  chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
};
const MODE_ALIAS = {
  '': 'major', maj: 'major', ionian: 'major', m: 'minor', min: 'minor', aeolian: 'minor',
  'natural-minor': 'minor', 'harmonic': 'harmonic-minor', 'melodic': 'melodic-minor',
  'major-pentatonic': 'pentatonic', penta: 'pentatonic', 'minor-penta': 'minor-pentatonic',
  wholetone: 'whole-tone',
};
function parseKey(s) {
  if (!s) return null;
  const t = String(s).trim().replace(/^"|"$/g, '').replace(/[_]/g, ' ');
  const m = /^([A-Ga-g])(#|b|♯|♭)?\s*-?\s*(.*)$/.exec(t);
  if (!m) return null;
  let pc = LETTER[m[1].toLowerCase()];
  if (m[2] === '#' || m[2] === '♯') pc += 1; else if (m[2] === 'b' || m[2] === '♭') pc -= 1;
  let mode = m[3].trim().toLowerCase().replace(/\s+/g, '-');
  if (MODE_ALIAS[mode] != null) mode = MODE_ALIAS[mode];
  if (!MODES[mode]) return null;
  pc = ((pc % 12) + 12) % 12;
  return { tonic: pc, mode, scale: MODES[mode], name: NAMES[pc] + ' ' + mode };
}
function degreeOf(midi, key) {
  const rel = midi - key.tonic;
  const oct = Math.floor(rel / 12);
  const pc = rel - oct * 12;
  let i = 0;
  while (i + 1 < key.scale.length && key.scale[i + 1] <= pc) i++;
  return { deg: oct * key.scale.length + i, off: pc - key.scale[i] };
}
function midiOfDegree(deg, key, off = 0) {
  const n = key.scale.length;
  const oct = Math.floor(deg / n);
  const i = deg - oct * n;
  return key.tonic + oct * 12 + key.scale[i] + off;
}
function shiftDiatonic(midi, steps, key) {
  const d = degreeOf(midi, key);
  return midiOfDegree(d.deg + steps, key, d.off);
}
function snapToKey(midi, key) {
  const d = degreeOf(midi, key);
  return d.off === 0 ? midi : midiOfDegree(d.deg, key);
}

/* ------------------------------------------------------------ durations */

function parseDur(s) {
  if (s == null) return null;
  s = String(s).trim().toLowerCase();
  let secs = false;
  if (s.endsWith('s')) { secs = true; s = s.slice(0, -1); }
  if (!s) return null;
  let total = 0;
  for (const part of s.split('+')) {
    let m;
    if ((m = /^(\d*\.?\d+)$/.exec(part))) total += parseFloat(m[1]);
    else if ((m = /^(\d+)\/(\d+)$/.exec(part))) { const b = parseInt(m[2], 10); if (!b) return null; total += parseInt(m[1], 10) / b; }
    else return null;
  }
  if (!(total > 0) || !isFinite(total)) return null;
  return secs ? { secs: total } : { beats: total };
}
function parseClock(s) {
  // "2:14.35", "134.35", "134.35s"
  if (s == null) return null;
  s = String(s).trim().replace(/s$/, '');
  let m;
  if ((m = /^(\d+):(\d+(?:\.\d+)?)$/.exec(s))) return parseInt(m[1], 10) * 60 + parseFloat(m[2]);
  if ((m = /^(\d+(?:\.\d+)?)$/.exec(s))) return parseFloat(m[1]);
  return null;
}
function clock(t, ms = false) {
  if (!isFinite(t)) return '∞';
  t = Math.max(0, t);
  if (ms) {
    const cs = Math.round(t * 100);
    const m = Math.floor(cs / 6000);
    const s = (cs - m * 6000) / 100;
    return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2);
  }
  const m = Math.floor(t / 60);
  return m + ':' + String(Math.floor(t - m * 60)).padStart(2, '0');
}

/* ------------------------------------------------------------- dynamics */

const DYN = { ppp: 0.1, pp: 0.18, p: 0.29, mp: 0.42, mf: 0.56, f: 0.7, ff: 0.84, fff: 0.97 };
const DYN_STEP = 0.135;
const SHAPE_WORDS = new Set(['still', 'bloom', 'wide', 'swell', 'fade', 'grow', 'sigh', 'breathe', 'cut']);

/* ---------------------------------------------------------- the tokenizer */

const TERM = '{}[]"“”|,<>()';
function matchClose(text, i, open, close) {
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    if (text[j] === open) depth++;
    else if (text[j] === close) { depth--; if (depth === 0) return j; }
  }
  return -1;
}
function readTail(text, i) {
  let j = i;
  while (j < text.length && !/\s/.test(text[j]) && !'{}[]"“”|<>()'.includes(text[j])) {
    if (text[j] === ',') break;
    j++;
  }
  return j;
}
function tokenize(text, line, warn) {
  const out = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '"' || c === '“' || c === '”') {
      let j = i + 1;
      while (j < n && text[j] !== '"' && text[j] !== '”' && text[j] !== '“') j++;
      out.push({ kind: 'str', s: text.slice(i + 1, j), line });
      i = j + 1;
      continue;
    }
    if (c === '[') {
      let j = matchClose(text, i, '[', ']');
      if (j < 0) { warn(line, 'a chord "[" is never closed'); j = n; }
      const inner = text.slice(i + 1, j);
      let k = readTail(text, j + 1);
      let tail = text.slice(j + 1, k), args = null;
      if (text[k] === '(' && j < n) {
        const e = matchClose(text, k, '(', ')');
        if (e < 0) { warn(line, `"[${inner}]${tail}(" is never closed`); args = text.slice(k + 1); k = n; }
        else {
          args = text.slice(k + 1, e);
          const k2 = readTail(text, e + 1);
          tail += text.slice(e + 1, k2);
          k = k2;
        }
      }
      out.push({ kind: 'chord', inner, tail, args, line });
      i = k;
      continue;
    }
    if (c === '}') {
      const k = readTail(text, i + 1);
      out.push({ kind: 'punct', s: '}', tail: text.slice(i + 1, k), line });
      i = k;
      continue;
    }
    if (c === ',') {
      let j = i;
      while (j < n && (text[j] === ',' || (text[j] === ' ' && text[j + 1] === ','))) j++;
      const count = text.slice(i, j).replace(/ /g, '').length;
      out.push({ kind: 'punct', s: ',', count, line });
      i = j;
      continue;
    }
    if (c === '|') {
      let j = i; while (j < n && (text[j] === '|' || text[j] === ':')) j++;
      out.push({ kind: 'punct', s: '|', line });
      i = j;
      continue;
    }
    if ('{()<>'.includes(c)) { out.push({ kind: 'punct', s: c, line }); i++; continue; }
    if (c === ']') { warn(line, 'a stray "]"'); i++; continue; }
    // a word, perhaps with attached (args) and a tail
    let j = i;
    while (j < n && !/\s/.test(text[j]) && !TERM.includes(text[j])) j++;
    let word = text.slice(i, j);
    let args = null;
    if (text[j] === '(' && word.length) {
      const k = matchClose(text, j, '(', ')');
      if (k < 0) { warn(line, `"${word}(" is never closed`); args = text.slice(j + 1); j = n; }
      else {
        args = text.slice(j + 1, k);
        const k2 = readTail(text, k + 1);
        word += text.slice(k + 1, k2);
        j = k2;
      }
    }
    out.push({ kind: 'word', s: word, args, line });
    i = j;
  }
  return out;
}

/* ----------------------------------------------------------- the parser */

function parseTail(s, line, warn, what) {
  const t = { dur: null, art: {}, maybe: null, repeat: null };
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (c === ':') {
      let j = i + 1;
      while (j < s.length && /[\d./+s]/i.test(s[j])) j++;
      let ok = false;
      for (let k = j; k > i + 1; k--) {
        const d = parseDur(s.slice(i + 1, k));
        if (d) { t.dur = d; i = k; ok = true; break; }
      }
      if (!ok) { warn(line, `"${what}": cannot read the duration after ":"`); i = j; }
      continue;
    }
    if (c === "'") { t.art.short = true; i++; continue; }
    if (c === '!') { t.art.accent = true; i++; continue; }
    if (c === '~') { t.art.glide = true; i++; continue; }
    if (c === '-' || c === '_') { t.art.tenuto = true; i++; continue; }
    if (c === '^') { t.art.fermata = true; i++; continue; }
    if (c === '/') { t.art.roll = true; i++; continue; }
    if (c === '.') { t.art.short = true; i++; continue; }
    if (c === '?') {
      let j = i + 1;
      while (j < s.length && /[\d.]/.test(s[j])) j++;
      let p = 0.5;
      if (j > i + 1) {
        const v = parseFloat(s.slice(i + 1, j));
        p = (s.slice(i + 1, j).includes('.') && v <= 1) ? v : v / 100;
      }
      if (s[j] === '%') j++;
      t.maybe = clamp(p, 0, 1);
      i = j;
      continue;
    }
    if (c === '*' || c === 'x' || c === '×') {
      const rest = s.slice(i + 1);
      let m;
      if ((m = /^(loop|forever)/i.exec(rest))) { t.repeat = 'loop'; i += 1 + m[0].length; continue; }
      if ((m = /^(\d+)/.exec(rest))) { t.repeat = Math.max(1, parseInt(m[1], 10)); i += 1 + m[0].length; continue; }
    }
    warn(line, `"${what}": I don't know what "${s.slice(i)}" means here`);
    break;
  }
  return t;
}

function parseShape(args, line, warn) {
  // "p<f>pp", "pp < mf > p, bloom", "swell", "still"
  const shape = { levels: [], words: {} };
  const parts = args.replace(/[<>,]/g, ' ').split(/\s+/).filter(Boolean);
  for (const w of parts) {
    const lw = w.toLowerCase();
    if (DYN[lw] != null) shape.levels.push(DYN[lw]);
    else if (SHAPE_WORDS.has(lw)) shape.words[lw] = true;
    else if (/^vib=?/.test(lw)) { const v = parseFloat(lw.replace(/^vib=?/, '')); if (isFinite(v)) shape.vib = v; }
    else warn(line, `in a note's shape, "${w}" is not a dynamic (pp..ff) or one of: ${[...SHAPE_WORDS].join(', ')}`);
  }
  return shape;
}

function parseTransforms(args, line, warn) {
  const tr = { transpose: 0, scale: 1, repeat: null, first: null, last: null, rev: false, vary: 0, shift: 0, dyn: null, oct: 0, mirror: null };
  // mirror is a list of axes, applied in order: turning twice brings a map back the way it was
  if (!args) return tr;
  for (let item of args.split(',')) {
    item = item.trim().toLowerCase();
    if (!item) continue;
    let m;
    if ((m = /^([+-]\d+)\s*(oct|octave|octaves)$/.exec(item))) tr.transpose += 12 * parseInt(m[1], 10);
    else if ((m = /^([+-]\d+)\s*(st|semitones?)?$/.exec(item))) tr.transpose += parseInt(m[1], 10);
    else if ((m = /^(slow|slower)\s*(\S+)?$/.exec(item))) { const d = parseDur(m[2] || '2'); tr.scale *= d && d.beats ? d.beats : 2; }
    else if ((m = /^(fast|faster|quick)\s*(\S+)?$/.exec(item))) { const d = parseDur(m[2] || '2'); tr.scale /= d && d.beats ? d.beats : 2; }
    else if ((m = /^(?:x|×|\*)\s*(\d+)$/.exec(item)) || (m = /^(\d+)\s*(?:x|times)$/.exec(item))) tr.repeat = parseInt(m[1], 10);
    else if ((m = /^first\s+(\d+)$/.exec(item))) tr.first = parseInt(m[1], 10);
    else if ((m = /^last\s+(\d+)$/.exec(item))) tr.last = parseInt(m[1], 10);
    else if (/^(rev|reverse|backwards|retrograde)$/.test(item)) tr.rev = true;
    else if ((m = /^(mirror|invert|inversion|upside-?down|turn|turned|rotate)(?:\s+(\S+))?(?:\s+(\S+))?$/.exec(item))) {
      // mirror: upside down in the key, around a pitch (or the river between two). turn: a map turned round
      // on the table, upside down and backwards at once. With no pitch, it turns around its own middle.
      const axis = [];
      for (const w of [m[2], m[3]].filter(Boolean)) {
        const n = noteCore(w);
        if (n && n.oct != null && n.len === w.length) axis.push(n.pc + 12 * (n.oct + 1));
        else warn(line, `${m[1]}: "${w}" is not a pitch with its octave, like F#4`);
      }
      (tr.mirror = tr.mirror || []).push(axis);
      if (/^(turn|turned|rotate)$/.test(m[1])) tr.rev = !tr.rev;
    }
    else if ((m = /^vary\s*(\S+)?$/.exec(item))) { let v = m[1] ? parseFloat(m[1]) : 0.3; if (v > 1) v /= 100; tr.vary = clamp(v, 0, 1); }
    else if ((m = /^(shift|steps?)\s*([+-]?\d+)$/.exec(item))) tr.shift += parseInt(m[2], 10);
    else if (DYN[item] != null) tr.dyn = DYN[item];
    else warn(line, `I don't know the transformation "${item}"`);
  }
  return tr;
}

function parseItems(tokens, phrases, warn, rejected) {
  let pos = 0;
  function seq(until) {
    // returns { options: [items...] } where options splits on "|" only inside {}
    const options = [[]];
    while (pos < tokens.length) {
      const tk = tokens[pos];
      if (tk.kind === 'punct' && tk.s === until) return { options, closer: tk };
      pos++;
      const cur = options[options.length - 1];
      if (tk.kind === 'punct') {
        switch (tk.s) {
          case '|': if (until === '}') options.push([]); break;
          case ',': cur.push({ type: 'breath', count: tk.count, line: tk.line }); break;
          case '<': cur.push({ type: 'hairpin', dir: 1, line: tk.line }); break;
          case '>': cur.push({ type: 'hairpin', dir: -1, line: tk.line }); break;
          case '(': {
            const r = seq(')');
            if (!r.closer) warn(tk.line, 'a slur "(" is never closed');
            else pos++;
            cur.push({ type: 'slur', items: r.options.flat(), line: tk.line });
            break;
          }
          case '{': {
            const r = seq('}');
            let tail = { repeat: null, maybe: null };
            if (!r.closer) warn(tk.line, 'a group "{" is never closed');
            else { pos++; if (r.closer.tail) tail = parseTail(r.closer.tail, tk.line, warn, '}' + r.closer.tail); }
            cur.push({ type: 'group', options: r.options.filter((o) => o.length), repeat: tail.repeat, maybe: tail.maybe, line: tk.line });
            break;
          }
          case ')': warn(tk.line, 'a stray ")"'); break;
          case '}': warn(tk.line, 'a stray "}"'); break;
        }
        continue;
      }
      if (tk.kind === 'str') { cur.push({ type: 'margin', text: tk.s.trim(), line: tk.line }); continue; }
      if (tk.kind === 'chord') {
        const midis = [];
        let lastOct = 4;
        for (const w of tk.inner.split(/\s+/).filter(Boolean)) {
          const nc = noteCore(w);
          if (!nc) { warn(tk.line, `"${w}" in a chord is not a note`); continue; }
          if (nc.oct != null) lastOct = nc.oct;
          midis.push(nc.pc + 12 * ((nc.oct != null ? nc.oct : lastOct) + 1) + (nc.cents || 0) / 100);
        }
        const tail = parseTail(tk.tail || '', tk.line, warn, '[' + tk.inner + ']' + (tk.tail || ''));
        if (midis.length) cur.push({ type: 'chord', midis, dur: tail.dur, art: tail.art, maybe: tail.maybe, shape: tk.args != null ? parseShape(tk.args, tk.line, warn) : undefined, line: tk.line });
        continue;
      }
      // words
      const w = tk.s;
      const lw = w.toLowerCase();
      if (!w) continue;
      if (DYN[lw] != null) { cur.push({ type: 'dyn', level: DYN[lw], line: tk.line }); continue; }
      if (w[0] === '_' || /^rest(\b|:)/i.test(w)) {
        const tail = parseTail(w.replace(/^(_|rest)/i, ''), tk.line, warn, w);
        cur.push({ type: 'rest', dur: tail.dur, line: tk.line });
        continue;
      }
      const base = (/^[a-z][\w-]*/i.exec(w) || [''])[0].toLowerCase();
      if (rejected && rejected.has(base) && !(noteCore(base) && noteCore(base).len === base.length)) continue; // already explained where it was defined
      const nc = noteCore(w);
      if (nc) {
        const tail = parseTail(w.slice(nc.len), tk.line, warn, w);
        const note = { type: 'note', pc: nc.pc, oct: nc.oct, cents: nc.cents || 0, dur: tail.dur, art: tail.art, maybe: tail.maybe, line: tk.line };
        if (tk.args != null) note.shape = parseShape(tk.args, tk.line, warn);
        cur.push(note);
        if (tail.repeat) warn(tk.line, `"${w}": repeat a single note by writing it again, or put it in { }*N`);
        continue;
      }
      let m;
      if ((m = /^([a-z][\w-]*)=(.*)$/i.exec(w))) {
        let value = m[2];
        let ramp = null;
        const rm = /^(.*?)~([\d./+]+s?)$/.exec(value);
        if (rm) { value = rm[1]; ramp = parseDur(rm[2]); }
        cur.push({ type: 'cmd', name: m[1].toLowerCase(), value, ramp, line: tk.line });
        continue;
      }
      if (/^(ped|pedal|pedal-down)$/.test(lw)) { cur.push({ type: 'ped', on: true, line: tk.line }); continue; }
      if (/^(unped|noped|pedal-up|ped-up|ped\*)$/.test(lw)) { cur.push({ type: 'ped', on: false, line: tk.line }); continue; }
      if (/^wander/.test(lw)) {
        const tail = parseTail(w.slice(6), tk.line, warn, w);
        cur.push({ type: 'wander', args: tk.args || '', repeat: tail.repeat, maybe: tail.maybe, line: tk.line });
        continue;
      }
      if (/^[:.]+$/.test(w)) continue; // repeat signs and stray dots read as bar lines
      // phrase reference
      const rm = /^([A-Za-z][\w-]*)(.*)$/.exec(w);
      if (rm && phrases[rm[1].toLowerCase()]) {
        const tail = parseTail(rm[2], tk.line, warn, w);
        const tr = parseTransforms(tk.args, tk.line, warn);
        cur.push({ type: 'ref', name: rm[1].toLowerCase(), tr, repeat: tail.repeat || tr.repeat, maybe: tail.maybe, line: tk.line });
        continue;
      }
      warn(tk.line, `I don't know "${w}". Is it a phrase that was never defined?`);
    }
    return { options, closer: null };
  }
  const r = seq(null);
  return r.options.flat();
}

/* ---------------------------------------------------- reading the file */

// Cent deviations from 12-tone equal temperament by pitch class (C..B), anchored at A=0.
const TEMPERAMENTS = {
  equal:        [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  vallotti:     [5.865, 0, 1.955, 3.91, -1.955, 7.82, -1.955, 3.91, 1.955, 0, 5.865, -3.91],
  werckmeister: [11.73, 1.955, 3.91, 5.865, 1.955, 9.775, 0, 7.82, 3.91, 0, 7.82, 3.91],
  meantone:     [10.265, -13.686, 3.422, 20.529, -3.422, 13.686, -10.265, 6.843, -17.108, 0, 17.108, -6.843],
};

const HEADER_KEYS = new Set(['melody', 'title', 'subtitle', 'by', 'date', 'story', 'notes', 'wish', 'tempo', 'key', 'seed',
  'room', 'look', 'world', 'picture', 'tuning', 'temperament', 'players', 'wait', 'vary', 'swap', 'mute', 'moment', 'about', 'for', 'language', 'instrument']);
// Where the music is drawn. A world is a whole way of drawing, not a colour: the look tints it.
const WORLDS = ['night', 'paper', 'water', 'lights'];
const BLOCK_KEYS = new Set(['story', 'notes', 'wish', 'about', 'picture']);
const RESERVED = new Set([...HEADER_KEYS, 'voice', 'phrase', 'scene', 'echo']);

function stripComment(line) {
  // "#" starts a comment only at the start of a token, "//" anywhere outside quotes.
  let inStr = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inStr = !inStr;
    if (inStr) continue;
    if (c === '#' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
    if (c === '/' && line[i + 1] === '/' && (i === 0 || /\s/.test(line[i - 1]))) return line.slice(0, i);
  }
  return line;
}

function parseOptions(str, line, warn) {
  // key=value pairs, quoted values allowed; also bare flags
  const opts = {};
  const re = /([a-z][\w-]*)\s*=\s*("[^"]*"|\S+)|([a-z][\w-]*)/gi;
  let m;
  while ((m = re.exec(str))) {
    if (m[1]) opts[m[1].toLowerCase()] = m[2].replace(/^"|"$/g, '');
    else opts[m[3].toLowerCase()] = true;
  }
  return opts;
}

function readFile(text, warn) {
  const lines = String(text).replace(/\r\n?/g, '\n').split('\n');
  const doc = {
    header: {},
    voices: [],
    voiceByName: Object.create(null),
    phrases: Object.create(null),
    rejected: new Set(),
    scenes: [],
    take: { vary: [], swap: Object.create(null), mute: Object.create(null), moments: [] },
  };

  // first pass: names of voices, so part lines can be recognized wherever they are
  const declared = new Set();
  for (const raw of lines) {
    const m = /^\s*voice\s+([A-Za-z][\w-]*)\s*[:=]/.exec(stripComment(raw));
    if (m) declared.add(m[1].toLowerCase());
  }

  let scene = null;
  let target = null;        // where continuation lines go: {kind:'part'|'phrase', ref}
  let block = null;         // {key, lines}
  const sceneFor = (ln) => {
    if (!scene) { scene = { name: '', opts: {}, parts: [], partByVoice: Object.create(null), line: ln, implicit: true }; doc.scenes.push(scene); }
    return scene;
  };
  const declareVoice = (name, inst, opts, ln) => {
    name = name.toLowerCase();
    if (RESERVED.has(name)) { warn(ln, `"${name}" can't be a voice name: the score already uses that word. Rename the voice, for example to "${name}-1". Words to avoid: voice, phrase, scene, echo, and the header words (${[...HEADER_KEYS].join(', ')}).`); return null; }
    if (doc.voiceByName[name]) { warn(ln, `the voice "${name}" is declared twice; I'll keep the first`); return doc.voiceByName[name]; }
    const v = { name, inst, opts: opts || {}, index: doc.voices.length, line: ln };
    doc.voices.push(v);
    doc.voiceByName[name] = v;
    return v;
  };

  const flushBlock = () => {
    if (!block) return;
    if (block.key === 'picture') {
      // Kept as lines, so a mistake in the drawing can be pointed to.
      doc.picture = { line: block.line, lines: block.lines.map((text, i) => ({ text, line: block.line + 1 + i })) };
      if (block.first) doc.picture.lines.unshift({ text: block.first, line: block.line });
      block = null;
      return;
    }
    const body = block.lines.join('\n').replace(/^\n+|\s+$/g, '');
    const indent = Math.min(...block.lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length), 99);
    doc.header[block.key] = (block.first ? block.first + (body ? '\n' : '') : '') +
      body.split('\n').map((l) => l.slice(Math.min(indent, l.match(/^\s*/)[0].length))).join('\n');
    block = null;
  };

  for (let li = 0; li < lines.length; li++) {
    const ln = li + 1;
    const raw = lines[li];
    if (block) {
      if (!raw.trim() || /^\s/.test(raw)) { block.lines.push(raw); continue; }
      flushBlock();
    }
    const s0 = stripComment(raw);
    const s = s0.trim();
    if (!s) continue;
    let m;

    if ((m = /^scene\b\s*:?\s*(.*)$/i.exec(s))) {
      let rest = m[1];
      let name = '';
      const q = /^"([^"]*)"|^“([^”]*)”/.exec(rest);
      if (q) { name = q[1] != null ? q[1] : q[2]; rest = rest.slice(q[0].length); }
      else {
        const k = rest.search(/\b[a-z][\w-]*\s*=|\(/i);
        name = (k < 0 ? rest : rest.slice(0, k)).trim();
        rest = k < 0 ? '' : rest.slice(k);
      }
      rest = rest.replace(/[(),]/g, ' ');
      scene = { name: name.replace(/^["“]|["”]$/g, ''), opts: parseOptions(rest, ln, warn), parts: [], partByVoice: Object.create(null), line: ln };
      doc.scenes.push(scene);
      target = null;
      continue;
    }
    if ((m = /^voice\s+([A-Za-z][\w-]*)\s*[:=]\s*(\S+)?(.*)$/i.exec(s))) {
      const inst = instName(m[2]);
      if (!inst && /=|^echo$/i.test(m[2] || '')) warn(ln, `a voice line starts with its instrument: "voice ${m[1]}: piano sample=upright ${(m[2] || '') + (m[3] || '')}".`.replace(/ echo .*"\.$/, '".') + (/echo/i.test(s) ? ` An echo goes inside a scene, on the voice's own line: "${m[1]}: echo other-voice late 2".` : '') + ' Using piano.');
      else if (!inst) warn(ln, `I don't have an instrument called "${m[2] || ''}". The recorded ones are piano, violin, viola, cello, bass, strings, flute, horn, organ, harp, glass, cymbal and drum, each with its sample= (see the instruments), plus room and tick. Using piano.`);
      declareVoice(m[1], inst || 'piano', parseOptions(m[3] || '', ln, warn), ln);
      target = null;
      continue;
    }
    if ((m = /^phrase\s+([A-Za-z][\w-]*)\s*[:=]\s*(.*)$/i.exec(s))) {
      const name = m[1].toLowerCase();
      if (DYN[name] != null || RESERVED.has(name) || /^rest\b/i.test(name) || noteCore(name) || instName(name)) {
        const whole = DYN[name] != null || name === 'echo' || /^rest\b/i.test(name) || (noteCore(name) && noteCore(name).len === name.length);
        const why = DYN[name] != null ? 'it is a dynamic' : RESERVED.has(name) ? 'it is a keyword' : /^rest\b/i.test(name) ? 'it reads as a rest'
          : noteCore(name) ? `it ${whole ? 'is' : 'starts like'} the note ${m[1][0].toUpperCase()}${whole ? m[1].slice(1) : ''}` : 'it is an instrument name';
        warn(ln, `"${m[1]}" can't be a phrase name: ${why}, so ${whole ? `"${m[1]}" in a line keeps that meaning` : 'I skip it and every call to it'}. Rename it, for example to "line-${m[1]}".`);
        if (!whole) doc.rejected.add(name);
        target = null;
        continue;
      }
      if (doc.phrases[name]) warn(ln, `the phrase "${name}" is defined twice; the second one wins`);
      doc.phrases[name] = { name, text: m[2], line: ln, chunks: [{ text: m[2], line: ln }] };
      target = { kind: 'phrase', ref: doc.phrases[name] };
      continue;
    }
    if ((m = /^([A-Za-z][\w-]*)\s*:\s*(.*)$/.exec(s))) {
      const key = m[1].toLowerCase();
      const looksLikeNote = !!/^[A-Ga-g](##|#|bb|b)?-?\d$/.test(m[1]);
      if (!looksLikeNote && HEADER_KEYS.has(key) && !declared.has(key)) {
        const val = m[2].trim();
        if (key === 'vary') {
          const vm = /from\s+(\S+)\s+seed\s+(\d+)/i.exec(val);
          if (vm && parseClock(vm[1]) != null) doc.take.vary.push({ t: parseClock(vm[1]), seed: parseInt(vm[2], 10) >>> 0 });
          else warn(ln, 'write a variation as: vary: from 2:14.35 seed 4821');
        } else if (key === 'swap') {
          const sm = /^([A-Za-z][\w-]*)\s*(?:->|→|=|\s)\s*(\S+)$/.exec(val);
          if (sm && instName(sm[2])) doc.take.swap[sm[1].toLowerCase()] = instName(sm[2]);
          else warn(ln, 'write an instrument swap as: swap: violin piano');
        } else if (key === 'mute') {
          for (const v of val.split(/[\s,]+/).filter(Boolean)) doc.take.mute[v.toLowerCase()] = true;
        } else if (key === 'moment') {
          const mm = /^(\S+)\s*(?:"([^"]*)")?/.exec(val);
          if (mm && parseClock(mm[1]) != null) doc.take.moments.push({ t: parseClock(mm[1]), label: mm[2] || '' });
        } else if (BLOCK_KEYS.has(key) || val === '|' || val === '') {
          block = { key, first: val === '|' ? '' : val, lines: [], line: ln };
          if (key === 'picture') block.first = pictureComment(raw.replace(/^[^:]*:/, '')).trim().replace(/^\|$/, '');
        } else {
          doc.header[key] = val;
        }
        target = null;
        continue;
      }
      if (!looksLikeNote && !RESERVED.has(key)) {
        let voice = doc.voiceByName[key];
        if (!voice && instName(key)) voice = declareVoice(key, instName(key), {}, ln);
        if (!voice) {
          if (scene || doc.voices.length || /[A-G]-?\d/.test(m[2])) {
            warn(ln, `"${m[1]}" is not a voice I know. Declare it, e.g. "voice ${key}: piano". Playing it on piano for now.`);
            voice = declareVoice(key, 'piano', {}, ln);
          }
        }
        if (voice) {
          const sc = sceneFor(ln);
          let part = sc.partByVoice[voice.name];
          if (!part) { part = { voice: voice.name, chunks: [], line: ln }; sc.partByVoice[voice.name] = part; sc.parts.push(part); }
          part.chunks.push({ text: m[2], line: ln });
          target = { kind: 'part', ref: part };
          continue;
        }
      }
    }
    if (target) { target.ref.chunks.push({ text: s, line: ln }); continue; }
    warn(ln, `I don't understand this line: "${s.slice(0, 60)}"`);
  }
  flushBlock();
  return doc;
}

/* ----------------------------------------------------------- expansion */
// Turns parsed items into a lazy stream of atoms. Lazy, because chance is
// decided at the moment it is reached, with the clock of that moment.

function* expandSeq(items, ctx) {
  for (const it of items) yield* expandItem(it, ctx);
}

function noteMidi(it, ctx) {
  let oct = it.oct;
  if (oct == null) oct = ctx.shared.lastOct != null ? ctx.shared.lastOct : 4;
  else ctx.shared.lastOct = oct;
  return it.pc + 12 * (oct + 1) + (it.cents || 0) / 100;
}
function transformMidi(m, ctx) {
  if (ctx.shift) m = shiftDiatonic(m, ctx.shift, ctx.key);
  m += ctx.transpose + 12 * ctx.oct;
  if (ctx.vary && ctx.rand() < ctx.vary) {
    const r = ctx.rand();
    const steps = r < 0.4 ? 1 : r < 0.8 ? -1 : r < 0.9 ? 2 : -2;
    m = shiftDiatonic(snapToKey(m, ctx.key), steps, ctx.key);
  }
  return m;
}

function* expandItem(it, ctx) {
  switch (it.type) {
    case 'note': {
      const m = transformMidi(noteMidi(it, ctx), ctx);
      if (it.maybe != null && ctx.rand() >= it.maybe) { yield { k: 'r', dur: it.dur, scale: ctx.scale, line: it.line }; return; }
      ctx.shared.lastMidi = m;
      yield { k: 'n', midis: [m], dur: it.dur, scale: ctx.scale, art: it.art, shape: it.shape, line: it.line };
      return;
    }
    case 'chord': {
      const ms = it.midis.map((m) => transformMidi(m, Object.assign({}, ctx, { vary: 0 })));
      if (it.maybe != null && ctx.rand() >= it.maybe) { yield { k: 'r', dur: it.dur, scale: ctx.scale, line: it.line }; return; }
      yield { k: 'n', midis: ms, dur: it.dur, scale: ctx.scale, art: it.art, shape: it.shape, chord: true, line: it.line };
      return;
    }
    case 'rest': yield { k: 'r', dur: it.dur, scale: ctx.scale, line: it.line }; return;
    case 'dyn': yield { k: 'dyn', level: it.level }; return;
    case 'hairpin': yield { k: 'hp', dir: it.dir }; return;
    case 'breath': yield { k: 'breath', count: it.count }; return;
    case 'margin': yield { k: 'margin', text: it.text }; return;
    case 'ped': yield { k: 'ped', on: it.on }; return;
    case 'cmd': {
      if (it.name === 'oct' || it.name === 'octave') {
        const v = parseInt(it.value, 10);
        if (isFinite(v)) ctx.oct = v; else ctx.warn(it.line, `oct= wants a number, like oct=+1`);
        return;
      }
      if (it.name === 'key') {
        const k = parseKey(it.value);
        if (k) ctx.key = k; else ctx.warn(it.line, `I can't read the key "${it.value}". Try key=D-major or key=B-minor.`);
        return;
      }
      yield { k: 'cmd', name: it.name, value: it.value, ramp: it.ramp, scale: ctx.scale, line: it.line };
      return;
    }
    case 'slur':
      yield { k: 'slur', on: true };
      yield* expandSeq(it.items, ctx);
      yield { k: 'slur', on: false };
      return;
    case 'group': {
      if (!it.options.length) return;
      const loop = it.repeat === 'loop';
      const reps = loop ? Infinity : (it.repeat || 1);
      if (it.maybe != null && ctx.rand() >= it.maybe) {
        yield { k: 'skip', items: it.options[0], ctx: Object.assign({}, ctx), reps: reps === Infinity ? 1 : reps };
        return;
      }
      if (loop) yield { k: 'loop' };
      for (let r = 0; r < reps; r++) {
        const opt = it.options.length > 1 ? it.options[Math.floor(ctx.rand() * it.options.length)] : it.options[0];
        yield { k: 'mark' };
        let produced = 0;
        for (const a of expandSeq(opt, ctx)) { if (a.k === 'n' || a.k === 'r' || a.k === 'breath') produced++; yield a; }
        if (!produced) { if (loop) ctx.warn(it.line, 'a loop with no notes or rests in it'); break; }
      }
      return;
    }
    case 'ref': {
      const ph = ctx.phrases[it.name];
      if (!ph) return;
      if (ctx.depth > 16) { ctx.warn(it.line, `the phrase "${it.name}" calls itself too deeply`); return; }
      const loop = it.repeat === 'loop';
      const reps = loop ? Infinity : (it.repeat || 1);
      const child = Object.assign({}, ctx, {
        transpose: ctx.transpose + it.tr.transpose, scale: ctx.scale * it.tr.scale, depth: ctx.depth + 1,
        vary: Math.max(ctx.vary, it.tr.vary), shift: ctx.shift + it.tr.shift,
      });
      if (it.maybe != null && ctx.rand() >= it.maybe) {
        yield* silenceOf(materialize(ph.items, child), reps === Infinity ? 1 : reps);
        return;
      }
      if (loop) yield { k: 'loop' };
      if (it.tr.dyn != null) yield { k: 'dyn', level: it.tr.dyn };
      for (let r = 0; r < reps; r++) {
        yield { k: 'mark' };
        const c = Object.assign({}, child);
        if (it.tr.mirror && it.tr.mirror.length) {
          yield* mirrored(ph, it, ctx);
        } else if (it.tr.first != null || it.tr.last != null || it.tr.rev) {
          let atoms = materialize(ph.items, c);
          atoms = reshape(atoms, it.tr);
          yield* atoms;
        } else {
          yield { k: 'push' };
          let produced = 0;
          for (const a of expandSeq(ph.items, c)) { if (a.k === 'n' || a.k === 'r') produced++; yield a; }
          yield { k: 'pop' };
          if (!produced && loop) break;
        }
      }
      return;
    }
    case 'wander': {
      const loop = it.repeat === 'loop';
      const reps = loop ? Infinity : (it.repeat || 1);
      if (loop) yield { k: 'loop' };
      for (let r = 0; r < reps; r++) {
        yield { k: 'mark' };
        yield* wander(it.args, ctx, it.line);
      }
      return;
    }
  }
}

function materialize(items, ctx, initialSticky = { beats: 1 }) {
  const out = [];
  let sticky = initialSticky;
  const stack = [];
  for (const a of expandSeq(items, Object.assign({}, ctx))) {
    if (a.k === 'push') { stack.push(sticky); sticky = { beats: 1 }; continue; }
    if (a.k === 'pop') { sticky = stack.pop() || { beats: 1 }; continue; }
    if (a.k === 'skip') {
      const skipped = materialize(a.items, a.ctx, sticky);
      for (const sa of silenceOf(skipped, a.reps)) {
        if (sa.dur) sticky = sa.dur;
        out.push(Object.assign({}, sa));
      }
      continue;
    }
    if (a.k === 'n' || a.k === 'r') {
      if (a.dur) sticky = a.dur;
      out.push(Object.assign({}, a, { dur: a.dur || sticky }));
    } else if (a.k !== 'loop') out.push(a);
    if (out.length > 20000) break;
  }
  return out;
}
function* silenceOf(atoms, reps) {
  let beats = 0, secs = 0;
  for (const a of atoms) {
    if (a.k !== 'n' && a.k !== 'r') { if (a.k === 'breath') secs += breathSecs(a.count); continue; }
    if (a.dur.secs) secs += a.dur.secs * a.scale; else beats += a.dur.beats * a.scale;
  }
  beats *= reps; secs *= reps;
  if (beats > 0) yield { k: 'r', dur: { beats }, scale: 1 };
  if (secs > 0) yield { k: 'r', dur: { secs }, scale: 1 };
}
function reshape(atoms, tr) {
  let notes = atoms.filter((a) => a.k === 'n' || a.k === 'r' || a.k === 'dyn');
  const idx = [];
  notes.forEach((a, i) => { if (a.k === 'n') idx.push(i); });
  if (tr.first != null && idx.length > tr.first) notes = notes.slice(0, idx[tr.first - 1] + 1);
  if (tr.last != null && idx.length > tr.last) {
    const startIdx = idx[idx.length - tr.last];
    let j = startIdx;
    while (j > 0 && notes[j - 1].k === 'dyn') j--;
    notes = notes.slice(j);
  }
  if (tr.rev) {
    const lead = notes.filter((a) => a.k === 'dyn').slice(0, 1);
    notes = lead.concat(notes.filter((a) => a.k !== 'dyn').reverse());
  }
  return notes;
}

// A phrase upside down in the key (and, for "turn", backwards too). The phrase is read as written,
// mirrored, and only then moved by any transposition or shift: tune(turn F#4, +12) turns it round
// F#4 and lifts the result an octave.
function mirrored(ph, it, ctx) {
  const inner = Object.assign({}, ctx, { transpose: 0, shift: 0, oct: 0, vary: 0, scale: ctx.scale * it.tr.scale, depth: ctx.depth + 1 });
  let atoms = materialize(ph.items, inner);
  const key = ctx.key;
  const all = [];
  for (const a of atoms) if (a.k === 'n') all.push(...a.midis);
  if (all.length) {
    // each mirror is a sum of two degrees: a pitch counted twice, or the two banks of a river
    let lo = Math.min(...all), hi = Math.max(...all);
    const sums = it.tr.mirror.map((ax) => {
      if (!ax.length) ax = [lo, hi];
      const sum = degreeOf(ax[0], key).deg + degreeOf(ax[ax.length - 1], key).deg;
      const a = midiOfDegree(sum - degreeOf(lo, key).deg, key), b = midiOfDegree(sum - degreeOf(hi, key).deg, key);
      lo = Math.min(a, b); hi = Math.max(a, b);
      return sum;
    });
    const flip = (m) => {
      for (const sum of sums) { const d = degreeOf(m, key); m = midiOfDegree(sum - d.deg, key, -d.off); }
      return m;
    };
    const outer = Object.assign({}, ctx, { transpose: ctx.transpose + it.tr.transpose, shift: ctx.shift + it.tr.shift, vary: Math.max(ctx.vary, it.tr.vary) });
    const still = Object.assign({}, outer, { vary: 0 });
    atoms = atoms.map((a) => {
      if (a.k !== 'n') return a;
      const midis = a.midis.map((m) => transformMidi(flip(m), a.chord ? still : outer));
      return Object.assign({}, a, { midis });
    });
  }
  if (it.tr.rev) {
    // turned round: slurs still close, and a slide into a note becomes a slide out of it
    const lead = atoms.filter((a) => a.k === 'dyn').slice(0, 1);
    const keep = atoms.filter((a) => a.k === 'n' || a.k === 'r' || a.k === 'slur' || a.k === 'breath' || a.k === 'margin');
    const notes = keep.filter((a) => a.k === 'n');
    const glide = notes.map((a) => !!(a.art && a.art.glide));
    atoms = lead.concat(keep.slice().reverse().map((a) => {
      if (a.k === 'slur') return { k: 'slur', on: !a.on };
      if (a.k !== 'n') return a;
      const p = notes.indexOf(a);
      return Object.assign({}, a, { art: Object.assign({}, a.art, { glide: p > 0 && glide[p - 1] }) });
    }));
  }
  if (it.tr.first != null || it.tr.last != null) atoms = reshape(atoms, { first: it.tr.first, last: it.tr.last, rev: false });
  for (let i = atoms.length - 1; i >= 0; i--) if (atoms[i].k === 'n') { ctx.shared.lastMidi = atoms[i].midis[atoms[i].midis.length - 1]; break; }
  return atoms;
}

function wander(args, ctx, line) {
  // wander(8, from A4, to D4, span 9, calm|busy|flowing, rest 20%, steps|leaps)
  const opt = { beats: 8, from: null, to: null, span: 10, pace: 'flowing', rest: 0.08, leap: 0.12 };
  for (let item of String(args).split(',')) {
    item = item.trim().toLowerCase();
    if (!item) continue;
    let m;
    if ((m = /^(\d[\d./+]*)\s*(beats?)?$/.exec(item))) { const d = parseDur(m[1]); if (d && d.beats) opt.beats = d.beats; }
    else if ((m = /^from\s+(\S+)$/.exec(item))) { const n = noteCore(m[1]); if (n) opt.from = n.pc + 12 * ((n.oct != null ? n.oct : 4) + 1); }
    else if ((m = /^to\s+(\S+)$/.exec(item))) { const n = noteCore(m[1]); if (n) opt.to = n.pc + 12 * ((n.oct != null ? n.oct : 4) + 1); }
    else if ((m = /^(span|range)\s+(\d+)$/.exec(item))) opt.span = parseInt(m[2], 10);
    else if (/^(calm|slow|still)$/.test(item)) opt.pace = 'calm';
    else if (/^(busy|fast|quick)$/.test(item)) opt.pace = 'busy';
    else if (/^(flowing|moving)$/.test(item)) opt.pace = 'flowing';
    else if ((m = /^rests?\s+(\d+)%?$/.exec(item))) opt.rest = clamp(parseInt(m[1], 10) / 100, 0, 0.9);
    else if (/^steps$/.test(item)) opt.leap = 0.03;
    else if (/^leaps$/.test(item)) opt.leap = 0.35;
    else ctx.warn(line, `wander: I don't know "${item}"`);
  }
  const key = ctx.key;
  const start = opt.from != null ? opt.from : (ctx.shared.lastMidi != null ? ctx.shared.lastMidi : 67);
  const lo = start - Math.ceil(opt.span / 2), hi = start + Math.ceil(opt.span / 2);
  const units = opt.pace === 'calm' ? [1, 2, 2, 3, 1.5] : opt.pace === 'busy' ? [0.5, 0.5, 0.5, 1, 0.25, 0.25, 1.5] : [1, 1, 0.5, 0.5, 2, 1.5];
  const out = [];
  let m = snapToKey(start, key);
  let left = opt.beats;
  let first = true;
  while (left > 1e-6) {
    let d = units[Math.floor(ctx.rand() * units.length)];
    if (d > left) d = left;
    const nearEnd = left - d < 1e-6;
    if (!first && ctx.rand() < opt.rest && !nearEnd) {
      out.push({ k: 'r', dur: { beats: d }, scale: ctx.scale });
      left -= d;
      continue;
    }
    if (!first) {
      const r = ctx.rand();
      let step = r < opt.leap ? (ctx.rand() < 0.5 ? -1 : 1) * (2 + Math.floor(ctx.rand() * 3)) : r < 0.86 ? (ctx.rand() < 0.5 ? -1 : 1) : 0;
      if (opt.to != null && left < opt.beats * 0.4) {
        const dir = Math.sign(opt.to - m);
        if (dir && ctx.rand() < 0.65) step = dir * Math.max(1, Math.abs(step));
      }
      let next = shiftDiatonic(m, step, key);
      if (next < lo || next > hi) next = shiftDiatonic(m, -step || -1, key);
      if (next < lo || next > hi) next = shiftDiatonic(m, m > (lo + hi) / 2 ? -1 : 1, key);
      m = next;
    }
    if (nearEnd && opt.to != null) m = opt.to;
    if (nearEnd && d < 1 && left === d) d = Math.max(d, 1);
    const mm = m + ctx.transpose + 12 * ctx.oct;
    out.push({ k: 'n', midis: [mm], dur: { beats: d }, scale: ctx.scale, art: nearEnd ? { tenuto: true } : {}, line });
    ctx.shared.lastMidi = mm;
    left -= d;
    first = false;
  }
  return out;
}

function breathSecs(count) { return count <= 1 ? 0.24 : 0.24 + 0.4 * (count - 1); }

/* ---------------------------------------------------------- performance */

function tempoIntegral(st, beats) {
  // seconds needed to play `beats` from the current beat, honouring a ramp
  let secs = 0, b = st.beat, left = beats;
  if (st.ramp) {
    const r = st.ramp;
    const endB = r.b0 + r.D;
    if (b < endB) {
      const span = Math.min(left, endB - b);
      const T1 = r.from + (r.to - r.from) * ((b - r.b0) / r.D);
      const T2 = r.from + (r.to - r.from) * ((b + span - r.b0) / r.D);
      secs += Math.abs(T2 - T1) < 1e-6 ? (60 * span) / T1 : ((60 * span) / (T2 - T1)) * Math.log(T2 / T1);
      left -= span;
      b += span;
    }
    if (left > 0) secs += (60 * left) / r.to;
  } else secs = (60 * left) / st.bpm;
  return secs;
}
function currentBpm(st) {
  if (!st.ramp) return st.bpm;
  const r = st.ramp;
  const f = clamp((st.beat - r.b0) / r.D, 0, 1);
  return r.from + (r.to - r.from) * f;
}

const PARAMS = { vol: [0, 2], pan: [-1, 1], muffle: [0, 1], phone: [0, 1], space: [0, 1], vib: [0, 1.5], bright: [0, 1] };

function performPart(items, env) {
  const st = { time: 0, beat: 0, bpm: env.tempo, ramp: null, sticky: { beats: 1 }, stack: [], slur: null, slurSeq: 0,
    inst: env.inst, ped: null, pedSeq: 0, glide: env.glide, loose: env.loose };
  const out = { events: [], dyn: [], params: [], margins: [], looks: [], marks: [0], loops: false, end: 0, chance: [], peds: {} };
  const streams = {};
  const rand = () => {
    const abs = env.start + st.time;
    let e = 0;
    while (e < env.vary.length && env.vary[e].t <= abs + 1e-9) e++;
    if (!streams[e]) streams[e] = rng(hash(e ? env.vary[e - 1].seed : env.seed, env.voice, env.sceneIndex, env.salt || '', e));
    if (!out.chance.length || Math.abs(out.chance[out.chance.length - 1] - abs) > 0.05) out.chance.push(abs);
    return streams[e]();
  };
  const ctx = { transpose: 0, scale: 1, oct: env.oct || 0, shift: 0, vary: 0, key: env.key, depth: 0, rand,
    phrases: env.phrases, shared: { lastMidi: null, lastOct: null }, warn: env.warn };
  const gen = expandSeq(items, ctx);
  let count = 0;
  const closePed = () => { if (st.ped != null) { out.peds[st.ped] = st.time; st.ped = null; } };

  for (;;) {
    if (st.time >= env.sceneEnd - 1e-9) break;
    const r = gen.next();
    if (r.done) break;
    const a = r.value;
    if (++count > MAX_ATOMS) { env.warn(env.line, `the part for "${env.voice}" is too long; I stopped it`); break; }
    switch (a.k) {
      case 'loop':
        if (env.sceneEnd === Infinity) { out.loops = true; out.loopAt = st.time; out.end = st.time; return finish(); }
        break;
      case 'n': case 'r': {
        const raw = a.dur || st.sticky;
        if (a.dur) st.sticky = a.dur;
        let secs;
        if (raw.secs) { secs = raw.secs * a.scale; st.beat += (secs * currentBpm(st)) / 60; }
        else { const beats = raw.beats * a.scale; secs = tempoIntegral(st, beats); st.beat += beats; }
        if (st.ramp && st.beat >= st.ramp.b0 + st.ramp.D - 1e-9) { st.bpm = st.ramp.to; st.ramp = null; }
        if (a.k === 'n') {
          const fermata = a.art && a.art.fermata;
          const adv = fermata ? secs * 1.75 + 0.15 : secs;
          if (st.time < env.sceneEnd) {
            out.events.push({ t: st.time, d: adv, midis: a.midis, art: a.art || {}, shape: a.shape, chord: !!a.chord,
              slur: st.slur, inst: st.inst, ped: st.ped, line: a.line, glideTime: st.glide, loose: st.loose });
          }
          st.time += adv;
        } else {
          st.time += secs;
          if (secs > 0.6) out.marks.push(st.time);
        }
        break;
      }
      case 'skip': {
        const skipped = materialize(a.items, a.ctx, st.sticky);
        let nextSticky = st.sticky;
        for (const x of skipped) if ((x.k === 'n' || x.k === 'r') && x.dur) nextSticky = x.dur;
        for (const sr of silenceOf(skipped, a.reps)) {
          const secs = sr.dur.secs ? sr.dur.secs * sr.scale : tempoIntegral(st, sr.dur.beats * sr.scale);
          if (sr.dur.secs) st.beat += (secs * currentBpm(st)) / 60;
          else st.beat += sr.dur.beats * sr.scale;
          if (st.ramp && st.beat >= st.ramp.b0 + st.ramp.D - 1e-9) { st.bpm = st.ramp.to; st.ramp = null; }
          st.time += secs;
          if (secs > 0.6) out.marks.push(st.time);
        }
        st.sticky = nextSticky;
        break;
      }
      case 'dyn': out.dyn.push({ t: st.time, v: a.level }); break;
      case 'hp': out.dyn.push({ t: st.time, hp: a.dir }); break;
      case 'breath': st.time += breathSecs(a.count); out.marks.push(st.time); break;
      case 'margin': if (a.text) out.margins.push({ t: st.time, text: a.text }); break;
      case 'mark': out.marks.push(st.time); break;
      case 'push': st.stack.push(st.sticky); st.sticky = { beats: 1 }; break;
      case 'pop': st.sticky = st.stack.pop() || { beats: 1 }; break;
      case 'slur': if (a.on) { st.slur = ++st.slurSeq; out.marks.push(st.time); } else st.slur = null; break;
      case 'ped':
        closePed();
        if (a.on) st.ped = ++st.pedSeq;
        break;
      case 'cmd': {
        const rampSecs = a.ramp ? (a.ramp.secs ? a.ramp.secs : tempoIntegral(st, a.ramp.beats * a.scale)) : 0;
        const name = a.name;
        if (name === 'tempo' || name === 'bpm') {
          const v = parseFloat(a.value);
          if (!(v > 0)) { env.warn(a.line, `tempo= wants beats per minute, like tempo=72`); break; }
          if (a.ramp && a.ramp.beats) st.ramp = { b0: st.beat, D: a.ramp.beats * a.scale, from: currentBpm(st), to: v };
          else if (a.ramp && a.ramp.secs) st.ramp = { b0: st.beat, D: (a.ramp.secs * currentBpm(st)) / 60, from: currentBpm(st), to: v };
          else { st.bpm = v; st.ramp = null; }
          break;
        }
        if (name === 'inst' || name === 'instrument') {
          const ins = instName(a.value);
          if (ins) st.inst = ins; else env.warn(a.line, `I don't have an instrument called "${a.value}"`);
          break;
        }
        if (name === 'at' || name === 'until') {
          // rest until a point measured from the start of the scene: seconds, or beats at the scene's tempo
          const d = parseDur(a.value);
          if (!d) { env.warn(a.line, `at= wants a time in the scene, like at=32 (beats) or at=86.5s`); break; }
          const target = d.secs != null ? d.secs : (d.beats * 60) / env.tempo;
          if (target > st.time + 1e-6) {
            st.beat += ((target - st.time) * currentBpm(st)) / 60;
            st.time = target;
            out.marks.push(st.time);
          } else if (target < st.time - 0.05) env.warn(a.line, `at=${a.value}: this line is already past that point (it is at ${clock(st.time, true)})`);
          break;
        }
        if (name === 'look') { out.looks.push({ t: st.time, look: a.value, fade: rampSecs || 0.001 }); break; }
        if (name === 'glide') { const v = parseFloat(a.value); if (v >= 0) st.glide = v; break; }
        if (name === 'loose') { const v = parseFloat(a.value); if (v >= 0) st.loose = v; break; }
        if (PARAMS[name]) {
          const v = parseFloat(a.value);
          if (!isFinite(v)) { env.warn(a.line, `${name}= wants a number`); break; }
          out.params.push({ t: st.time, p: name, v: clamp(v, PARAMS[name][0], PARAMS[name][1]), ramp: rampSecs });
          break;
        }
        env.warn(a.line, `I don't know the setting "${name}="`);
        break;
      }
    }
  }
  out.end = st.time;
  return finish();

  function finish() {
    if (st.ped != null) out.peds[st.ped] = Infinity;
    return out;
  }
}

/* ------------------------------------------------- dynamics and sounds */

function dynCurve(marks, initial, end) {
  // a piecewise-linear function of time; hairpins ramp to the next marking
  const pts = [[0, initial]];
  let level = initial;
  let pending = null;
  for (const mk of marks) {
    if (mk.hp != null) { if (!pending) pending = { t: mk.t, dir: mk.hp, from: level }; continue; }
    if (pending) { pts.push([pending.t, pending.from]); pts.push([mk.t, mk.v]); pending = null; }
    else { pts.push([mk.t, level]); pts.push([mk.t, mk.v]); }
    level = mk.v;
  }
  if (pending) {
    const target = clamp(pending.from + pending.dir * DYN_STEP * 1.6, 0.05, 1);
    pts.push([pending.t, pending.from]);
    pts.push([Math.max(end, pending.t + 0.01), target]);
    level = target;
  }
  pts.push([1e9, level]);
  const f = function (t) {
    let lo = 0, hi = pts.length - 1;
    while (lo < hi - 1) { const mid = (lo + hi) >> 1; if (pts[mid][0] <= t) lo = mid; else hi = mid; }
    // walk forward over equal-time steps
    while (lo + 1 < pts.length && pts[lo + 1][0] <= t) lo++;
    const a = pts[lo], b = pts[Math.min(lo + 1, pts.length - 1)];
    if (b[0] <= a[0]) return a[1];
    return a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0]));
  };
  f.final = level;
  return f;
}

function shapeLevels(shape, base) {
  if (!shape) return null;
  let lv = shape.levels.slice();
  const w = shape.words;
  if (!lv.length) {
    if (w.swell || w.breathe) lv = [base * 0.75, clamp(base + DYN_STEP * 1.8, 0, 1), base * 0.8];
    else if (w.fade) lv = [base, 0.02];
    else if (w.grow) lv = [base * 0.8, clamp(base + DYN_STEP * 2, 0, 1)];
    else if (w.sigh) lv = [clamp(base + DYN_STEP, 0, 1), base * 0.55];
  }
  return lv.length ? lv : null;
}

function velocityOf(e, curve, env, jitter) {
  let v = curve(e.t);
  if (e.art.accent) v = clamp(v * 1.22 + 0.05, 0, 1);
  v *= 1 + (jitter - 0.5) * 0.12 * (e.loose != null ? e.loose : env.loose) * 2;
  return clamp(v, 0.02, 1);
}

function buildSounds(events, voice, fam, inst, env, peds) {
  const sounds = [];
  const rollGap = 0.035;
  const isCont = CONTINUOUS[fam];
  let group = null;
  const flush = () => {
    if (!group) return;
    group.t += group.shift || 0;
    delete group.shift;
    sounds.push(group);
    group = null;
  };
  for (let i = 0; i < events.length; i++) {
    const e = events[i];
    const next = events[i + 1];
    const eInst = env.swap || e.inst || inst;
    const eFam = INSTRUMENTS[eInst].fam;
    const jit = e.jit != null ? e.jit : 0.5;
    const shift = (e.tj || 0);
    if ((CONTINUOUS[eFam] || (eFam === 'ambient' && e.slur != null)) && !e.chord) {
      const m = e.midis[0];
      const at = group ? e.t - group.t : 0;
      const levels = shapeLevels(e.shape, e.vel);
      if (!group) {
        group = { v: voice.index, inst: eInst, fam: eFam, t: e.t, shift, d: 0, pts: [[0, m, 0]], amp: [], vel: e.vel,
          acc: !!e.art.accent, short: !!e.art.short, words: e.shape ? e.shape.words : {}, vibShape: e.shape && e.shape.vib, line: e.line };
        if (e.via) group.via = e.via;
      } else {
        const prev = events[i - 1];
        const g = prev.art.glide ? Math.min(prev.glideTime != null ? prev.glideTime : 0.16, prev.d * 0.45, e.d * 0.6) : 0.035;
        group.pts.push([Math.max(at - g * 0.55, group.pts[group.pts.length - 1][0] + 0.01), m, g]);
        if (e.shape && Object.keys(e.shape.words).length) group.words = Object.assign({}, group.words, e.shape.words);
      }
      const rel = group ? e.t - group.t : 0;
      if (levels) {
        const n = levels.length;
        levels.forEach((lv, k) => group.amp.push([rel + (n === 1 ? 0 : (e.d * k) / (n - 1)), lv]));
      } else {
        group.amp.push([rel, e.vel]);
        group.amp.push([rel + e.d * 0.98, e.vel2 != null ? e.vel2 : e.vel]);
      }
      const nFam = next ? INSTRUMENTS[env.swap || next.inst || inst].fam : null;
      const bound = next && !next.chord && (CONTINUOUS[nFam] || (nFam === 'ambient' && eFam === 'ambient')) &&
        Math.abs(next.t - (e.t + e.d)) < 0.02 && (e.art.glide || (e.slur != null && e.slur === next.slur));
      if (bound) continue;
      let len = e.t + e.d - group.t;
      if (e.art.short) len -= e.d * 0.55;
      else if (!e.art.tenuto && e.slur == null && !e.art.glide) len -= Math.min(0.06, e.d * 0.06);
      group.d = Math.max(0.05, len);
      flush();
      continue;
    }
    flush();
    e.midis.forEach((m, k) => {
      const t = e.t + shift + (e.art.roll ? k * rollGap : 0);
      let d;
      if (e.ped != null && peds && peds[e.ped] != null) d = Math.max(e.d, peds[e.ped] - e.t);
      else if (e.art.short) d = Math.max(0.05, e.d * 0.42);
      else if (e.art.tenuto || e.slur != null) d = e.d + 0.06;
      else if (eInst === 'organ') d = e.d * 0.985;
      else d = e.d * (eFam === 'struck' ? 0.97 : 0.95);
      if (!isFinite(d)) d = e.d + 8;
      const levels = shapeLevels(e.shape, e.vel);
      const amp = levels ? levels.map((lv, j) => [levels.length === 1 ? 0 : (e.d * j) / (levels.length - 1), lv])
        : [[0, e.vel], [Math.max(0.01, d), e.vel2 != null ? e.vel2 : e.vel]];
      const snd = { v: voice.index, inst: eInst, fam: eFam, t, d, pts: [[0, m, 0]], amp, vel: e.vel * (k ? 0.92 : 1),
        acc: !!e.art.accent, short: !!e.art.short, ped: e.ped != null, words: e.shape ? e.shape.words : {}, line: e.line };
      if (e.via) snd.via = e.via;
      sounds.push(snd);
    });
  }
  flush();
  void isCont;
  return sounds;
}

/* ------------------------------------------------------------- compile */

function compile(text, takeIn) {
  const first = compilePass(text, takeIn);
  const mergedVary = first.take.vary;
  const cuts = [];
  for (const v of mergedVary) {
    if (v.t <= 1e-6) continue;
    if (!cuts.length || v.t - cuts[cuts.length - 1] > 1e-6) cuts.push(v.t);
  }
  if (!cuts.length) return first;
  // Cap history depth for pathological takes with dozens of re-rolls.
  const activeCuts = cuts.length > 16 ? cuts.slice(cuts.length - 16) : cuts;
  const swapMute = takeIn ? { swap: takeIn.swap, mute: takeIn.mute } : null;
  let prev = compilePass(text, swapMute, mergedVary.filter((v) => v.t < activeCuts[0] - 1e-6));
  for (let i = 0; i < activeCuts.length; i++) {
    const cut = activeCuts[i];
    const cur = i === activeCuts.length - 1
      ? first
      : compilePass(text, swapMute, mergedVary.filter((v) => v.t <= cut + 1e-6));
    splicePrefix(cur, prev, cut);
    prev = cur;
  }
  return prev;
}

function splicePrefix(cur, prev, cut) {
  const edge = cut - 1e-6;
  const sounds = prev.sounds.filter((s) => s.t < edge).concat(cur.sounds.filter((s) => s.t >= edge));
  sounds.sort((a, b) => a.t - b.t || a.v - b.v || a.pts[0][1] - b.pts[0][1]);
  sounds.forEach((s, i) => { s.id = i; });
  cur.sounds = sounds;
  const params = prev.params.filter((p) => p.t < edge).concat(cur.params.filter((p) => p.t >= edge));
  params.sort((a, b) => a.t - b.t || a.v - b.v || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0) || a.val - b.val);
  cur.params = params;
  cur.hasLead = sounds.some((s) => s.lead);
  let lo = 127, hi = 0;
  for (const s of sounds) {
    if (s.fam === 'ambient') continue;
    for (const p of s.pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  }
  if (lo > hi) { lo = 48; hi = 84; }
  cur.range = [lo, hi];
}

function compilePass(text, takeIn, varyOverride) {
  const warnings = [];
  const seen = new Set();
  const warn = (line, msg) => {
    const k = line + '|' + msg;
    if (seen.has(k) || warnings.length > 200) return;
    seen.add(k);
    warnings.push({ line, msg });
  };
  const doc = readFile(text, warn);
  const H = doc.header;

  // the take: what this listening changed. file lines first, then the live take
  const take = {
    vary: varyOverride != null ? varyOverride.slice() : doc.take.vary.slice(),
    swap: Object.assign(Object.create(null), doc.take.swap),
    mute: Object.assign(Object.create(null), doc.take.mute),
    moments: doc.take.moments.slice(),
  };
  if (takeIn) {
    if (varyOverride == null && takeIn.vary) take.vary = take.vary.concat(takeIn.vary);
    if (takeIn.swap) {
      for (const k of Object.keys(takeIn.swap)) {
        const val = takeIn.swap[k];
        if (val == null || val === '') delete take.swap[k];
        else take.swap[k] = val;
      }
    }
    if (takeIn.mute) {
      for (const k of Object.keys(takeIn.mute)) {
        if (takeIn.mute[k]) take.mute[k] = true;
        else delete take.mute[k];
      }
    }
  }
  take.vary.sort((a, b) => a.t - b.t);
  for (const k of Object.keys(take.mute)) if (!take.mute[k]) delete take.mute[k];
  for (const v of doc.voices) if (take.swap[v.name] === v.inst) delete take.swap[v.name];

  const meta = {
    title: H.title || 'Untitled', subtitle: H.subtitle || '', by: H.by || '', date: H.date || '', story: H.story || '', notes: H.notes || H.about || '',
    wish: H.wish || '', version: parseInt(H.melody || H.language || LANGUAGE_VERSION, 10) || LANGUAGE_VERSION,
    tempo: parseFloat(H.tempo) > 0 ? parseFloat(H.tempo) : 90,
    key: parseKey(H.key) || parseKey('C major'),
    seed: H.seed != null && /^\d+$/.test(String(H.seed).trim()) ? parseInt(H.seed, 10) >>> 0 : hash(H.seed || 'melody of life'),
    tuning: parseFloat(H.tuning) > 300 ? parseFloat(H.tuning) : 440,
    temperament: 'equal',
    players: /^together$/i.test(String(H.players || '').trim()) ? 'together' : 'free', wait: 0, room: 'room', roomAmount: 1, look: H.look || 'night', world: 'night', open: false,
  };
  if (H.world) {
    const w = String(H.world).toLowerCase().trim();
    if (WORLDS.includes(w)) meta.world = w;
    else warn(0, `I don't know the world "${H.world}". Drawing it at night (worlds: ${WORLDS.join(', ')}).`);
  }
  if (H.temperament) {
    const tp = String(H.temperament).toLowerCase().trim();
    if (TEMPERAMENTS[tp]) meta.temperament = tp;
    else warn(0, `I don't know the temperament "${H.temperament}". Using equal (options: ${Object.keys(TEMPERAMENTS).join(', ')}).`);
  }
  if (H.players && !/^(together|free)$/i.test(String(H.players).trim())) warn(0, `I don't know "players: ${H.players}". Write "players: together", or leave it out.`);
  if (H.wait) {
    const w = /^(\d+(?:\.\d+)?)\s*s?$/i.exec(String(H.wait).trim());
    if (w && +w[1] <= 30) meta.wait = +w[1];
    else warn(0, `I don't know "wait: ${H.wait}". Write seconds, up to 30, like "wait: 2s".`);
  }
  if (H.key && !parseKey(H.key)) warn(0, `I can't read the key "${H.key}"; using C major`);
  if (H.room) {
    const rm = /^(\w+)\s*([\d.]+)?/.exec(H.room);
    if (rm) { meta.room = rm[1].toLowerCase(); if (rm[2]) meta.roomAmount = clamp(parseFloat(rm[2]), 0, 2); }
  }

  // phrases
  for (const ph of Object.values(doc.phrases)) {
    ph.items = [];
  }
  for (const ph of Object.values(doc.phrases)) {
    const toks = [];
    for (const ch of ph.chunks) toks.push(...tokenize(ch.text, ch.line, warn));
    ph.items = parseItems(toks, doc.phrases, warn, doc.rejected);
  }

  // voices
  const voices = doc.voices.map((v) => {
    const o = v.opts;
    const num = (x, d, lo, hi) => { const n = parseFloat(x); return isFinite(n) ? clamp(n, lo, hi) : d; };
    const inst = take.swap[v.name] || v.inst;
    const sample = o.sample || null;
    if (sample && !['upright', 'harp', 'glock', 'flute', 'cellos', 'violas', 'violins', 'bass', 'solo', 'ensemble', 'pizz', 'spic', 'spics', 'pluck', 'pipes', 'horns', 'cymbal', 'drum'].includes(sample)) {
      warn(v.line, `Unknown recording "${sample}". Using synthesis.`);
    }
    return {
      index: v.index, name: v.name, inst, written: v.inst, fam: INSTRUMENTS[inst].fam,
      color: /^#[0-9a-f]{3,8}$/i.test(o.color || '') ? o.color : INSTRUMENTS[v.inst].color,
      sample,
      vol: num(o.vol, 1, 0, 2), pan: num(o.pan, 0, -1, 1), muffle: num(o.muffle, 0, 0, 1), phone: num(o.phone, 0, 0, 1),
      space: num(o.space, v.inst === 'tick' ? 0.15 : 0.35, 0, 1), vib: num(o.vib, 0.6, 0, 1.5), bright: num(o.bright, 0.5, 0, 1),
      loose: num(o.loose, v.inst === 'tick' ? 0.05 : 0.12, 0, 1), oct: parseInt(o.oct, 10) || 0,
      glide: num(o.glide, 0.16, 0, 2), vowel: (o.vowel || 'mm').toLowerCase(), muted: !!take.mute[v.name],
      dyn: DYN[(o.dyn || '').toLowerCase()] || DYN.mp,
    };
  });

  const sounds = [];
  const params = [];   // {v, t, p, v, ramp}
  const looks = [{ t: 0, look: meta.look, fade: 0.001 }];
  const margins = [];
  const marks = [];
  const scenes = [];
  const chance = [];
  const rolls = [];   // { v, scene }: a voice whose notes in that scene depend on the seed

  if (!doc.scenes.length || !doc.scenes.some((s) => s.parts.length)) {
    warn(0, 'there is nothing to play yet: write a voice line, like "piano: C4 E4 G4:2"');
  }

  let prevEnd = meta.wait;                // quiet before the first scene; the picture is already there
  const carryDyn = Object.create(null);   // a voice's dynamic level carries from one scene to the next
  const carryInst = Object.create(null);  // and so does an inst= change
  doc.scenes.forEach((sc, si) => {
    const o = sc.opts;
    const tempo = parseFloat(o.tempo) > 0 ? parseFloat(o.tempo) : meta.tempo;
    const key = parseKey(o.key) || meta.key;
    if (o.key && !parseKey(o.key)) warn(sc.line, `I can't read the key "${o.key}"`);
    let overlap = 0;
    if (o.overlap && si > 0) { const d = parseDur(o.overlap); if (d) overlap = d.secs || (60 * d.beats) / tempo; }
    const start = Math.max(0, prevEnd - overlap);
    const isLast = si === doc.scenes.length - 1;
    if (o.look) looks.push({ t: start, look: String(o.look), fade: si === 0 ? 0.001 : 2.5 });

    // The tune may pass to a different player in the next scene. Attach
    // its role at the attack so a ringing note never changes sides.
    const lead = new Set(typeof o.lead === 'string' ? o.lead.toLowerCase().split('+') : []);
    if (o.lead === true) warn(sc.line, 'lead= needs a voice name');
    for (const name of lead) {
      if (!Object.hasOwn(sc.partByVoice, name)) warn(sc.line, `lead: "${name}" has no part in this scene`);
    }
    const results = Object.create(null);
    const partsInfo = sc.parts.map((p) => {
      const toks = [];
      for (const ch of p.chunks) toks.push(...tokenize(ch.text, ch.line, warn));
      const voice = doc.voiceByName[p.voice];
      const ei = toks.findIndex((t) => t.kind === 'word' && t.s.toLowerCase() === 'echo');
      if (ei >= 0 && toks.slice(0, ei).every((t) => t.kind === 'word' && /=/.test(t.s))) {
        return { p, voice, echo: parseEcho(toks.slice(ei + 1), p.line, warn, tempo), pre: parseItems(toks.slice(0, ei), doc.phrases, warn, doc.rejected) };
      }
      return { p, voice, items: parseItems(toks, doc.phrases, warn, doc.rejected) };
    });
    const envFor = (pi, sceneEnd) => {
      const v = voices[pi.voice.index];
      return { tempo, key, inst: carryInst[v.name] || v.written, start, sceneEnd, sceneIndex: si, voice: v.name, seed: meta.seed,
        vary: take.vary, phrases: doc.phrases, warn, line: pi.p.line, glide: v.glide, loose: v.loose, oct: v.oct };
    };
    let finiteEnd = 0, anyFinite = false;
    for (const pi of partsInfo) {
      if (pi.echo) continue;
      const res = performPart(pi.items, envFor(pi, Infinity));
      results[pi.voice.name] = res;
      if (!res.loops) { finiteEnd = Math.max(finiteEnd, res.end); anyFinite = true; }
    }
    // Propagate finite echo end times topologically so implicit-length scenes keep delayed echoes.
    const estEnd = Object.create(null);
    for (const pi of partsInfo) {
      if (pi.echo) continue;
      const res = results[pi.voice.name];
      estEnd[pi.voice.name] = res.loops ? Infinity : res.end;
    }
    let progressed = true;
    let eGuard = 0;
    while (progressed && eGuard++ < partsInfo.length + 1) {
      progressed = false;
      for (const pi of partsInfo) {
        if (!pi.echo || pi.voice.name in estEnd) continue;
        const src = pi.echo.source;
        if (!(src in estEnd)) continue;
        estEnd[pi.voice.name] = estEnd[src] === Infinity ? Infinity : estEnd[src] + pi.echo.lateSecs;
        progressed = true;
      }
    }
    for (const vName of Object.keys(estEnd)) {
      const e = estEnd[vName];
      if (isFinite(e)) { finiteEnd = Math.max(finiteEnd, e); anyFinite = true; }
    }
    let length;
    const lenOpt = o.length || o.len || o.duration;
    if (lenOpt === 'forever' || lenOpt === 'open' || o.open === true || o.forever === true) length = Infinity;
    else if (lenOpt) {
      const d = parseDur(lenOpt);
      if (d) length = d.secs || (60 * d.beats) / tempo;
      else warn(sc.line, `scene length "${lenOpt}" should be beats (length=16) or seconds (length=30s)`);
    }
    if (length == null) {
      if (anyFinite) length = finiteEnd;
      else if (isLast) length = Infinity;
      else {
        length = 30;
        if (partsInfo.length) warn(sc.line, `scene "${sc.name || si + 1}" only loops; give it a length, like length=32 (beats) or length=40s. Using 30 seconds.`);
      }
    }
    if (length === Infinity) { if (!isLast) { warn(sc.line, 'only the last scene can go on forever'); length = 60; } else meta.open = true; }
    const sceneEnd = length === Infinity ? HORIZON : length;
    const clipped = Object.create(null);
    for (const pi of partsInfo) {
      if (pi.echo) continue;
      const res = results[pi.voice.name];
      if (res.loops || res.end > sceneEnd + 1e-6) {
        results[pi.voice.name] = performPart(pi.items, envFor(pi, sceneEnd));
        clipped[pi.voice.name] = !!res.loops;
      }
    }

    // velocities, from each part's dynamics
    for (const pi of partsInfo) {
      if (pi.echo) continue;
      const res = results[pi.voice.name];
      const v = voices[pi.voice.index];
      const curve = dynCurve(res.dyn, carryDyn[v.name] != null ? carryDyn[v.name] : v.dyn, res.end);
      const jr = rng(hash(meta.seed, 'feel', v.name, si));
      for (const e of res.events) {
        e.vel = velocityOf(e, curve, v, jr());
        e.vel2 = clamp(curve(e.t + e.d * 0.98) * (e.vel / Math.max(0.01, curve(e.t))), 0.02, 1);
      }
      carryDyn[v.name] = curve.final;
    }

    // echoes, in dependency order
    const pendingEcho = partsInfo.filter((pi) => pi.echo);
    let guard = 0;
    while (pendingEcho.length && guard++ < partsInfo.length + 1) {
      let resolved = 0;
      for (let k = pendingEcho.length - 1; k >= 0; k--) {
        const pi = pendingEcho[k];
        const src = results[pi.echo.source];
        if (!src) {
          if (!doc.voiceByName[pi.echo.source]) { warn(pi.p.line, `echo: there is no voice "${pi.echo.source}"`); pendingEcho.splice(k, 1); resolved++; }
          else if (!sc.partByVoice[pi.echo.source]) { warn(pi.p.line, `echo: "${pi.echo.source}" doesn't play in this scene`); pendingEcho.splice(k, 1); resolved++; }
          continue;
        }
        const res = makeEcho(src, pi.echo, voices[pi.voice.index], { seed: meta.seed, sceneIndex: si, start, vary: take.vary, line: pi.p.line }, sceneEnd);
        if (pi.echo.keep < 1) res.rolled = true;
        if (pi.pre && pi.pre.length) {
          const pre = performPart(pi.pre, envFor(pi, sceneEnd));
          res.params = pre.params; res.looks = pre.looks;
        }
        results[pi.voice.name] = res;
        pendingEcho.splice(k, 1);
        resolved++;
      }
      if (!resolved) break;
    }
    for (const pi of pendingEcho) {
      warn(pi.p.line, `echo: "${pi.voice.name}" waits on "${pi.echo.source}", which forms a cycle or never resolves`);
    }

    for (const pi of partsInfo) {
      const res = results[pi.voice.name];
      if (!res) continue;
      const v = voices[pi.voice.index];
      const jr = rng(hash(meta.seed, 'loose', v.name, si));
      for (const e of res.events) {
        const loose = e.loose != null ? e.loose : v.loose;
        e.tj = (jr() - 0.5) * 0.03 * loose * (CONTINUOUS[INSTRUMENTS[e.inst].fam] ? 0.5 : 1);
        if (e.t === 0 && e.tj < 0) e.tj = 0;
      }
      if (res.events.length) carryInst[v.name] = res.events[res.events.length - 1].inst;
      const built = buildSounds(res.events, v, v.fam, v.written, { swap: take.swap[v.name] }, res.peds);
      const limit = start + sceneEnd;
      for (const s of built) {
        s.lead = lead.has(v.name);
        s.t += start;
        if (length !== Infinity && s.t >= limit + 0.02) continue;
        if (clipped[v.name] && s.t + s.d > limit + 0.4) s.d = Math.max(0.05, limit + 0.4 - s.t);
        sounds.push(s);
      }
      for (const pm of res.params) params.push({ v: v.index, t: start + pm.t, p: pm.p, val: pm.v, ramp: pm.ramp });
      for (const lk of res.looks) looks.push({ t: start + lk.t, look: lk.look, fade: lk.fade });
      for (const mg of res.margins) margins.push({ t: start + mg.t, text: mg.text, v: v.index });
      for (const mk of res.marks) if (mk < sceneEnd) marks.push(start + mk);
      for (const c of res.chance) chance.push(c);
      if (res.chance.length || res.rolled) rolls.push({ v: v.index, scene: si });
    }
    marks.push(start);
    scenes.push({ name: sc.name, t: start, end: start + sceneEnd, tempo, key: key.name, index: si, lead: [...lead], stay: o.stay === true && length !== Infinity, open: length === Infinity });
    prevEnd = start + sceneEnd;
  });

  // sample vib / bright at each sound's start from the automation
  sounds.sort((a, b) => a.t - b.t || a.v - b.v || a.pts[0][1] - b.pts[0][1]);
  params.sort((a, b) => a.t - b.t || a.v - b.v || (a.p < b.p ? -1 : a.p > b.p ? 1 : 0) || a.val - b.val);
  const paramAt = makeParamReader(voices, params);
  sounds.forEach((s, i) => {
    s.id = i;
    s.vib = paramAt(s.v, 'vib', s.t);
    s.bright = paramAt(s.v, 'bright', s.t);
    s.seed = hash(meta.seed, s.v, round(s.t - meta.wait, 3), s.pts[0][1]);   // waiting never changes the performance
    s.muted = voices[s.v].muted;
  });
  looks.sort((a, b) => a.t - b.t);
  margins.sort((a, b) => a.t - b.t);
  const markList = [...new Set(marks.map((m) => round(m, 2)))].sort((a, b) => a - b);
  const chanceList = [...new Set(chance.map((c) => round(c, 1)))].sort((a, b) => a - b);

  let lo = 127, hi = 0;
  for (const s of sounds) {
    if (s.fam === 'ambient') continue;
    for (const p of s.pts) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
  }
  if (lo > hi) { lo = 48; hi = 84; }
  let tail = 0;
  for (const s of sounds) tail = Math.max(tail, s.t + s.d);
  const duration = meta.open ? Infinity : Math.max(prevEnd, Math.min(tail, prevEnd + 6));

  const picture = doc.picture ? buildPicture(doc.picture, { voices, scenes, duration }, warn) : null;

  return {
    language: LANGUAGE_VERSION, meta, voices, picture, sounds, params, looks, margins, marks: markList, scenes, chance: chanceList, rolls,
    hasLead: sounds.some(s => s.lead), take, duration, range: [lo, hi], warnings, hash: fnv(String(text)).toString(36),
  };
}

function parseEcho(toks, line, warn, tempo) {
  const words = toks.map((t) => (t.kind === 'word' ? t.s : t.kind === 'punct' ? t.s : '')).join(' ').trim().split(/\s+/);
  const e = { source: (words[0] || '').toLowerCase(), late: 1, lateSecs: null, transpose: 0, keep: 1, soft: 1, inst: null };
  for (let i = 1; i < words.length; i++) {
    const w = words[i].toLowerCase();
    let m;
    if (w === 'late' || w === 'after' || w === 'delay') {
      const d = parseDur(words[++i]);
      if (d) { if (d.secs) e.lateSecs = d.secs; else e.late = d.beats; }
      else warn(line, 'echo: "late" wants a duration, like late 2 or late 1.5s');
    } else if ((m = /^([+-]\d+|0)(oct)?$/.exec(w))) e.transpose += parseInt(m[1], 10) * (m[2] ? 12 : 1);
    else if (w === 'keep') {
      const raw = words[++i];
      let v = parseFloat(raw);
      if (!Number.isFinite(v)) { warn(line, 'echo: "keep" wants a percentage or number, like keep 60% or keep 0.6'); e.keep = 1; }
      else { if (v > 1) v /= 100; e.keep = clamp(v, 0, 1); }
    }
    else if ((m = /^keep(\d+)%?$/.exec(w))) e.keep = clamp(parseInt(m[1], 10) / 100, 0, 1);
    else if (DYN[w] != null) e.soft = DYN[w] / DYN.mf;
    else if (w === 'soft' || w === 'softer') e.soft = 0.7;
    else if (w === 'loud' || w === 'louder') e.soft = 1.25;
    else if (/^\d+%$/.test(w)) e.keep = clamp(parseInt(w, 10) / 100, 0, 1);
    else if (w) warn(line, `echo: I don't know "${words[i]}"`);
  }
  if (e.lateSecs == null) e.lateSecs = (60 * e.late) / tempo;
  return e;
}

function makeEcho(src, spec, voice, env, sceneEnd) {
  const r0 = rng(hash(env.seed, 'echo', voice.name, env.sceneIndex));
  const streams = {};
  const randAt = (abs) => {
    let e = 0;
    while (e < env.vary.length && env.vary[e].t <= abs + 1e-9) e++;
    if (!e) return r0();
    if (!streams[e]) streams[e] = rng(hash(env.vary[e - 1].seed, 'echo', voice.name, env.sceneIndex, e));
    return streams[e]();
  };
  const events = [];
  const slurMap = {};
  for (const e of src.events) {
    const t = e.t + spec.lateSecs;
    if (t >= sceneEnd + spec.lateSecs) continue;
    if (spec.keep < 1 && randAt(env.start + t) >= spec.keep) continue;
    const vel = e.vel != null ? e.vel : DYN.mp;
    const ne = Object.assign({}, e, { t, midis: e.midis.map((m) => m + spec.transpose), inst: voice.written, ped: e.ped,
      slur: e.slur != null ? (slurMap[e.slur] = slurMap[e.slur] || 1000 + e.slur) : null,
      via: { echo: spec.source, transpose: spec.transpose, line: env.line } });
    ne.vel = clamp((e.vel != null ? e.vel : vel) * spec.soft, 0.02, 1);
    ne.vel2 = clamp((e.vel2 != null ? e.vel2 : vel) * spec.soft, 0.02, 1);
    events.push(ne);
  }
  const peds = {};
  for (const k of Object.keys(src.peds)) peds[k] = src.peds[k] + spec.lateSecs;
  return { events, dyn: [], params: [], margins: [], looks: [], marks: [], loops: false, end: src.end + spec.lateSecs, chance: [], peds, velocities: true };
}

function makeParamReader(voices, params) {
  const by = Object.create(null);
  for (const p of params) { const k = p.v + ':' + p.p; (by[k] = by[k] || []).push(p); }
  for (const k of Object.keys(by)) by[k].sort((a, b) => a.t - b.t);
  return function (v, name, t) {
    const list = by[v + ':' + name];
    let val = voices[v][name];
    if (!list) return val;
    let from = val;
    for (const p of list) {
      if (p.t > t) break;
      if (p.ramp > 0 && t < p.t + p.ramp) return from + (p.val - from) * ((t - p.t) / p.ramp);
      from = p.val;
      val = p.val;
    }
    return val;
  };
}

/* --------------------------------------------------------------- the picture */
// picture: the composer's own drawing, kept in the score with the music. Every line is one
// thing, back to front, in a frame 1600 wide and 900 high. It is only ever read as shapes,
// colours and times: nothing in it can run, load or link to anything.

const PICTURE_KINDS = {
  view: [], sky: [], stars: ['n'], rain: ['n'], snow: ['n'], mist: ['y', 'h'],
  circle: ['x', 'y', 'r', 'r2'], rect: ['x', 'y', 'w', 'h', 'r'], line: null, path: ['x', 'y'],
  water: ['y'], ridge: [], notes: [], flock: [],
};
const PICTURE_SHAPES = ['light', 'star', 'dash', 'bird', 'ring', 'dot', 'leaf', 'thread'];
const PICTURE_KEYS = {
  numbers: ['alpha', 'size', 'turn', 'trace', 'x', 'y'],           // may change over time: alpha=0>1
  colours: ['fill', 'stroke', 'edge'],                             // may change over time: fill=#123>#456
  single: ['width', 'glow', 'fade', 'over', 'many', 'loose', 'base', 'height', 'far', 'rough', 'sway', 'now', 'speed', 'rise', 'fall', 'keep', 'mirror', 'smooth'],
  pairs: ['spread', 'drift', 'band'],
  times: ['from', 'to', 'whole'],
  voices: ['swing', 'pulse', 'hop'],
};
const PICTURE_LIMIT = { lines: 240, copies: 400, total: 2400, path: 8000 };

function pictureTokens(s) {
  const out = [], re = /([a-z][\w-]*)=("[^"]*"|\S+)|"([^"]*)"|(\S+)/gi;
  let m;
  while ((m = re.exec(s))) {
    if (m[1]) out.push({ key: m[1].toLowerCase(), val: m[2].replace(/^"|"$/g, '') });
    else if (m[3] != null) out.push({ str: m[3] });
    else out.push({ word: m[4] });
  }
  return out;
}

function pictureComment(s) {
  // Colours start with #, so here a comment is "//", or "#" with a space after it.
  let inStr = false;
  for (let i = 0; i < s.length; i++) {
    if (s[i] === '"') inStr = !inStr;
    if (inStr || (i && !/\s/.test(s[i - 1]))) continue;
    if ((s[i] === '/' && s[i + 1] === '/') || (s[i] === '#' && (i + 1 >= s.length || /\s/.test(s[i + 1])))) return s.slice(0, i);
  }
  return s;
}

function buildPicture(src, score, warn) {
  const items = [];
  let total = 0;
  const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
  const { voices, scenes, duration } = score;
  const names = voices.map((v) => v.name);

  const timeOf = (s, ln) => {
    // 1:20.5, 12s, scene3, scene3+4, scene3-1.5s, end, end-10
    s = String(s).trim().toLowerCase();
    let m;
    if ((m = /^(scene\s*(\d+)|end)\s*(?:([+-])\s*(\d+(?:\.\d+)?)s?)?$/.exec(s))) {
      let t;
      if (m[2]) {
        const sc = scenes[parseInt(m[2], 10) - 1];
        if (!sc) { warn(ln, `picture: there is no scene ${m[2]}; the piece has ${scenes.length}`); return null; }
        t = sc.t;
      } else t = isFinite(duration) ? duration : (scenes.length ? scenes[scenes.length - 1].t + 60 : 60);
      if (m[3]) t += (m[3] === '-' ? -1 : 1) * parseFloat(m[4]);
      return Math.max(0, t);
    }
    const t = parseClock(s);
    if (t == null) warn(ln, `picture: I can't read the time "${s}". Write 1:20.5, scene3, scene3+4 or end-10`);
    return t;
  };
  const numbersOf = (val, ln, key) => {
    const list = String(val).split('>').map((x) => parseFloat(x));
    if (list.some((x) => !isFinite(x))) { warn(ln, `picture: ${key}= wants a number, or numbers to move between: ${key}=0>1`); return null; }
    return list;
  };
  const colourOf = (val, ln, key) => {
    if (/^none$/i.test(val)) return 'none';
    const list = String(val).split('>').map((x) => x.split('/').map((c) => c.trim()));
    if (list.some((stop) => stop.length > 4 || stop.some((c) => !HEX.test(c)))) {
      warn(ln, `picture: ${key}= wants a colour: ${key}=#f0603a, #top/#bottom for a gradient, #from>#to to change over time`);
      return null;
    }
    return list;
  };
  const voicesOf = (val, ln) => {
    const pick = new Set();
    let lead = false;
    for (const n of String(val).toLowerCase().split('+').filter(Boolean)) {
      if (names.includes(n)) pick.add(names.indexOf(n));
      else if (n === 'lead' || n === 'melody') lead = true;
      else if (n === 'side') lead = 'side';
      else if (n === 'all') voices.forEach((v) => pick.add(v.index));
      else warn(ln, `picture: there is no voice "${n}". Voices: ${names.join(', ')}, or lead, side, all`);
    }
    return { v: [...pick], lead };
  };

  if (src.lines.length > PICTURE_LIMIT.lines) warn(src.line, `picture: only the first ${PICTURE_LIMIT.lines} lines are drawn`);
  for (const { text, line } of src.lines.slice(0, PICTURE_LIMIT.lines)) {
    const s = pictureComment(text).trim();
    if (!s) continue;
    const toks = pictureTokens(s);
    const kind = (toks[0].word || '').toLowerCase().replace(/:$/, '');
    if (!Object.prototype.hasOwnProperty.call(PICTURE_KINDS, kind)) {
      warn(line, `picture: I can't draw "${(toks[0].word || toks[0].key || '').slice(0, 30)}". Start the line with one of: ${Object.keys(PICTURE_KINDS).join(', ')}`);
      continue;
    }
    const it = { kind, line, from: 0, to: null, fade: null, at: null, seed: hash('picture', items.length, kind) };
    const nums = [], hexes = [], words = [], strs = [];
    let bad = false;
    for (const tk of toks.slice(1)) {
      if (tk.str != null) { strs.push(tk.str); continue; }
      if (tk.word != null) {
        if (HEX.test(tk.word)) hexes.push(tk.word);
        else if (/^-?\d+(\.\d+)?$/.test(tk.word)) nums.push(parseFloat(tk.word));
        else words.push(tk.word.toLowerCase());
        continue;
      }
      const { key, val } = tk;
      if (key === 'scene') {
        const m = /^(\d+)(?:-(\d+))?$/.exec(val), a = m && scenes[m[1] - 1], b = m && scenes[(m[2] || m[1]) - 1];
        if (a && b) { it.from = a.t; it.to = b.end; } else warn(line, `picture: scene=${val} should be like scene=2 or scene=2-4; the piece has ${scenes.length} scenes`);
      } else if (key === 'at') {
        const [a, b] = val.split('..');
        it.at = timeOf(a, line);
        if (b != null) it.at2 = timeOf(b, line);
        if (it.at == null) bad = true;
      } else if (PICTURE_KEYS.times.includes(key)) { const t = timeOf(val, line); if (t != null) it[key] = t; }
      else if (PICTURE_KEYS.numbers.includes(key)) { const v = numbersOf(val, line, key); if (v) it[key] = v; }
      else if (PICTURE_KEYS.colours.includes(key)) { const v = colourOf(val, line, key); if (v) it[key] = v; }
      else if (PICTURE_KEYS.single.includes(key)) {
        const v = parseFloat(val);
        if (isFinite(v)) it[key] = v; else warn(line, `picture: ${key}= wants a number`);
      } else if (PICTURE_KEYS.pairs.includes(key)) {
        const v = val.split(',').map(parseFloat);
        if (v.length <= 2 && v.every(isFinite)) it[key] = v; else warn(line, `picture: ${key}= wants one or two numbers: ${key}=400,60`);
      } else if (PICTURE_KEYS.voices.includes(key)) {
        const m = /^([^:]+)(?::(-?[\d.]+))?$/.exec(val);
        if (m) it[key] = { who: voicesOf(m[1], line), by: m[2] != null ? parseFloat(m[2]) : null };
      } else if (key === 'only') {
        // Follow only some notes: only=F# in any octave, only=F#4,A4 exactly there.
        const list = val.split(',').filter(Boolean).map((n) => { const c = noteCore(n); return c && c.len === n.length && !c.cents ? { m: c.pc + 12 * ((c.oct == null ? 4 : c.oct) + 1), any: c.oct == null } : null; });
        if (list.length && list.every(Boolean)) it.only = list; else warn(line, `picture: only=${val} should name notes: only=F# or only=F#4,A4`);
      } else if (key === 'on') it.on = val.toLowerCase();
      else warn(line, `picture: I don't know "${key}=" on a ${kind} line`);
    }
    if (it.at2 != null && it.at2 < it.at) [it.at, it.at2] = [it.at2, it.at];

    if (kind === 'sky') {
      if (!hexes.length) { warn(line, 'picture: sky wants colours from top to bottom: sky #17233f #3c4a6b #d08b63'); continue; }
      it.stops = hexes.slice(0, 6);
    } else if (kind === 'line') {
      if (nums.length < 4 || nums.length % 2) { warn(line, 'picture: line wants points: line 100 600 400 560 700 600'); continue; }
      it.pts = nums.slice(0, 200);
    } else if (kind === 'path') {
      const d = strs[0];
      if (!d) { warn(line, 'picture: path wants a drawing in quotes: path 300 500 "M0 0 L20 -40 L40 0 Z"'); continue; }
      if (d.length > PICTURE_LIMIT.path) { warn(line, `picture: this path is too long (${d.length} characters; up to ${PICTURE_LIMIT.path})`); continue; }
      if (!/^\s*[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE+\-.,\s]*$/.test(d)) { warn(line, 'picture: a path is written like the d="" of an SVG path: it starts with M and holds only letters like L C Q A Z and numbers'); continue; }
      it.d = d.trim();
      it.px = nums[0] || 0; it.py = nums[1] || 0;
    } else if (kind === 'ridge' || kind === 'notes') {
      const who = words.shift();
      if (!who) { warn(line, `picture: ${kind} wants the voices it follows: ${kind} lead, or ${kind} ${names.slice(0, 2).join('+') || 'tune'}`); continue; }
      it.who = voicesOf(who, line);
      if (kind === 'ridge') it.down = words.includes('down');
      else {
        const shape = words.find((w) => PICTURE_SHAPES.includes(w));
        const stray = words.find((w) => !PICTURE_SHAPES.includes(w));
        if (stray) warn(line, `picture: I don't have the note shape "${stray}". Use ${PICTURE_SHAPES.join(', ')}, or draw your own in quotes`);
        it.shape = shape || 'light';
        if (strs[0]) {
          if (/^\s*[Mm][MmLlHhVvCcSsQqTtAaZz0-9eE+\-.,\s]*$/.test(strs[0]) && strs[0].length <= PICTURE_LIMIT.path) { it.shape = 'own'; it.d = strs[0].trim(); }
          else warn(line, 'picture: a note shape is written like the d="" of an SVG path');
        }
      }
      if (hexes.length && !it.fill) it.fill = [[hexes[0]]];
    } else {
      if (kind === 'flock' && words[0]) it.who = voicesOf(words[0], line);
      const want = PICTURE_KINDS[kind];
      want.forEach((k, i) => { if (nums[i] != null) it['p' + k] = nums[i]; });
      if (hexes.length && !it.fill) it.fill = [hexes.slice(0, 4)];
      const need = { circle: 3, rect: 4, water: 1, mist: 2 }[kind] || 0;
      if (nums.length < need) { warn(line, `picture: ${kind} wants ${need} number${need > 1 ? 's' : ''}: ${kind} ${want.slice(0, need).join(' ')}`); continue; }
    }
    if (it.many != null) it.many = clamp(Math.round(it.many), 1, PICTURE_LIMIT.copies);
    total += it.many || 1;
    if (total > PICTURE_LIMIT.total) { warn(line, `picture: that is more than ${PICTURE_LIMIT.total} things to draw; I stop here`); break; }
    if (!bad) items.push(it);
  }
  if (!items.length) { warn(src.line, 'picture: there is nothing to draw yet. Start with a sky line: sky #17233f #d08b63'); return null; }
  return { items };
}

/* ------------------------------------------------------ comparing takes */

function signature(s) {
  const amp = (s.amp || []).map((p) => round(p[0], 3) + ':' + round(p[1], 3)).join(',');
  return s.v + '|' + s.inst + '|' + round(s.t, 3) + '|' + round(s.d, 3) + '|' +
    round(s.vel, 3) + '|' + (s.muted ? 1 : 0) + '|' + (s.lead ? 1 : 0) + '|' +
    s.pts.map((p) => round(p[1], 2)).join(',') + '|' + amp;
}
function paramSig(p) {
  return p.v + '|' + round(p.t, 3) + '|' + p.p + '|' + round(p.val, 4) + '|' + round(p.ramp || 0, 3);
}
function firstDifference(a, b) {
  let diff = Infinity;
  const n = Math.min(a.sounds.length, b.sounds.length);
  for (let i = 0; i < n; i++) {
    if (signature(a.sounds[i]) !== signature(b.sounds[i])) { diff = Math.min(diff, a.sounds[i].t, b.sounds[i].t); break; }
  }
  if (diff === Infinity && a.sounds.length !== b.sounds.length) {
    const s = a.sounds[n] || b.sounds[n];
    if (s) diff = s.t;
  }
  const ap = a.params || [], bp = b.params || [];
  const pn = Math.min(ap.length, bp.length);
  let pdiff = Infinity;
  for (let i = 0; i < pn; i++) {
    if (paramSig(ap[i]) !== paramSig(bp[i])) { pdiff = Math.min(ap[i].t, bp[i].t); break; }
  }
  if (pdiff === Infinity && ap.length !== bp.length) {
    const p = ap[pn] || bp[pn];
    if (p) pdiff = p.t;
  }
  return Math.min(diff, pdiff);
}

/* writes the take back into the file, so a version can be kept forever */
function writeTake(text, take, label) {
  const lines = String(text).replace(/\s+$/, '').split('\n').filter((l) => !/^(vary|swap|mute|moment)\s*:/.test(l.trim()) && !/^# ── (take|kept)/.test(l.trim()));
  const out = [];
  const swapEntries = Object.entries(take.swap || {}).filter(([, v]) => v);
  const muteEntries = Object.entries(take.mute || {}).filter(([, v]) => v);
  if ((take.vary && take.vary.length) || swapEntries.length || muteEntries.length || (take.moments && take.moments.length)) {
    out.push('', '# ── kept' + (label ? ': ' + label : '') + ' ──────────────────────────────');
    for (const v of take.vary || []) out.push(`vary: from ${clock(v.t, true)} seed ${v.seed}`);
    for (const [k, v] of swapEntries) out.push(`swap: ${k} ${v}`);
    for (const [k] of muteEntries) out.push(`mute: ${k}`);
    for (const m of take.moments || []) out.push(`moment: ${clock(m.t, true)}${m.label ? ' "' + m.label.replace(/"/g, "'") + '"' : ''}`);
  }
  return lines.join('\n') + out.join('\n') + '\n';
}

const API = {
  LANGUAGE_VERSION, HORIZON, WORLDS, PICTURE_KINDS, PICTURE_SHAPES, INSTRUMENTS, ALIASES, TEMPERAMENTS, DYN, MODES,
  compile, firstDifference, writeTake, parseKey, parseDur, parseClock, clock, midiName, instName, hash, rng, fnv,
  _internal: { pictureComment, tokenize, parseItems, readFile, dynCurve, shiftDiatonic, degreeOf },
};
if (typeof module !== 'undefined' && module.exports) module.exports = API;
root.MelodyLanguage = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
