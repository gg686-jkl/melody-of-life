// One run for the exact score being delivered. No downloads or package installs.
// Keep potentially personal audio and diagnostics out of the project directory.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const tools = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
if (args.includes('--help') || args.length !== 1) {
  console.log('Usage: node tools/audition.mjs draft.mld');
  console.log('Exit 0: rendered and analyzed. 1: inspection failed. 2: render failed. 3: audio exists but analysis incomplete.');
  process.exit(args.includes('--help') ? 0 : 1);
}
const score = path.resolve(args[0]);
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

const photo = path.join(dir, 'spectrum.png');
console.log('Rendered with ' + used + ' · ' + wav);
const checks = [
  run('feel', 'feel', [wav]),
  run('photo', 'photo', [wav, photo]) && fs.existsSync(photo),
  run('listen', 'listen', [wav]),
  run('balance', 'render', [score, '--balance', '--engine', used]),
];
if (!checks.every(Boolean)) {
  console.error('Audio was rendered. Some analyses failed. Review the WAV and the logs.');
  process.exitCode = 3;
} else {
  console.log('Review draft.wav, spectrum.png and the reports before delivery. Rerun after any score change.');
}
