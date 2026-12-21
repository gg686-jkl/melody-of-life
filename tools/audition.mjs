// One run for the exact score being delivered. No downloads or package installs.
// Keep potentially personal audio and diagnostics out of the project directory.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import L from '../src/language.js';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const USAGE = [
  'Usage: node tools/audition.mjs draft.mld [--compare previous.wav] [--quick | --no-stems] [--to <time>]',
  '  --quick               fast draft: skip lead/backing stems and balance (one render only)',
  '  --no-stems            skip lead/backing stem renders, keep balance',
  '  --compare <prev.wav>  also render diff.png against the previous draft',
  '  --to <time>           stop rendering at seconds or m:ss (open pieces default to 2:00)',
  'Exit 0: rendered and analyzed. 1: inspection or input failed. 2: render failed. 3: audio exists but analysis incomplete.',
].join('\n');

function parseTime(v) {
  if (!/^(?:\d+:)?\d+(?:\.\d+)?$/.test(v)) return null;
  const sec = v.split(':').reduce((t, n) => t * 60 + Number(n), 0);
  return isFinite(sec) && sec > 0 ? sec : null;
}

function parseArgs(argv) {
  let score = null, previous = null, to = null, quick = false, noStems = false, help = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') help = true;
    else if (a === '--quick') { quick = true; noStems = true; }
    else if (a === '--no-stems') noStems = true;
    else if (a === '--compare') {
      if (previous !== null || i + 1 >= argv.length || argv[i + 1].startsWith('--')) return null;
      previous = argv[++i];
    } else if (a === '--to') {
      if (to !== null || i + 1 >= argv.length) return null;
      to = parseTime(argv[++i]);
      if (to == null) return null;
    } else if (a.startsWith('--')) return null;
    else if (score === null) score = a;
    else return null;
  }
  if (help) return { help: true };
  if (!score) return null;
  return { score: path.resolve(score), previous: previous ? path.resolve(previous) : null, to, quick, noStems };
}

const tools = path.dirname(fileURLToPath(import.meta.url));
const parsed = parseArgs(process.argv.slice(2));
if (!parsed || parsed.help) {
  console.log(USAGE);
  process.exit(parsed?.help ? 0 : 1);
}
const { score, previous, to: userTo, quick, noStems } = parsed;
if (previous && (!fs.existsSync(previous) || !fs.statSync(previous).isFile())) {
  console.error('Comparison file not found: ' + previous);
  process.exit(1);
}
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-audition-'));
const wav = path.join(dir, 'draft.wav');
const startedAt = Date.now();
const active = new Set();
const say = (line) => process.stdout.write(line + '\n');
const elapsed = () => ((Date.now() - startedAt) / 1000).toFixed(1) + 's';

say('Node ' + process.versions.node + ' · private working files: ' + dir);
if (quick) say('Quick mode: skipping lead/backing stems and balance (one render only). Rerun without --quick before final delivery.');
else if (noStems) say('Skipping lead/backing stem renders. Rerun without --no-stems before final delivery.');

const heartbeat = setInterval(() => {
  if (active.size) say('· working: ' + [...active].join(', ') + ' (' + elapsed() + ')');
}, 10000);
if (typeof heartbeat.unref === 'function') heartbeat.unref();

const MAX_OUT = 16 * 1024 * 1024;

function run(name, tool, params, show = false) {
  const log = path.join(dir, name + '.txt');
  const t0 = Date.now();
  active.add(name);
  say(name + ' · start');
  return new Promise((resolve) => {
    let stdout = '', stderr = '', errMsg = '', timedOut = false;
    const child = spawn(process.execPath, [path.join(tools, tool + '.mjs'), ...params], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGTERM');
    }, 180000);
    child.stdout.on('data', (chunk) => { if (stdout.length < MAX_OUT) stdout += chunk; });
    child.stderr.on('data', (chunk) => { if (stderr.length < MAX_OUT) stderr += chunk; });
    child.on('error', (err) => { errMsg = err.message; });
    child.on('close', (status, signal) => {
      clearTimeout(timer);
      active.delete(name);
      const output = [stdout, stderr, errMsg, timedOut ? 'Timed out after 180s' : signal]
        .filter(Boolean).join('\n').trim();
      fs.writeFileSync(log, output + '\n');
      const ok = status === 0 && !timedOut;
      const dur = ((Date.now() - t0) / 1000).toFixed(1) + 's';
      say(name + ' · ' + (ok ? 'ok' : 'failed') + ' (' + dur + ') · ' + log);
      if ((show || !ok) && output) say(output.slice(0, 2400));
      resolve(ok);
    });
  });
}

