// The prompt copied to the AI. It is always English; the player itself can be read in Chinese.
(function (root) {
'use strict';
const guide = 'https://raw.githubusercontent.com/gg686-jkl/melody-of-life/main/LANGUAGE.md';

// notesIn names the language the listener wants the notes in, in English ("French").
function create({ manual, recap = false, notesIn = '' } = {}) {
  const opening = recap
    ? 'Be my composer. You know me. Look back at what you remember of my 2026 and write the melody of my year. If you don’t remember much about me, ask me a few questions first instead of guessing.'
    : 'Be my composer. I’m going to tell you my story. Ask me anything you want to know, especially what led up to it.';
  const task = 'What you hear in it is up to you: the melody, the instruments, the form, even the light on the screen. Write it for Melody of Life with the guide below. If you can use a computer, play your drafts with the guide’s tools and keep changing them until they sound right. Then send the whole score back in one melody code block. In the score’s notes: field, tell me what you heard, what you tried and what surprised you. Keep names and other personal details out of the score, notes included.';
  const language = /^[A-Za-z][A-Za-z ()-]{1,40}$/.test(notesIn) && notesIn !== 'English' ? ' Write your notes in ' + notesIn + '.' : '';
  const guideText = manual ? '\n\n' + manual.trim() : ' If the link doesn’t open, ask me to paste the guide.\n' + guide;
  return opening + ' ' + task + language + guideText + '\n\nSurprise me.';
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
