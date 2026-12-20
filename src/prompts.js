// Only the text copied to the agent has a language preference.
(function (root) {
'use strict';
const guide = 'https://raw.githubusercontent.com/gg686-jkl/melody-of-life/main/LANGUAGE.md';

function create({ language, manual }) {
  const zh = language === 'zh-Hans';
  const moment = zh
    ? '我的 2026，你还记得哪个小瞬间？只用这段对话和已有记忆。不确定就问我，别猜。'
    : 'What small moment from my 2026 do you remember? Use only this chat and existing memories. If you’re unsure, ask me.';
  const task = zh
    ? '等我确认后，按下面的手册为那一刻自由写一首无词曲。从旋律到背景，都由这个故事决定。只返回一个 melody 代码块，里面是去掉私人信息的完整 .mld 乐谱。'
    : 'Wait for my confirmation. Follow the guide below to write one wordless piece. Let this story shape everything, from the tune to the background. Return only a complete .mld score in a single melody code block. Leave personal details out.';
  const link = zh ? '请打开这个链接，读不到就请我粘贴手册。' : 'Open this link. If it fails, ask me to paste the guide.';
  const space = zh ? '' : ' ';
  return moment + space + task + (manual ? '\n\n' + manual : space + link + '\n' + guide);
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
