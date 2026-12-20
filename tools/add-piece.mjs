// Feature a score in your build of the player: the opening screen, the list of pieces, the concert.
// usage: node tools/add-piece.mjs pieces/07-my-piece.mld [--write]
//
// Only scores listed in tools/program.json, in their public form, are built into the player.
// The public form keeps every note and drops what can carry personal details: comments, the
// story, notes, subtitle and date fields, scene names and quoted margin notes. If the file isn't
// in that form yet, this shows what would go and changes nothing until you add --write.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { arrangement, digest } from './program.mjs';
import L from '../src/language.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const write = args.includes('--write');
const file = args.find((a) => !a.startsWith('--'));
const fail = (msg) => { console.error(msg); process.exit(1); };

if (!file) fail('usage: node tools/add-piece.mjs pieces/07-my-piece.mld [--write]');
const full = path.resolve(file), name = path.basename(full);
if (path.dirname(full) !== path.join(root, 'pieces') || !/^\d+-[a-z0-9-]+\.mld$/.test(name)) {
  fail('Put the score in pieces/ and name it like 07-my-piece.mld: a number, a dash, lowercase words.');
}
if (!fs.existsSync(full)) fail(`There's no ${file} yet.`);

const raw = fs.readFileSync(full, 'utf8').replace(/\r\n/g, '\n');
const { warnings } = L.compile(raw);
if (warnings.length) {
  for (const w of warnings) console.error(`  line ${w.line}: ${w.msg}`);
  fail('Fix these warnings first. node tools/inspect.mjs ' + file + ' shows more.');
}
let text;
try { text = arrangement(raw); } catch (e) { fail('Could not make its public form: ' + e.message); }

if (raw !== text && !write) {
  const kept = new Set(text.split('\n').map((l) => l.trim()));
  const gone = raw.split('\n').map((l) => l.trim()).filter((l) => l && !kept.has(l));
  console.log(`${name} plays exactly the same in its public form, but these lines would change or go:\n`);
  for (const l of gone.slice(0, 12)) console.log('  - ' + (l.length > 90 ? l.slice(0, 89) + '…' : l));
  if (gone.length > 12) console.log(`  … and ${gone.length - 12} more`);
  console.log('\nKeep a copy of the original if you want them, then run:\n  node tools/add-piece.mjs ' + file + ' --write');
  process.exit(1);
}
if (raw !== text) fs.writeFileSync(full, text);

const programFile = path.join(root, 'tools/program.json');
const program = JSON.parse(fs.readFileSync(programFile, 'utf8'));
const again = name in program;
program[name] = digest(text);
fs.writeFileSync(programFile, JSON.stringify(program, null, 2) + '\n');

// Git ignores every other score, so nothing private is committed by accident. Let this one in.
const ignoreFile = path.join(root, '.gitignore');
if (fs.existsSync(ignoreFile)) {
  const lines = fs.readFileSync(ignoreFile, 'utf8').split('\n');
  const allow = '!/pieces/' + name;
  if (!lines.includes(allow)) {
    const last = lines.findLastIndex((l) => l.startsWith('!/pieces/'));
    lines.splice(last >= 0 ? last + 1 : lines.length, 0, allow);
    fs.writeFileSync(ignoreFile, lines.join('\n'));
  }
}

console.log(`${again ? 'Updated' : 'Added'} ${name} ${again ? 'in' : 'to'} tools/program.json${raw !== text ? ', now in its public form' : ''}. Next:

  node tools/build.mjs            # melody-of-life.html
  node tools/build.mjs --pages    # the website, in docs/
  node tools/test.mjs

tools/test-program.mjs checks this repository's own page: four pieces, each with a card in
README.md and a film in docs/clips/. In your copy, add those or change that test.`);
