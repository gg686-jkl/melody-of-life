// Prints what a .mld compiles to: scenes, warnings, and each voice's first events.
// usage: node tools/inspect.mjs pieces/01-two-floors.mld [voice] [from] [to]
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const L = require('../src/language.js');
const [file, voice, from = '0', to = '1e9'] = process.argv.slice(2);
const c = L.compile(fs.readFileSync(file, 'utf8'));
console.log(`${c.meta.title}: ${L.clock(c.duration, true)}  ${c.sounds.length} sounds  ${c.warnings.length} warnings  chance at ${c.chance.length} points`);
for (const w of c.warnings) console.log(`  ! line ${w.line}: ${w.msg}`);
for (const s of c.scenes) console.log(`  scene ${String(s.index + 1).padStart(2)} ${L.clock(s.t, true).padStart(8)} → ${L.clock(s.end, true).padStart(8)}  ${s.name}${c.hasLead ? '  ·  ' + (s.lead.join(' + ') || 'melody rests') : ''}`);
const by = {};
for (const s of c.sounds) (by[c.voices[s.v].name] = by[c.voices[s.v].name] || []).push(s);
for (const v of c.voices) {
  const list = by[v.name] || [];
  const plays = v.sample ? `${v.inst} ${v.sample}` : `${v.inst} (synthesized)`;
  console.log(`  ${v.name.padEnd(9)} ${plays.padEnd(22)} ${String(list.length).padStart(4)} sounds  first ${list[0] ? L.clock(list[0].t, true) : '-'}  last ends ${list.length ? L.clock(Math.max(...list.map((s) => s.t + s.d)), true) : '-'}`);
}
if (voice) {
  const f = parseFloat(from), t = parseFloat(to);
  for (const s of by[voice] || []) {
    if (s.t < f || s.t > t) continue;
    console.log(`    ${L.clock(s.t, true).padStart(8)} d=${s.d.toFixed(2).padStart(6)} vel=${s.vel.toFixed(2)} ${s.inst} ${s.pts.map((p) => L.midiName(p[1]) + (p[0] ? '@' + p[0].toFixed(2) : '')).join(' ')}  amp ${s.amp.map((a) => a[1].toFixed(2)).join(',')}`);
  }
}
console.log('  margins:', c.margins.map((m) => `${L.clock(m.t)} ${m.text}`).join(' | '));
