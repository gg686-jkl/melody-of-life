// The prompt copied to the AI. It is always English; the player itself can be read in Chinese.
(function (root) {
'use strict';
const guide = 'https://raw.githubusercontent.com/gg686-jkl/melody-of-life/main/LANGUAGE.md';

// notesIn names the language the listener wants the notes in, in English ("French").
// The story comes first, written down: it gives the music its direction. The rest is in the guide.
function create({ manual, recap = false, notesIn = '' } = {}) {
  const story = recap
    ? 'First write down the story of my 2026: everything you remember about me, in as much detail as you can. Ask me about what you don’t know.'
    : 'I’m going to tell you a story. First write it down: everything I tell you, in as much detail as you can. Ask me about what’s missing, especially what led up to it.';
  const language = /^[A-Za-z][A-Za-z ()-]{1,40}$/.test(notesIn) && notesIn !== 'English' ? ' Write the score’s notes in ' + notesIn + '.' : '';
  const guideText = manual ? ' The guide:\n\n' + manual.trim() : ' The guide:\n' + guide;
  return 'Be my composer. ' + story + ' Then compose its melody for Melody of Life, any way you like.' + language + guideText + '\n\nSurprise me.';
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
