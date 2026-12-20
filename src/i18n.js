// The player's main path in Chinese: the opening screen and "Hear your 2026" / "Make one from your story".
// Anything not listed here stays English. The prompt copied to an AI is always English.
(function (root) {
'use strict';
const ZH = {
  'Ask an AI that knows you. It writes the melody of your year, and this page plays it.': '问问一个了解你的 AI。它写下你这一年的旋律，这里为你演奏。',
  'Hear your 2026': '听听你的 2026',
  'Your 2026': '你的 2026',
  'Your story': '你的故事',
  'What to write from': '从哪里写起',
  'Paste it into an AI that remembers you, like ChatGPT, Claude or Gemini with memory on. It writes the melody of your year from what it knows.': '把它发给一个记得你的 AI，比如开启了记忆的 ChatGPT、Claude 或 Gemini。它会根据对你的了解，写下你这一年的旋律。',
  '{0} pieces by {1}': '{0}首曲子，作曲：{1}',
  'listen': '聆听',
  'again': '再听一次',
  'loading instruments…': '正在载入乐器…',
  'choose a piece': '选一首',
  'about this piece': '关于这首曲子',
  'what came back': '重现的段落',
  'hear how we got there': '听听是怎么走到这里的',
  'listen to both': '两首连着听',
  'listen to all {0}': '{0}首连着听',
  'Make one from your story': '用你的故事写一首',
  'What did your 2026 sound like?': '你的 2026，听起来是什么样？',
  'Copy the prompt': '复制提示词',
  'Paste it into ChatGPT, Claude, Gemini or any AI you trust. Then tell it your story.': '粘贴到 ChatGPT、Claude、Gemini 或任何你信任的 AI，然后把你的故事讲给它听。',
  'The prompt is in English. Tell your story in any language.': '提示词是英文的，AI 都读得懂。故事用中文讲就好。',
  'Copy prompt': '复制提示词',
  'Include the whole guide, for an AI that can’t open links': '附上完整手册（给打不开链接的 AI）',
  'Read the prompt': '看看提示词',
  'Paste the score it writes': '粘贴它写的乐谱',
  'It’s a block of text that starts with <code>melody: 1</code>. Copy all of it, paste it here, then choose <strong>Load score</strong>.': '乐谱是一段以 <code>melody: 1</code> 开头的文字。全部复制，粘贴到这里，再点<strong>载入乐谱</strong>。',
  'Paste the score from your AI here': '把 AI 写的乐谱粘贴到这里',
  'Load score': '载入乐谱',
  'Open .mld file': '打开 .mld 文件',
  'No AI? Edit a short example': '没有 AI？改一段小例子试试',
  'The player can’t read your chats.': '播放器读不到你的聊天记录。',
  'Copied. Paste into your AI chat, then bring the score back here.': '已复制。粘贴到 AI 对话里，再把乐谱带回这里。',
  'Press and hold to copy the selected prompt.': '长按复制选中的提示词。',
  'Clipboard unavailable. Send the downloaded text file to your AI.': '无法使用剪贴板。请把下载的文本文件发给你的 AI。',
  'I couldn’t find any notes. Try the full .mld score.': '没找到音符。请粘贴完整的 .mld 乐谱。',
  'Close': '关闭',
};
const COUNT = { en: ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], zh: ['', '一', '两', '三', '四', '五', '六', '七', '八', '九'] };
const KEY = 'mol:ui-language';

let lang = 'en';
// English by default. Chinese only after the listener chooses it.
if (root.document) try { lang = root.localStorage.getItem(KEY) || 'en'; } catch { /* private mode */ }
if (lang !== 'zh') lang = 'en';

function tr(en, ...args) {
  const text = lang === 'zh' && ZH[en] != null ? ZH[en] : en;
  return text.replace(/\{(\d)\}/g, (_, i) => args[+i]);
}
const count = (n) => COUNT[lang][n] || String(n);
function list(names) {
  if (names.length < 2) return names.join('');
  const head = names.slice(0, -1).join(lang === 'zh' ? '、' : ', ');
  return head + (lang === 'zh' ? ' 和 ' : ' and ') + names[names.length - 1];
}

// Elements marked data-i18n keep their English as the key. data-i18n-attr names attributes to translate.
const original = new WeakMap();
function apply(doc = root.document) {
  if (!doc) return;
  doc.documentElement.lang = lang === 'zh' ? 'zh-Hans' : 'en';
  for (const el of doc.querySelectorAll('[data-i18n]')) {
    if (!original.has(el)) original.set(el, { html: el.innerHTML.trim() });
    el.innerHTML = tr(original.get(el).html);
  }
  for (const el of doc.querySelectorAll('[data-i18n-attr]')) {
    if (!original.has(el)) original.set(el, {});
    const keep = original.get(el);
    for (const a of el.dataset.i18nAttr.split(',')) {
      if (!(a in keep)) keep[a] = el.getAttribute(a);
      el.setAttribute(a, tr(keep[a]));
    }
  }
  for (const b of doc.querySelectorAll('.lang-switch')) {
    b.textContent = lang === 'zh' ? 'English' : '中文';
    b.setAttribute('aria-label', lang === 'zh' ? 'Switch to English' : '切换到中文');
  }
}
function set(next) {
  lang = next === 'zh' ? 'zh' : 'en';
  try { localStorage.setItem(KEY, lang); } catch { /* private mode */ }
  apply();
  api.onchange?.(lang);
}

const api = { tr, count, list, apply, set, ZH, onchange: null, get lang() { return lang; } };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.MelodyI18n = api;
})(globalThis);
