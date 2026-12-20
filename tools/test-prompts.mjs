// Regression coverage for the public prompt and pasted-score paths.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import L from '../src/language.js';
import prompts from '../src/prompts.js';

const manual = readFileSync(new URL('../LANGUAGE.md', import.meta.url), 'utf8');
const guide = 'https://raw.githubusercontent.com/gg686-jkl/melody-of-life/main/LANGUAGE.md';
assert.equal(Object.keys(L.INSTRUMENTS).length, 22);
for (const name of Object.keys(L.INSTRUMENTS)) assert(manual.includes('`' + name + '`'), name);
for (const language of ['en','zh-Hans']) {
  for (const inline of [false, true]) {
    const text = prompts.create({ language, manual: inline ? manual : '' });
    assert.equal(/\p{Script=Han}/u.test(text), language === 'zh-Hans');
    assert(text.includes('2026'));
    assert.equal(text.includes(guide), !inline);
    assert.equal(text.includes(manual), inline);
    assert.match(text, /confirmation|确认/);
    assert.match(text, /personal details|私人信息/);
  }
}

const score = 'melody: 1\nvoice piano: piano\nscene "1"\n  piano: { _:1 [D3 A3]:1 }*2 D4:4(p<mp>pp)';
const escaped = score.replace(/^  /gm, '&#x20; ').replace(/([_*<])/g, '\\$1').replace(']:', ']\\:').replaceAll('\n','\\\n');
for (const text of [score, '"' + escaped + '"', 'Here you go\n```melody\n' + score + '\n```']) {
  assert.equal(prompts.pastedScore(text), score);
}
assert.deepEqual(L.compile(score).warnings, []);
console.log('4 prompt combinations and pasted-score checks passed.');
