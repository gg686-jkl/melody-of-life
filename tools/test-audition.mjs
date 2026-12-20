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
    if (stage === 'inspect' && !args.includes('--strict')) process.exit(1);
    if (stage === 'pause' && process.env.RETURN) console.log('## Pause at 0:14.50');
    if (stage === 'reveal' && args.at(-1) !== '0:14.50') process.exit(1);
    if (stage === 'feel' && ['--lead', '--backing'].some(flag => args.includes(flag) !== !!process.env.STEMS)) process.exit(1);
    if (tool === 'photo' || (tool === 'render' && !args.includes('--balance'))) fs.writeFileSync(args[1], Buffer.alloc(128));
  `;
  for (const name of ['inspect','render','feel','listen','photo']) {
    fs.writeFileSync(path.join(root, name + '.mjs'), stub);
  }
  function scenario(fail, status, expected, lead = true, repeat = true) {
    const score = 'melody: 1\nvoice hand: piano\nvoice bow: violin\nscene "1"' + (lead ? ' lead=hand' : '') + '\n  hand: D4:4\n  bow: D3:4';
    fs.writeFileSync(path.join(root, 'a score.mld'), score);
    const extra = expected.endsWith(' diff') ? ['--compare', 'previous.wav'] : [];
    fs.writeFileSync(path.join(root, 'events'), '');
    const result = spawnSync(process.execPath, ['audition.mjs', 'a score.mld', ...extra], {
      cwd: root, encoding: 'utf8', env: { ...process.env, FAIL: fail, RETURN: repeat ? "1" : "", STEMS: lead && !/lead|backing/.test(fail) ? "1" : "", TMPDIR: root, TEMP: root, TMP: root },
    });
    assert.equal(result.status, status, result.stderr);
    assert.equal(fs.readFileSync(path.join(root, 'events'), 'utf8').trim(), expected);
  }
  scenario('inspect', 1, 'inspect');
  const normal = 'inspect render-chrome pause reveal lead backing feel spectrum closeup listen balance-chrome';
  scenario('', 0, normal);
  scenario('render-chrome', 0, normal.replace('render-chrome', 'render-chrome render-node').replace('balance-chrome', 'balance-node'));
  scenario('render-chrome,render-node', 2, 'inspect render-chrome render-node');
  scenario('spectrum', 3, normal);
  scenario('lead', 3, normal);
  scenario('', 0, normal.replace(' lead backing', ''), false);
  scenario('', 0, normal.replace(' reveal', ''), true, false);
  scenario('', 0, normal + ' diff');
  scenario('diff', 3, normal + ' diff');
  console.log('10 audition paths passed.');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
