// Builds melody-of-life.html: one file, the whole instrument, no network needed.
// usage: node tools/build.mjs
import { fileURLToPath } from 'node:url';
import { arrangement, digest } from './program.mjs';
import { splitBank } from './packs.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const VERSION = '0.3.0';

const require = createRequire(import.meta.url);
const L = require(path.join(root, 'src/language.js'));

// Never package a new file or changed arrangement implicitly.
const pages = process.argv.includes('--pages');
const reviewed = JSON.parse(read('tools/program.json'));
// A short inspiration for each built-in piece, shown before it plays. Optional.
const about = fs.existsSync(path.join(root, 'tools/about.json')) ? JSON.parse(read('tools/about.json')) : {};
let problems = 0;
const pieces = Object.keys(reviewed).map((f) => {
  const raw = read('pieces/' + f);
  const text = arrangement(raw);
  if (digest(text) !== reviewed[f] || (pages && raw.replace(/\r\n/g, '\n') !== text)) {
    throw new Error(f + ' differs from the reviewed public score. Check it before release.');
  }
  const c = L.compile(text);
  const id = f.replace(/^\d+-/, '').replace(/\.mld$/, '');
  const dur = isFinite(c.duration) ? L.clock(c.duration) : 'open';
  console.log(`  ${f.padEnd(34)} ${dur.padStart(5)}  ${String(c.sounds.length).padStart(5)} sounds  ${c.warnings.length} warnings`);
  for (const w of c.warnings) { console.log(`      line ${w.line}: ${w.msg}`); problems++; }
  return { id, title: c.meta.title, line: c.meta.subtitle || c.meta.by || '', about: about[f] || null, text };
});

const archive = [];
if (problems) throw Error('Fix score warnings before publishing.');
const bank = { ...require('../assets/chamber.json'), ...require('../assets/solo.json') };
const roots = Object.fromEntries(Object.entries(bank).map(([name, rows]) => [name, Object.keys(rows).map(Number)]));
const packs = [];
if (pages) {
  fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', '.nojekyll'), '');
  splitBank(bank, pieces).forEach((part, i) => {
    const contents = JSON.stringify(part);
    const filename = (i ? 'orchestra' : 'opening') + '.json';
    fs.writeFileSync(path.join(root, 'docs', filename), contents);
    packs.push(filename + '?v=' + digest(contents).slice(0, 12));
  });
}

const scripts = ['language.js', 'prompts.js', 'i18n.js', 'audio.js', 'ear.js', 'returns.js', 'companion.js', 'player.js', 'view.js', 'photo.js', 'app.js'].map((f) => `/* ---- ${f} ---- */\n` + read('src/' + f)).join('\n\n');
const safeJs = scripts.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const data = 'window.MOL_BANK = ' + JSON.stringify(pages ? {} : bank) + ';\nwindow.MOL_DATA = ' + JSON.stringify({ version: VERSION, language: read('LANGUAGE.md'), pieces, archive, packs, roots }).replace(/<\//g, '<\\/').replace(/<!--/g, '<\\!--') + ';';

let html = read('src/shell.html');
const prefix = fs.existsSync(path.join(root, 'LICENSE.md')) ? '' : 'tools/release/';
const license = read(prefix + 'LICENSE.md');
html = html.replace('/*NOTICE*/', () => license + '\nVSCO 2 Community Edition recordings · CC0 1.0 · see assets/README.md');
html = html.replace('/*VERSION*/', VERSION);
html = html.split('/*STYLE*/').join(read('src/style.css'));
html = html.replace('/*DATA*/', () => data);
html = html.replace('/*SCRIPTS*/', () => safeJs);
const out = path.join(root, pages ? 'docs/index.html' : 'melody-of-life.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, html);
console.log(`\nwrote ${path.relative(process.cwd(), out)} (${(Buffer.byteLength(html) / 1024).toFixed(0)} KB)${problems ? `, ${problems} warnings in the pieces` : ''}`);
