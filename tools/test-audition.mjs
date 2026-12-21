// Exercise orchestration independently of whichever engines the host has.
// These small CLI doubles also keep the tests offline on machines with no browser.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-check-'));
const root = path.join(tmp, 'tools');
try {
  fs.mkdirSync(root);
  fs.mkdirSync(path.join(tmp, 'src'));
  fs.copyFileSync(new URL('../src/language.js', import.meta.url), path.join(tmp, 'src/language.js'));
  fs.copyFileSync(new URL('./audition.mjs', import.meta.url), path.join(root, 'audition.mjs'));
  const stub = `
    import fs from 'node:fs';
    import path from 'node:path';
    const [file, ...args] = process.argv.slice(1);
    const tool = path.basename(file, '.mjs');
    const engine = args[args.indexOf('--engine') + 1];
    const stage = tool === 'render' ? args.includes('--balance') ? 'balance-' + engine :
      args.includes('--mix') ? args[args.indexOf('--mix') + 1] : 'render-' + engine :
      tool === 'listen' ? args.includes('--pause') ? 'pause' : args.includes('--reveal') ? 'reveal' : 'listen' :
      tool === 'photo' ? args.includes('--compare') ? 'diff' : args.includes('--fmin') ? 'closeup' : 'spectrum' : tool;
    fs.appendFileSync('events', stage + ' ');
    if (process.env.FAIL.split(',').includes(stage)) process.exit(1);
    if (process.env.ONCE === stage && !fs.existsSync('failed-once')) { fs.writeFileSync('failed-once', ''); process.exit(1); }
    if (stage === 'follow' && !(args.includes('--lead') && args.includes('--backing'))) process.exit(1);
    if (stage === 'inspect' && !args.includes('--strict')) process.exit(1);
    if ((stage === 'lead' || stage === 'backing') && (args[args.indexOf('--rate') + 1] !== '22050')) process.exit(1);
    if ((stage === 'render-chrome' || stage === 'render-node') && args.includes('--rate')) process.exit(1);
    if (stage === 'render-chrome' || stage === 'render-node' || stage === 'lead' || stage === 'backing' || stage.startsWith('balance-')) {
      if (process.env.EXPECT_TO && args[args.indexOf('--to') + 1] !== process.env.EXPECT_TO) process.exit(1);
      if (!process.env.EXPECT_TO && args.includes('--to')) process.exit(1);
    }
    if (stage === 'pause' && process.env.RETURN) console.log('## Pause at 0:14.50');
    if (stage === 'reveal' && args.at(-1) !== '0:14.50') process.exit(1);
    if (stage === 'feel' && ['--lead', '--backing'].some(flag => args.includes(flag) !== !!process.env.STEMS)) process.exit(1);
    if (tool === 'photo' || (tool === 'render' && !args.includes('--balance'))) fs.writeFileSync(args[1], Buffer.alloc(128));
  `;
  for (const name of ['inspect', 'render', 'feel', 'follow', 'listen', 'photo']) {
    fs.writeFileSync(path.join(root, name + '.mjs'), stub);
  }
  fs.writeFileSync(path.join(root, 'previous.wav'), Buffer.alloc(128));
  function scenario(fail, status, expected, { lead = true, repeat = true, extra = [], open = false, expectTo = '', once = '' } = {}) {
    const score = open
      ? 'melody: 1\nvoice hand: piano\nvoice bow: violin\nscene "1" length=4 open' + (lead ? ' lead=hand' : '') + '\n  hand: { D4:1 }*loop\n  bow: { D3:4 }*loop'
      : 'melody: 1\nvoice hand: piano\nvoice bow: violin\nscene "1"' + (lead ? ' lead=hand' : '') + '\n  hand: D4:4\n  bow: D3:4';
    fs.writeFileSync(path.join(root, 'a score.mld'), score);
    fs.writeFileSync(path.join(root, 'events'), '');
    const quick = extra.includes('--quick');
    const noStems = quick || extra.includes('--no-stems');
    const result = spawnSync(process.execPath, ['audition.mjs', 'a score.mld', ...extra], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, FAIL: fail, ONCE: once, RETURN: repeat ? '1' : '', STEMS: lead && !noStems && !/lead|backing/.test(fail) ? '1' : '', EXPECT_TO: expectTo, TMPDIR: root, TEMP: root, TMP: root },
    });
    assert.equal(result.status, status, result.stdout + '\n' + result.stderr);
    const actual = fs.readFileSync(path.join(root, 'events'), 'utf8').trim().split(/\s+/).filter(Boolean);
    const want = expected.split(/\s+/).filter(Boolean);
    assert.deepEqual([...actual].sort(), [...want].sort(), `expected stages ${expected}, got ${actual.join(' ')}`);
    if (!want.length) return result;
    const pos = (name) => actual.indexOf(name);
    const before = (a, b) => {
      if (pos(a) >= 0 && pos(b) >= 0) assert(pos(a) < pos(b), `${a} must run before ${b} (${actual.join(' ')})`);
    };
    before('inspect', 'render-chrome');
    before('render-chrome', 'render-node');
    for (const s of ['pause', 'reveal', 'lead', 'backing', 'feel', 'spectrum', 'closeup', 'listen', 'balance-chrome', 'balance-node', 'diff']) {
      before('render-chrome', s);
      before('render-node', s);
    }
    before('pause', 'reveal');
    before('lead', 'feel');
    before('backing', 'feel');
    before('backing', 'follow');
    before('lead', 'balance-chrome');
    before('backing', 'balance-chrome');
    before('feel', 'closeup');
    assert.match(result.stdout, /inspect · start/);
    if (status === 0) {
      assert.match(result.stdout, /render-(chrome|node) · ok \(/);
      assert.match(result.stdout, /closeup · \d+:\d+\.\d+ → \d+:\d+\.\d+ \(60–2200 Hz\) · /);
      if (quick) assert.match(result.stdout, /Quick mode/);
      else if (noStems) assert.match(result.stdout, /Skipping lead\/backing stem renders/);
    }
  }
  scenario('inspect', 1, 'inspect');
  const normal = 'inspect render-chrome pause reveal lead backing follow feel spectrum closeup listen balance-chrome';
  scenario('', 0, normal);
  scenario('render-chrome', 0, normal.replace('render-chrome', 'render-chrome render-node').replace('balance-chrome', 'balance-node'));
  scenario('render-chrome,render-node', 2, 'inspect render-chrome render-node');
  scenario('spectrum', 3, normal);
  // A stem that keeps failing is tried twice, and never passed off as a result.
  scenario('lead', 3, normal.replace(' lead backing follow', ' lead lead backing'));
  // A stem that fails once is recovered, and the audition is complete.
  scenario('', 0, normal.replace(' lead', ' lead lead'), { once: 'lead' });
  fs.rmSync(path.join(root, 'failed-once'), { force: true });
  scenario('', 0, normal.replace(' lead backing follow', ''), { lead: false });
  scenario('', 0, normal.replace(' reveal', ''), { lead: true, repeat: false });
  scenario('', 0, normal + ' diff', { extra: ['--compare', 'previous.wav'] });
  scenario('diff', 3, normal + ' diff', { extra: ['--compare', 'previous.wav'] });
  scenario('', 0, normal.replace(' lead backing follow', '').replace(' balance-chrome', ''), { extra: ['--quick'] });
  scenario('', 0, normal.replace(' lead backing follow', ''), { extra: ['--no-stems'] });
  scenario('', 0, normal.replace(' lead backing follow', '').replace(' balance-chrome', '') + ' diff', { extra: ['--quick', '--compare', 'previous.wav'] });
  const missing = scenario('', 1, '', { extra: ['--compare', 'does-not-exist.wav'] });
  assert.match(missing.stderr, /Comparison file not found/);
  scenario('', 0, normal, { open: true, expectTo: '120' });
  scenario('', 0, normal, { extra: ['--to', '0:45'], expectTo: '45' });
  console.log('17 audition paths passed.');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
