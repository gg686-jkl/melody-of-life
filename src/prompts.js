// The prompt copied to the AI. It is always English; the player itself can be read in Chinese.
(function (root) {
'use strict';
const mirror = 'https://gg686-jkl.github.io/melody-of-life/LANGUAGE.txt';
const guide = 'https://raw.githubusercontent.com/gg686-jkl/melody-of-life/main/LANGUAGE.md';

// notesIn names the language the listener wants the notes in, in English ("French").
// The story comes first, written down: it gives the music its direction. The rest is in the guide.
// For a year, the composer writes it from memory. Otherwise the listener has written it, and it travels with the prompt.
const ending = '\n\nMake it real. And leave some room for accidents.\n\nSurprise me.';

function create({ manual, recap = false, notesIn = '', story = '' } = {}) {
  const language = /^[A-Za-z][A-Za-z ()-]{1,40}$/.test(notesIn) && notesIn !== 'English' ? ' Write the score’s notes in ' + notesIn + '.' : '';
  const guideText = manual ? '\n\nGuide:\n' + manual.trim()
    : '\n\nGuide: ' + mirror + '\nBackup: ' + guide + '\nIf blocked, request “Include the whole guide”.';
  const wait = 'Stop and wait for my reply. No score this turn.';
  const check = ' With Node, run inspect.mjs before delivery.';
  if (recap) {
    return 'Be my composer. First write down the story of my 2026 in as much detail as you can from memory. Ask for corrections. ' + wait +
      ' After my reply, compose any way you like.' + language + check + guideText + ending;
  }
  return 'Be my composer. Compose my story any way you like. If essential details are missing, ask me. ' +
    'If you ask, stop and wait for my reply. No score until then.' + language + check + guideText +
    '\n\nMy story:\n\n' + (String(story).trim() || '(your story)') + ending;
}

// Some chat clients add Markdown escapes and HTML indentation when copying.
// Keep regular files and valid literal score text untouched.
function pastedScore(text) {
  const block = text.match(/```(?:melody|mld|text)?[ \t]*\r?\n([\s\S]*?)```/i);
  let score = (block ? block[1] : text).trim();
  if (/^["“]melody:\s*1/.test(score) && /["”]$/.test(score)) score = score.slice(1, -1);
  if (/^melody:\s*1/.test(score) && (/\\\r?$/m.test(score) || /^(?:&#(?:x20|32);)/im.test(score) || /\\_:/.test(score))) {
    score = score.replace(/\\(?=\r?$)/gm, '')
      .replace(/^(?:&#(?:x20|32);)+/gim, ' ')
      .replace(/\\([_:*<>])/g, '$1');
  }
  return score;
}

const api = { create, pastedScore };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.MelodyPrompts = api;
})(globalThis);
