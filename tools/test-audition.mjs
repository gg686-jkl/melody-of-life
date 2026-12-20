// Exercise orchestration independently of whichever engines the host has.
// These small CLI doubles also keep the tests offline on machines with no browser.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-check-'));
try {
  fs.copyFileSync(new URL('./audition.mjs', import.meta.url), path.join(root, 'audition.mjs'));
  const stub = `
    import fs from 'node:fs';
    import path from 'node:path';
    const [file, ...args] = process.argv.slice(1);
    const tool = path.basename(file, '.mjs');
    const engine = args[args.indexOf('--engine') + 1];
    const stage = tool !== 'render' ? tool : args.includes('--balance') ? 'balance-' + engine : 'render-' + engine;
    fs.appendFileSync('events', stage + ' ');
    if (process.env.FAIL.split(',').includes(stage)) process.exit(1);
    if (stage === 'inspect' && !args.includes('--strict')) process.exit(1);
    if (stage.startsWith('render-') || stage === 'photo') fs.writeFileSync(args[1], Buffer.alloc(128));
  `;
  for (const name of ['inspect','render','feel','listen','photo']) {
    fs.writeFileSync(path.join(root, name + '.mjs'), stub);
  }
  function scenario(fail, status, expected) {
    fs.writeFileSync(path.join(root, 'events'), '');
    const result = spawnSync(process.execPath, ['audition.mjs', 'a score.mld'], {
      cwd: root, encoding: 'utf8', env: { ...process.env, FAIL: fail, TMPDIR: root, TEMP: root, TMP: root },
    });
    assert.equal(result.status, status, result.stderr);
    assert.equal(fs.readFileSync(path.join(root, 'events'), 'utf8').trim(), expected);
  }
  scenario('inspect', 1, 'inspect');
  scenario('', 0, 'inspect render-chrome feel photo listen balance-chrome');
  scenario('render-chrome', 0, 'inspect render-chrome render-node feel photo listen balance-node');
  scenario('render-chrome,render-node', 2, 'inspect render-chrome render-node');
  scenario('photo', 3, 'inspect render-chrome feel photo listen balance-chrome');
  console.log('5 audition paths passed.');
} finally {
  fs.rmSync(root, { recursive: true, force: true });
}
