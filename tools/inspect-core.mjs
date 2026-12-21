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
  const by = {};
  for (const s of c.sounds) (by[c.voices[s.v].name] = by[c.voices[s.v].name] || []).push(s);
  const silenceHints = [], rangeHints = [];
  // Say when a whole scene goes quiet before it ends: sometimes meant, sometimes a part that ran out early.
  for (const sc of c.scenes) {
    const audible = c.sounds.filter((x) => !x.muted && x.t < sc.end - 0.01);
    const quiet = audible.length ? Math.max(...audible.map((x) => x.t + x.d)) : sc.t;
    if (sc.end - quiet >= 1.5 && quiet >= sc.t - 0.01) {
      const fromNow = L.clock(Math.max(quiet, sc.t), true);
      silenceHints.push(`  ~ scene ${sc.index + 1} "${sc.name}": every voice stops at ${fromNow}, ${(sc.end - Math.max(quiet, sc.t)).toFixed(1)}s before the scene ends. Meant as a silence? Then keep it.`);
    }
  }
  // A pedal left down at the end of a scene keeps the old harmony ringing under the new one.
  const pedalHints = [];
  for (const v of c.voices) for (const sc of c.scenes.slice(1)) {
    const mine = (by[v.name] || []).filter((s) => s.fam === 'struck' && !s.muted);
    if (!mine.some((s) => s.t >= sc.t - 0.05 && s.t < sc.end)) continue;
    const rung = mine.filter((s) => s.t < sc.t - 0.05 && s.t + s.d > sc.t + 1.5);
    if (rung.length) pedalHints.push(`  ~ ${v.name}: the pedal is still down when scene ${sc.index + 1} begins, so ${[...new Set(rung.map((s) => L.midiName(s.pts[0][1])))].slice(0, 6).join(' ')} ${rung.length > 1 ? 'ring' : 'rings'} on under it for ${(Math.max(...rung.map((s) => s.t + s.d)) - sc.t).toFixed(1)}s. End the scene before with unped if you don't want that.`);
  }
  // A note far from every recording is that recording stretched; count them.
  const lowest = { upright: 21, solo: 55, violins: 55, violas: 48, cellos: 36, bass: 28, pizz: 28, ensemble: 28, flute: 60, harp: 28, glock: 60, pipes: 24, horns: 34, spic: 55, pluck: 55, spics: 28 };
  const rootsOf = (name) => name === 'ensemble' ? ['bass', 'cellos', 'violas', 'violins'].flatMap(rootsOf) : name === 'spics' ? ['cbsp', 'vcsp', 'vasp', 'vnsp'].flatMap(rootsOf) : (name === 'pipes' ? [...(roots.pipes || []), ...(roots.plenum || [])] : ['cymbal', 'drum'].includes(name) ? [] : roots[name] || []).map((k) => Math.round(Number(k)));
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
      if (h.via) {
        // An echo moved this note: name the written pitch and the echo that moved it.
        const tr = h.via.transpose, by = tr > 0 ? `raised by echo +${tr}` : tr < 0 ? `lowered by echo ${tr}` : 'echoed';
        parts.push(`(from ${h.via.echo} ${L.midiName(h.midi - tr)}${h.line != null ? ', line ' + h.line : ''}, ${by}${h.via.line != null ? ', line ' + h.via.line : ''})`);
      } else if (h.line != null) parts.push(`(line ${h.line})`);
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
        below.push({ t, midi: pt[1], dist, scene: sceneAt(t), line: s.line, via: s.via });
      } else if (pt[1] > hi) {
        const dist = Math.round(pt[1] - last);
        up = Math.max(up, dist);
        above.push({ t, midi: pt[1], dist, scene: sceneAt(t), line: s.line, via: s.via });
      }
    }
    const n = (k) => k + (k === 1 ? ' note' : ' notes');
    if (below.length) {
      rangeHints.push(`  ~ ${v.name}: ${n(below.length)} below ${L.midiName(lo)}, up to ${down} semitones under the lowest recording (${L.midiName(first)}). Listen to them.`);
      rangeHints.push(`      ${detail(below)}`);
    }
    if (above.length) {
      rangeHints.push(`  ~ ${v.name}: ${n(above.length)} above ${L.midiName(hi)}, up to ${up} semitones over the highest recording (${L.midiName(last)}). Listen to them.`);
      rangeHints.push(`      ${detail(above)}`);
    }
  }

  const count = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
  const nRange = rangeHints.filter((l) => l.startsWith('  ~')).length;
  console.log(`${c.meta.title}: ${L.clock(c.duration, true)}  ${c.sounds.length} sounds  ${count(c.warnings.length, 'warning')} · ${count(nRange, 'range hint')} · ${count(silenceHints.length, 'silence hint')}  chance at ${c.chance.length} points`);
  for (const w of c.warnings) console.log(`  ! line ${w.line}: ${w.msg}`);
  for (const s of c.scenes) console.log(`  scene ${String(s.index + 1).padStart(2)} ${L.clock(s.t, true).padStart(8)} → ${L.clock(s.end, true).padStart(8)}  ${s.name}${c.hasLead ? '  ·  ' + (s.lead.join(' + ') || 'melody rests') : ''}`);
  for (const l of silenceHints) console.log(l);
  for (const l of pedalHints) console.log(l);
  const AMBIENT = new Set(['room', 'tick']);
  for (const v of c.voices) {
    const list = by[v.name] || [];
    const plays = v.sample ? `${v.inst} ${v.sample}` : AMBIENT.has(v.inst) ? `${v.inst} (ambient)` : `${v.inst} (synthesized)`;
    console.log(`  ${v.name.padEnd(9)} ${plays.padEnd(22)} ${String(list.length).padStart(4)} sounds  first ${list[0] ? L.clock(list[0].t, true) : '-'}  last ends ${list.length ? L.clock(Math.max(...list.map((s) => s.t + s.d)), true) : '-'}`);
  }
  for (const l of rangeHints) console.log(l);

  // What chance actually chose: the notes this seed resolved, for every part that rolled (wander, vary, { | }, ?, echo keep).
  if (c.rolls && c.rolls.length) {
    console.log(`  chance, as seed ${c.meta.seed} rolled it (change seed: to hear another take):`);
    const LIMIT = 24;
    for (const r of c.rolls) {
      const sc = c.scenes[r.scene], v = c.voices[r.v];
      const mine = c.sounds.filter((x) => x.v === r.v && x.t >= sc.t - 1e-6 && x.t < sc.end - 1e-6);
      const steps = [];
      for (const x of mine) {
        const names = x.pts.filter((p, j) => !j || p[1] !== x.pts[j - 1][1]).map((p) => L.midiName(p[1]));
        const last = steps[steps.length - 1];
        if (last && Math.abs(last.t - x.t) < 0.02 && names.length === 1) last.names.push(names[0]);   // a chord
        else steps.push({ t: x.t, names: names.length > 1 ? [names.join('~')] : names, muted: x.muted });
      }
      const shown = steps.slice(0, LIMIT).map((st) => st.names.join('+') + (st.muted ? '(muted)' : '')).join(' ');
      const more = steps.length > LIMIT ? ` … +${steps.length - LIMIT} more (inspect ${v.name} ${sc.t.toFixed(1)} ${sc.end.toFixed(1)} for times)` : '';
      console.log(`    ${v.name} · scene ${sc.index + 1} "${sc.name}" ${L.clock(sc.t, true)}: ${shown || '(every note left out)'}${more}`);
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
