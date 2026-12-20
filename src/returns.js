// A return belongs to the performance, not its notation. Keep enough
// spectral frames to recognize a phrase without retaining the recording.
(function (root) {
'use strict';
const ear = typeof module !== 'undefined' && module.exports ? require('./ear.js') : root.MelodyEar;
const { HZ, BEFORE, AFTER, MEMORY, MIN_MATCH, time, note } = ear;

// A slow, playable reduction. Combine successive sightings of a pitch.
// Treat the short loud peaks as clues, not a transcription of a voice.
function line(frames, bottom) {
  const runs = [];
  for (const f of frames) {
    let m = f.peak;
    if (m != null) {
      while (m < bottom) m += 12;
      while (m > bottom + 19) m -= 12;
    }
    const last = runs.at(-1);
    if (last && last.m === m) last.n++;
    else runs.push({m, n: 1});
  }
  return runs.map(({m, n}) => (m == null ? '_' : note(m)) + ':' + n).join(' ');
}

// Pitch classes prominent in both continuations can carry a held part.
// Favor the weaker of the two sightings, so a loud note heard just once
// cannot win. Avoid sustained semitone clusters in the lower register.
function common(a, b) {
  const weight = frames => {
    const w = Array(12).fill(0);
    for (const f of frames) if (f.peak != null) w[f.peak % 12]++;
    return w;
  };
  // If they start alike, listen for what they still have in common
  // *after* they separate, rather than doubling the identical pickup.
  const fork = a.findIndex((x,i) => x.peak !== b[i].peak);
  const start = fork > 0 ? fork : 0;
  const earlier = weight(a.slice(start)), now = weight(b.slice(start));
  const order = earlier.map((v, pc) => ({pc, n: Math.min(v, now[pc])}))
    .filter(x => x.n > 0).sort((x,y) => y.n - x.n);
  const held = [];
  for (const {pc} of order) {
    const m = 43 + (pc + 5) % 12;
    if (held.every(v => Math.abs(v - m) >= 3 && Math.abs(v - m) < 11)) held.push(m);
    if (held.length === 2) break;
  }
  return held.sort((a,b) => a-b);
}

function reply(memory) {
  const { earlier, now, old, at } = memory;
  const a = earlier.slice(-AFTER), b = now.slice(-AFTER);
  const held = common(a,b);
  const chord = held.length ? '[' + held.map(note).join(' ') + ']' : '';
  const exclusive = (x,y) => x.find(f => f.peak != null &&
    !y.some(g => g.peak != null && g.peak % 12 === f.peak % 12))?.peak;
  const low = exclusive(a,b), high = exclusive(b,a);
  const close = low == null || high == null ? '' : `
scene "what each kept" length=9 lead=here look=late
  then: mp ${note(43 + (low + 5) % 12)}:7
  here: _:1 p ${note(67 + (high + 5) % 12)}:6${chord ? '\n  still: ' + chord + ':7(ppp<pp>ppp)' : ''}
`;
  const anchor = chord ? '\n  still: ' + chord + ':12(ppp<p>ppp)' : '';
  return `melody: 1
title: What came back · ${time(at)}
subtitle: two continuations, slowed down
by: Melody of Life
tempo: 112
room: night 1.15
notes: |
  At ${time(at)}, the last five seconds recalled a passage ending at ${time(old)}.
  A quarter second of sound becomes one beat. The strongest peaks may
  belong to any player or to a harmonic. The harp takes the earlier
  turn and the piano takes the later one. Then they play together.
  ${held.length ? 'The strings hold ' + held.map(note).join(' and ') + ', drawn from both turns.' : 'No pitch class stood out in both turns, so the strings rest.'}

voice then: harp sample=harp vol=0.98 pan=-0.26 space=0.52
voice here: piano sample=upright vol=1.18 pan=0.19 space=0.46
voice still: strings sample=ensemble vol=0.63 space=0.73
phrase before: ${line(a, 44)}
phrase after: ${line(b, 60)}

scene "then" length=12 lead=then look=sea
  then: mp before

scene "now" length=12 lead=here look=amber
  here: mp after${anchor}

scene "both" length=16 lead=here look=dawn
  then: p before
  here: mp after${anchor}
${close}`;
}

function snapshot(frames, m, origin = 0) {
  const cut = i => frames.slice(i - BEFORE, i + AFTER);
  return { old: m.old + origin, at: m.at + origin, earlier: cut(m.old), now: cut(m.at),
    match: m.match, next: ear.compare(frames, m) };
}

class Listener {
  constructor() { this.reset(); }
  reset(origin = 0) {
    this.origin = Math.round(origin * HZ);
    this.frames = [];
    this.pending = null;
    this.last = -Infinity;
  }
  push(f) {
    this.frames.push(f);
    if (this.frames.length > MEMORY + BEFORE + AFTER) {
      this.frames.shift();
      this.origin++;
      if (this.pending) { this.pending.old--; this.pending.at--; }
    }
    const end = this.frames.length;
    // Commit before seeing the next three seconds. No re-ranking.
    if (this.pending) {
      if (end < this.pending.at + AFTER) return;
      const result = snapshot(this.frames, this.pending, this.origin);
      this.pending = null;
      return result;
    }
    const t = end + this.origin;
    if (t % 2 || t - this.last < BEFORE + AFTER) return;
    const m = ear.recall(this.frames, end);
    if (m && m.match >= MIN_MATCH) {
      this.pending = m;
      this.last = t;
    }
  }
  expectation() {
    const m = this.pending;
    if (!m) return null;
    return {
      at: (m.at + this.origin)/HZ, old: (m.old + this.origin)/HZ,
      approach: ear.trace(this.frames, m.at - BEFORE, m.at, this.origin),
      expected: ear.trace(this.frames, m.old, m.old + AFTER, this.origin),
    };
  }
}

function describe(m) {
  return { at: m.at/HZ, old: m.old/HZ,
    expected: ear.trace(m.earlier, BEFORE, BEFORE + AFTER, m.old - BEFORE),
    actual: ear.trace(m.now, BEFORE, BEFORE + AFTER, m.at - BEFORE),
    shared: common(m.earlier.slice(-AFTER), m.now.slice(-AFTER)).map(note),
    score: reply(m) };
}

const api = { Listener, describe, snapshot, reply };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
else root.MelodyReturns = api;
})(globalThis);
