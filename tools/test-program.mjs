// Run after tools/build.mjs. Check what actually reached the player.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { arrangement, digest } from './program.mjs';
import L from '../src/language.js';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const readme = read('README.md');
for (const [page, target] of [[readme, 'zh-CN/README.md'], [read('zh-CN/README.md'), '../README.md']]) {
  const header = page.split('## ')[0].trim().split(/\n\n/);
  assert.equal(header.length, 4, 'Start with the wordmark, a one-line explanation, navigation and the 2026 line');
  assert(header[0].includes('melody.svg'));
  assert(header[1].includes('AI') && header[1].includes('Melody of Life'));
  assert(header[2].startsWith('<p align="center">'));
  const links = [...header[2].matchAll(/<a href="([^"]+)"><img src="([^"]+)" width="(\d+)"/g)];
  assert.deepEqual(links.map(m => m[1]), ['https://gg686-jkl.github.io/melody-of-life/#compose', 'https://gg686-jkl.github.io/melody-of-life/', target]);
  assert(links.reduce((width, m) => width + Number(m[3]), 16) <= 324);
  for (const [, , icon] of links) assert(read(icon.replace(/^\.\.\//, '')).startsWith('<svg'));
  const year = [...header[3].matchAll(/<a href="https:\/\/gg686-jkl\.github\.io\/melody-of-life\/\?2026#gh-(light|dark)-mode-only"><img src="([^"]+)"/g)];
  assert.deepEqual(year.map(m => m[1] + ' ' + m[2].endsWith('-dark.svg')), ['light false', 'dark true'], 'The 2026 line follows the GitHub theme, not the computer');
  for (const [, , image] of year) assert(read(image.replace(/^\.\.\//, '')).startsWith('<svg'));
  assert(page.includes('`melody: 1`'), 'Show how to identify the score');
  assert(!/\.webp|<table/i.test(page), 'Keep the track list compact without tables or heavy WebP covers');
  assert.equal((page.match(/clips\/[a-z-]+\.mp4/g) || []).length, 5);
}
assert(!readme.includes('](zh-CN/LICENSE.md)'));
const program = JSON.parse(read('tools/program.json'));
const html = read(process.argv.includes('--pages') ? 'docs/index.html' : 'melody-of-life.html');
const data = JSON.parse(html.split('window.MOL_DATA = ')[1].split(';</script>')[0]);
assert.deepEqual(data.archive, []);
assert.deepEqual(data.pieces.map(p => p.id), Object.keys(program).map(f => f.replace(/^\d+-|\.mld$/g, '')));
for (const [i, name] of Object.keys(program).entries()) {
  const source = read('pieces/' + name);
  const piece = data.pieces[i];
  const text = arrangement(source);
  assert.equal(piece.text, text);
  assert.equal(digest(text), program[name]);
  const { meta, margins, warnings, scenes } = L.compile(text);
  assert.equal(piece.title, meta.title);
  assert.equal(meta.world, L.compile(source).meta.world, 'The public form must keep the world its score asks for: ' + name);
  for (const page of [readme, read('zh-CN/README.md')]) {
    assert(page.includes('/clips/' + piece.id + '.mp4'), 'Missing clip link for ' + piece.id);
    // The theme is part of the picture at the top; the four answers to one story follow as numbered cards.
    if (i === 0) assert(page.split('</p>')[0].includes(piece.title + ' (') && read('docs/clips/melody.svg').includes(piece.title), 'The opening picture names the theme');
    else {
      assert(page.includes('href="https://gg686-jkl.github.io/melody-of-life/#' + piece.id + '"><img src="'), 'Missing track card for ' + piece.id);
      assert(page.includes('track-' + piece.id + '.svg'), 'Missing SVG card for ' + piece.id);
      assert(page.includes(String(i).padStart(2, '0') + '. ' + piece.title), 'Missing numbered title for ' + piece.id);
    }
    for (const name of meta.by.split(' · arranged by ')) assert(page.includes(name), 'Missing credit for ' + name);
  }
  if (i) assert(read('docs/clips/track-' + piece.id + '.svg').startsWith('<svg'));
  for (const ext of ['mp4', 'webp']) assert(existsSync(new URL('../docs/clips/' + piece.id + '.' + ext, import.meta.url)));
  assert.equal(piece.line, meta.by);
  assert(!meta.story && !meta.subtitle && !meta.wish && !meta.notes && !meta.date);
  assert.equal(margins.length + warnings.length, 0);
  assert(scenes.every((s, j) => s.name === String(j + 1)));
  const probe = text.replace('voice ', 'story: |\n  PRIVATE_TEST\nnotes: |\n  PRIVATE_TEST\n# PRIVATE_TEST\nvoice ')
    .replace('scene "1"', 'scene "PRIVATE_TEST"')
    .replace(/(scene "[^"]+"[^\n]*\n\s+\w+:)/, '$1 "PRIVATE_TEST"');
  assert.equal(arrangement(probe), text);
  assert.notEqual(digest(arrangement(text.replace('title: ', 'title: PRIVATE_TEST '))), program[name]);
}
console.log('Verified the embedded program and privacy checks for ' + data.pieces.length + ' scores.');

assert.equal(data.pieces.length, 5);
// The README stays short: one way in, the website. Everything else lives in other files.
const prefix = existsSync(new URL('../LICENSE.md', import.meta.url)) ? '' : 'tools/release/';
assert(readme.includes('/#compose') && readme.includes('](tools/GUIDE.md)') && readme.includes('](' + prefix + 'DEVELOPING.md)'));
assert(read('tools/GUIDE.md').includes('(../' + (prefix ? 'tools/release/story.md' : 'story/README.md') + ')'));
if (process.argv.includes('--pages')) {
  assert(read('story/README.md').includes('story/mine.md'));
}

assert(!('readme' in data));
const license = read(prefix + 'LICENSE.md');
assert(license.startsWith('# Train Me License') && /^Training\. /m.test(license));
assert(html.includes(license));
assert(readme.includes('[Train Me License](' + prefix + 'LICENSE.md)'));
assert(html.includes("openYear('story')") && html.includes('id="year-2026"') && html.includes("openYear('year')"), 'Make a melody starts with a story, and 2026 has its own door');
assert(html.includes("location.hash === '#compose' ? 'story' : location.hash === '#2026' ? 'year'"));
assert(html.includes("location.search === '?2026'"), 'The README link opens the year page');
assert(html.includes('openYear(promptMode)') && html.includes('openYear(mode);'), 'Both startup and hash changes honor the linked mode');
assert.equal(data.language, read('LANGUAGE.md'));
const bank = {...JSON.parse(read('assets/chamber.json')), ...JSON.parse(read('assets/solo.json')), ...JSON.parse(read('assets/orchestra.json')), ...JSON.parse(read('assets/bows.json'))};
if (process.argv.includes('--pages')) {
  assert.equal(read('docs/LANGUAGE.txt'), data.language);
  const run = (tool, file) => spawnSync(process.execPath, [tool, file, '--strict'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8',
  });
  const sample = 'pieces/' + Object.keys(program)[0];
  const local = run('tools/inspect.mjs', sample), standalone = run('docs/inspect.mjs', sample);
  assert.equal(local.status, 0, local.stderr);
  assert.equal(standalone.status, 0, standalone.stderr);
  assert.equal(standalone.stdout, local.stdout);
  const empty = run('docs/inspect.mjs', 'docs/.nojekyll');
  assert.equal(empty.status, 1);
  assert.match(empty.stdout, /0 sounds/);
  assert.equal(data.packs.length, 2);
  const restored = {};
  for (const pack of data.packs) {
    const [file, version] = pack.split('?v=');
    const text = read('docs/' + file);
    assert.equal(digest(text).slice(0, 12), version);
    for (const [key, rows] of Object.entries(JSON.parse(text))) Object.assign(restored[key] ??= {}, rows);
  }
  assert.deepEqual(restored, bank);
  assert(html.includes('window.MOL_BANK = {};'));
} else {
  assert.deepEqual(data.packs, []);
  assert.deepEqual(JSON.parse(html.split('window.MOL_BANK = ')[1].split(';\nwindow.MOL_DATA')[0]), bank);
}
console.log('Recording banks match the source.');
