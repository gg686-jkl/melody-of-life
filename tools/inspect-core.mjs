// Shared by the repository CLI and the self-contained Pages download.
import fs from 'node:fs';

export function inspect(L, roots, args = process.argv.slice(2)) {
  const strict = args.includes('--strict');
  const [file, voice, from = '0', to = '1e9'] = args.filter(a => a !== '--strict');
  if (!file || file === '--help') {
    console.log('Usage: node inspect.mjs score.mld [voice] [from] [to] [--strict]');
    console.log('--strict exits 1 for compiler warnings or an empty score. Range and silence hints are advisory.');
    if (!file) process.exitCode = 2;
    return;
  }
  const c = L.compile(fs.readFileSync(file, 'utf8'));
  console.log(`${c.meta.title}: ${L.clock(c.duration, true)}  ${c.sounds.length} sounds  ${c.warnings.length} warnings  chance at ${c.chance.length} points`);
  for (const w of c.warnings) console.log(`  ! line ${w.line}: ${w.msg}`);
  for (const s of c.scenes) console.log(`  scene ${String(s.index + 1).padStart(2)} ${L.clock(s.t, true).padStart(8)} → ${L.clock(s.end, true).padStart(8)}  ${s.name}${c.hasLead ? '  ·  ' + (s.lead.join(' + ') || 'melody rests') : ''}`);
  const by = {};
  for (const s of c.sounds) (by[c.voices[s.v].name] = by[c.voices[s.v].name] || []).push(s);
  // Say when a whole scene goes quiet before it ends: sometimes meant, sometimes a part that ran out early.
  for (const sc of c.scenes) {
    const audible = c.sounds.filter((x) => !x.muted && x.t < sc.end - 0.01);
    const quiet = audible.length ? Math.max(...audible.map((x) => x.t + x.d)) : sc.t;
    if (sc.end - quiet >= 1.5 && quiet >= sc.t - 0.01) {
      const fromNow = L.clock(Math.max(quiet, sc.t), true);
      console.log(`  ~ scene ${sc.index + 1} "${sc.name}": every voice stops at ${fromNow}, ${(sc.end - Math.max(quiet, sc.t)).toFixed(1)}s before the scene ends. Meant as a silence? Then keep it.`);
    }
  }
  const AMBIENT = new Set(['room', 'tick']);
  for (const v of c.voices) {
    const list = by[v.name] || [];
    const plays = v.sample ? `${v.inst} ${v.sample}` : AMBIENT.has(v.inst) ? `${v.inst} (ambient)` : `${v.inst} (synthesized)`;
    console.log(`  ${v.name.padEnd(9)} ${plays.padEnd(22)} ${String(list.length).padStart(4)} sounds  first ${list[0] ? L.clock(list[0].t, true) : '-'}  last ends ${list.length ? L.clock(Math.max(...list.map((s) => s.t + s.d)), true) : '-'}`);
  }
  // A note far from every recording is that recording stretched; count them.
  const lowest = { upright: 21, solo: 55, violins: 55, violas: 48, cellos: 36, bass: 28, pizz: 28, ensemble: 28, flute: 60, harp: 28, glock: 60 };
  const rootsOf = (name) => name === 'ensemble' ? ['bass', 'cellos', 'violas', 'violins'].flatMap(rootsOf) : (roots[name] || []).map((k) => Math.round(Number(k)));
  for (const v of c.voices) {
    const r = v.sample ? rootsOf(v.sample) : [];
    if (!r.length) continue;
    const lo = Math.max(lowest[v.sample] ?? 0, Math.min(...r) - 2), hi = Math.max(...r) + 2;
    const first = Math.min(...r), last = Math.max(...r);
    let below = [], above = [], down = 0, up = 0;
    const sceneAt = (t) => {
      const sc = c.scenes.find((x) => t >= x.t - 1e-6 && t < x.end + 1e-6) || c.scenes[c.scenes.length - 1];
      return sc ? sc.index + 1 : null;
    };
    const where = (h) => {
      const parts = [];
      if (h.scene != null) parts.push(`scene ${h.scene}`);
      parts.push(`@ ${L.clock(h.t, true)} ${L.midiName(h.midi)}`);
      if (h.line != null) parts.push(`(line ${h.line})`);
      return parts.join(' ');
    };
    const detail = (hits) => {
      const firstFew = hits.slice(0, 3);
      const worst = hits.reduce((a, b) => (b.dist > a.dist ? b : a));
      const shown = firstFew.map(where).join(', ');
      return firstFew.includes(worst) ? `at ${shown}` : `at ${shown} · furthest: ${where(worst)}`;
    };
    for (const s of by[v.name] || []) for (const pt of s.pts) {
      const t = s.t + pt[0];
      if (pt[1] < lo) {
        const dist = Math.round(first - pt[1]);
        down = Math.max(down, dist);
        below.push({ t, midi: pt[1], dist, scene: sceneAt(t), line: s.line });
      } else if (pt[1] > hi) {
        const dist = Math.round(pt[1] - last);
        up = Math.max(up, dist);
        above.push({ t, midi: pt[1], dist, scene: sceneAt(t), line: s.line });
      }
    }
    const n = (k) => k + (k === 1 ? ' note' : ' notes');
    if (below.length) {
      console.log(`  ~ ${v.name}: ${n(below.length)} below ${L.midiName(lo)}, up to ${down} semitones under the lowest recording (${L.midiName(first)}). Listen to them.`);
      console.log(`      ${detail(below)}`);
    }
    if (above.length) {
      console.log(`  ~ ${v.name}: ${n(above.length)} above ${L.midiName(hi)}, up to ${up} semitones over the highest recording (${L.midiName(last)}). Listen to them.`);
      console.log(`      ${detail(above)}`);
    }
  }
  if (voice) {
    const f = parseFloat(from), t = parseFloat(to);
    for (const s of by[voice] || []) {
      if (s.t < f || s.t > t) continue;
      console.log(`    ${L.clock(s.t, true).padStart(8)} d=${s.d.toFixed(2).padStart(6)} vel=${s.vel.toFixed(2)} ${s.inst} ${s.pts.map((p) => L.midiName(p[1]) + (p[0] ? '@' + p[0].toFixed(2) : '')).join(' ')}  amp ${s.amp.map((a) => a[1].toFixed(2)).join(',')}`);
    }
  }
  console.log('  margins:', c.margins.map((m) => `${L.clock(m.t)} ${m.text}`).join(' | '));
  if (strict && (c.warnings.length || !c.sounds.length)) process.exitCode = 1;
}
