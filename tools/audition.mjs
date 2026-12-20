// One run for the exact score being delivered. No downloads or package installs.
// Keep potentially personal audio and diagnostics out of the project directory.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import L from '../src/language.js';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tools = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const compare = args.length === 3 && args[1] === '--compare';
if (args.includes('--help') || args[0] === '--compare' || (args.length !== 1 && !compare)) {
  console.log('Usage: node tools/audition.mjs draft.mld [--compare previous.wav]');
  console.log('Exit 0: rendered and analyzed. 1: inspection failed. 2: render failed. 3: audio exists but analysis incomplete.');
  process.exit(args.includes('--help') ? 0 : 1);
}
const score = path.resolve(args[0]);
const previous = compare ? path.resolve(args[2]) : null;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-audition-'));
const wav = path.join(dir, 'draft.wav');
console.log('Node ' + process.versions.node + ' · private working files: ' + dir);

function run(name, tool, params, show = false) {
  const log = path.join(dir, name + '.txt');
  const result = spawnSync(process.execPath, [path.join(tools, tool + '.mjs'), ...params],
    { encoding: 'utf8', timeout: 180000, maxBuffer: 16 * 1024 * 1024 });
  const output = [result.stdout, result.stderr, result.error?.message, result.signal]
    .filter(Boolean).join('\n').trim();
  fs.writeFileSync(log, output + '\n');
  console.log(name + ' · ' + (result.status === 0 ? 'ok' : 'failed') + ' · ' + log);
  if (show || result.status !== 0) console.log(output.slice(0, 2400));
  return result.status === 0;
}

if (!run('inspect', 'inspect', [score, '--strict'], true)) {
  console.error('Inspection failed. Correct the input and rerun. Rendering has not been tested.');
  process.exit(1);
}

// Try real renders, even when the browser or Node version looks unpromising.
let used;
for (const engine of ['chrome', 'node']) {
  fs.rmSync(wav, { force: true });
  if (!run('render-' + engine, 'render', [score, wav, '--engine', engine], true)) continue;
  if (fs.existsSync(wav) && fs.statSync(wav).size > 44) {
    used = engine;
    break;
  }
  console.error(engine + ' returned no audio data.');
}
if (!used) {
  console.error('Inspection passed. Both render attempts failed. See render logs above and retry after fixing the reported cause.');
  process.exit(2);
}

const file = name => path.join(dir, name);
const log = name => fs.readFileSync(file(name + '.txt'), 'utf8');
const valid = name => fs.existsSync(file(name)) && fs.statSync(file(name)).size > 44;
console.log('Rendered with ' + used + ' · ' + wav);
const checks = [];
const photo = (name, inputs) => run(name, 'photo', [wav, file(name + '.png'), ...inputs]) && valid(name + '.png');

// Save a blind first pass separately. The composer must make the prediction.
checks.push(run('pause', 'listen', [wav, '--pause']));
const at = log('pause').match(/^## Pause at (\d+:\d+\.\d+)/m)?.[1];
if (at) {
  console.log('Read pause.txt first. Predict what follows at ' + at + ' before opening reveal.txt.');
  checks.push(run('reveal', 'listen', [wav, '--reveal', at]));
}
const compiled = L.compile(fs.readFileSync(score, 'utf8'));
const roles = new Set(compiled.sounds.filter(s => !s.muted).map(s => !!s.lead));
const mixArgs = [];
if (compiled.hasLead && roles.size === 2) {
  for (const mix of ['lead', 'backing']) {
    const stem = mix + '.wav';
    const ok = run(mix, 'render', [score, file(stem), '--mix', mix, '--engine', used], true) && valid(stem);
    checks.push(ok);
    if (ok) mixArgs.push('--' + mix, file(stem));
  }
} else {
  console.log('No separate lead and backing parts. Skipping stem comparison.');
}
checks.push(run('feel', 'feel', mixArgs.length === 4 ? [wav, ...mixArgs] : [wav]));
checks.push(photo('spectrum', []));
// Focus on the first sustained masking event, otherwise the fullest moment.
// Use a bounded window even for open-ended pieces.
const feel = log('feel');
const focus = feel.match(/Backing ahead of lead \*\*(\d+):(\d+\.\d+)/) ||
  feel.match(/Fullest moment: \*\*(\d+):(\d+\.\d+)/);
const center = focus ? Number(focus[1]) * 60 + Number(focus[2]) : 10;
const from = Math.max(0, Math.min(center - 10, compiled.duration - 20));
checks.push(photo('closeup', ['--from', from.toFixed(2), '--to', (from + 20).toFixed(2), '--fmin', '60', '--fmax', '2200']));
checks.push(run('listen', 'listen', [wav]));
checks.push(run('balance', 'render', [score, '--balance', '--engine', used]));
if (previous) {
  checks.push(run('diff', 'photo', [previous, file('diff.png'), '--compare', wav]) && valid('diff.png'));
}
if (!checks.every(Boolean)) {
  console.error('Audio was rendered. Some analyses failed. Review the WAV and the logs.');
  process.exitCode = 3;
} else {
  console.log('Open spectrum.png and closeup.png. Review the WAV and reports. After edits rerun with --compare ' + JSON.stringify(wav));
}
