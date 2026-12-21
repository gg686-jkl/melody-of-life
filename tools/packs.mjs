// Bundle a common opening for the four public scores. The client requests
// the same files regardless of the notes in a listener's private score.
import L from '../src/language.js';

export function splitBank(bank, pieces) {
  const opening = {}, rest = structuredClone(bank);
  function add(name, pitch) {
    const keys = Object.keys(bank[name]);
    const key = keys.reduce((a, b) => Math.abs(pitch - a) <= Math.abs(pitch - b) ? a : b);
    (opening[name] ??= {})[key] = bank[name][key];
    delete rest[name][key];
  }
  for (const piece of pieces) {
    const c = L.compile(piece.text);
    for (const s of c.sounds) {
      if (s.t > 12) break;
      const v = c.voices[s.v];
      if (!v.sample || v.written !== s.inst) continue;
      for (const [, pitch] of s.pts) {
        if (v.sample === 'ensemble') {
          add(pitch < 41 ? 'bass' : pitch < 55 ? 'cellos' : pitch < 68 ? 'violas' : 'violins', pitch);
        } else if (v.sample === 'cymbal') add(s.acc ? 'crash' : 'roll', 60);
        else if (v.sample === 'drum') { add('drum', 36); add('drum2', 36); }
        else {
          add(v.sample, pitch);
          if (v.sample === 'pipes') add('plenum', pitch);
          if (v.sample === 'horns') add('brass', pitch);
          if (v.sample === 'upright' && s.vel > 0.49 && pitch >= 49) add('upright2', pitch);
          if (v.sample === 'solo') add('strong', pitch);
        }
      }
    }
  }
  return [opening, rest];
}