const file = (name) => path.join(dir, name);
const readLog = (name) => fs.readFileSync(file(name + '.txt'), 'utf8');
const valid = (name) => fs.existsSync(file(name)) && fs.statSync(file(name)).size > 44;

async function main() {
  if (!await run('inspect', 'inspect', [score, '--strict'], true)) {
    console.error('Inspection failed. Correct the input and rerun. Rendering has not been tested.');
    process.exitCode = 1;
    return;
  }

  const compiled = L.compile(fs.readFileSync(score, 'utf8'));
  const OPEN_AUDITION_SECS = 120;
  const renderTo = userTo != null ? userTo : (isFinite(compiled.duration) ? null : OPEN_AUDITION_SECS);
  const toArgs = renderTo != null ? ['--to', String(renderTo)] : [];
  if (userTo == null && !isFinite(compiled.duration)) {
    say('Open-ended piece: auditioning the first ' + L.clock(OPEN_AUDITION_SECS, true) + ' (the score itself plays endlessly). Pass --to <time> to change.');
  }

  // Try real renders, even when the browser or Node version looks unpromising.
  let used;
  for (const engine of ['chrome', 'node']) {
    fs.rmSync(wav, { force: true });
    if (!await run('render-' + engine, 'render', [score, wav, ...toArgs, '--engine', engine], true)) continue;
    if (valid('draft.wav')) {
      used = engine;
      break;
    }
    console.error(engine + ' returned no audio data.');
  }
  if (!used) {
    console.error('Inspection passed. Both render attempts failed. See render logs above and retry after fixing the reported cause.');
    process.exitCode = 2;
    return;
  }

  say('Rendered with ' + used + ' · ' + wav);
  const roles = new Set(compiled.sounds.filter((s) => !s.muted).map((s) => !!s.lead));
  const wantStems = !noStems && compiled.hasLead && roles.size === 2;
  const photo = (name, inputs) => run(name, 'photo', [wav, file(name + '.png'), ...inputs]).then((ok) => ok && valid(name + '.png'));
  const checks = [];

  // Save a blind first pass separately. The composer must make the prediction.
  const pauseChain = (async () => {
    const ok = await run('pause', 'listen', [wav, '--pause']);
    checks.push(ok);
    const at = readLog('pause').match(/^## Pause at (\d+:\d+\.\d+)/m)?.[1];
    if (at) {
      say('Read pause.txt first. Predict what follows at ' + at + ' before opening reveal.txt.');
      checks.push(await run('reveal', 'listen', [wav, '--reveal', at]));
    }
  })();

  // Keep at most two render processes alive at once for low-memory sandboxes.
  // Stems use 22.05 kHz (matching balance): feel.mjs compares 200 ms RMS envelopes.
  const mixArgs = [];
  const stemsDone = (async () => {
    if (!wantStems) {
      if (!noStems) say('No separate lead and backing parts. Skipping stem comparison.');
      return;
    }
    const results = await Promise.all(['lead', 'backing'].map(async (mix) => {
      const stem = mix + '.wav';
      const ok = (await run(mix, 'render', [score, file(stem), '--mix', mix, '--rate', '22050', ...toArgs, '--engine', used], true)) && valid(stem);
      return { mix, stem, ok };
    }));
    // A stem can fail once for a passing reason. Try that one again, alone; keep the first log.
    for (const r of results.filter((x) => !x.ok)) {
      say(r.mix + ' failed. Trying it once more on its own.');
      fs.copyFileSync(file(r.mix + '.txt'), file(r.mix + '-first-try.txt'));
      r.ok = (await run(r.mix, 'render', [score, file(r.stem), '--mix', r.mix, '--rate', '22050', ...toArgs, '--engine', used], true)) && valid(r.stem);
    }
    checks.push(...results.map((r) => r.ok));
    if (results.every((r) => r.ok)) {
      for (const r of results) mixArgs.push('--' + r.mix, file(r.stem));
    }
  })();

  const balanceChain = quick ? Promise.resolve() : stemsDone.then(async () => {
    checks.push(await run('balance', 'render', [score, '--balance', ...toArgs, '--engine', used]));
  });

  // The melody itself, note by note, in the sound that came out.
  const followChain = stemsDone.then(async () => {
    if (mixArgs.length !== 4) return;
    checks.push(await run('follow', 'follow', [score, ...mixArgs, ...toArgs]));
    say('follow · ' + readLog('follow').split('\n')[0]);
  });

  const feelChain = stemsDone.then(async () => {
    checks.push(await run('feel', 'feel', mixArgs.length === 4 ? [wav, ...mixArgs] : [wav]));
    // Focus on the first sustained masking event, otherwise the fullest moment.
    // Use a bounded window even for open-ended pieces.
    const feel = readLog('feel');
    const tailHit = feel.match(/Ends in silence:\*\* the last ([\d.]+)s \(from ([\d:.]+)\)/);
    if (tailHit) say(`ends in silence · the last ${tailHit[1]}s from ${tailHit[2]} are below -80 dB (see feel.txt)`);
    const maskHit = feel.match(/Backing ahead of lead \*\*(\d+):(\d+\.\d+)/);
    const peakHit = feel.match(/Fullest moment: \*\*(\d+):(\d+\.\d+)/);
    const focus = maskHit || peakHit;
    const center = focus ? Number(focus[1]) * 60 + Number(focus[2]) : 10;
    const limitDur = renderTo != null ? (isFinite(compiled.duration) ? Math.min(compiled.duration, renderTo) : renderTo) : compiled.duration;
    const maxFrom = isFinite(limitDur) ? Math.max(0, limitDur - 20) : Infinity;
    const from = Math.max(0, Math.min(center - 10, maxFrom));
    const to = isFinite(limitDur) ? Math.min(limitDur, from + 20) : from + 20;
    const why = maskHit
      ? `first sustained masking hotspot at ${maskHit[1]}:${maskHit[2]}`
      : peakHit
        ? `fullest moment at ${peakHit[1]}:${peakHit[2]}`
        : 'default opening window (no masking or peak marker found)';
    say(`closeup · ${L.clock(from, true)} → ${L.clock(to, true)} (60–2200 Hz) · ${why}`);
    checks.push(await photo('closeup', ['--from', from.toFixed(2), '--to', (from + 20).toFixed(2), '--fmin', '60', '--fmax', '2200']));
  });

  const tasks = [
    pauseChain,
    balanceChain,
    followChain,
    feelChain,
    photo('spectrum', []).then((ok) => checks.push(ok)),
    run('listen', 'listen', [wav]).then((ok) => checks.push(ok)),
  ];
  if (previous) {
    tasks.push(run('diff', 'photo', [previous, file('diff.png'), '--compare', wav])
      .then((ok) => checks.push(ok && valid('diff.png'))));
  }
  await Promise.all(tasks);

  if (!checks.every(Boolean)) {
    console.error('Audio was rendered. Some analyses failed. Review the WAV and the logs.');
    process.exitCode = 3;
  } else {
    const note = quick ? ' (quick mode; rerun without --quick before final delivery)' : noStems ? ' (no-stems mode; rerun without --no-stems before final delivery)' : '';
    say('Done in ' + elapsed() + note + '. Open spectrum.png and closeup.png. Review the WAV and reports. After edits rerun with --compare ' + JSON.stringify(wav));
  }
}

main()
  .catch((err) => {
    console.error(err?.message || err);
    process.exitCode = 2;
  })
  .finally(() => clearInterval(heartbeat));
