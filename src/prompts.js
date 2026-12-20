// Only the text copied to the agent has a language preference.
(function (root) {
'use strict';
const guide = 'https://raw.githubusercontent.com/gg686-jkl/melody-of-life/main/LANGUAGE.md';

function create({ language, manual, recap = false }) {
  const zh = language === 'zh-Hans';
  const story = zh
    ? '请为我的故事写一首无词曲。只用我为这首曲子选的素材。如果还不知道是哪个故事，先问我。你也可以问，之前发生了什么，才让这一刻对我这么重要。'
    : 'Compose a wordless piece for my story. Use only what I choose to share for this piece. Ask me which story if you’re unsure. You can ask what led up to it, too.';
  const memory = zh
    ? '我的 2026，你还记得哪个小瞬间？只用这段对话和已有记忆。不确定就问我，别猜。等我确认后，为那一刻写一首无词曲。'
    : 'What small moment from my 2026 do you remember? Use only this chat and existing memories. If you’re unsure, ask me. Wait for my confirmation, then compose a wordless piece for that moment.';
  const task = zh
    ? '从旋律、伴奏到画面的光，都随故事自由创作。请按手册只返回一个 melody 代码块，里面是去掉私人信息的完整 .mld 乐谱。'
    : 'Let the story shape everything, from the melody and accompaniment to the light on screen. Use the guide to return one complete .mld score in a melody code block. Leave personal details out.';
  const link = zh ? '读不到链接就请我粘贴手册。' : 'If the link fails, ask me for the guide.';
  const space = zh ? '' : ' ';
  return (recap ? memory : story) + space + task + (manual ? '\n\n' + manual : space + link + '\n' + guide);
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
