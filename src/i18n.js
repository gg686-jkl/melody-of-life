// The player in Chinese: every screen and menu a listener sees. Titles and what composers
// wrote stay as written. The prompt copied to an AI is always English.
(function (root) {
'use strict';
const ZH = {
  'Make a melody': '写一首旋律',
  'To make one, use an AI agent with a computer, in the cloud or your own.': '想写一首，请用有电脑可用的 AI 智能体，在云端或你自己的电脑上都行。',
  '<b>Use an agent with a computer</b>, in the cloud or your own, such as Claude Code or Codex. It can play its draft, check it and fix it before you hear it. A plain chat can write a score, but it can’t hear what it wrote.': '<b>请用有电脑可用的智能体</b>，在云端或你自己的电脑上都行，比如 Claude Code 或 Codex。它能先播放草稿、检查并修改，再交给你听。普通聊天也能写谱，但听不到自己写了什么。',
  'Your story': '你的故事',
  'listen': '聆听',
  'again': '再听一次',
  'loading instruments…': '正在载入乐器…',
  'choose a piece': '选一首',
  'about this piece': '关于这首曲子',
  'what came back': '重现的段落',
  'listen to both': '两首连着听',
  'listen to all {0}': '{0}首连着听',
  'Turn your story into a melody': '把你的故事写成旋律',
  'What did your 2026 sound like?': '你的 2026，听起来是什么样？',
  'Your <b>2026</b>': '你的 <b>2026</b>',
  'What did your <b>2026</b> sound like?': '你的 <b>2026</b>，听起来是什么样？',
  'Send the prompt to your AI agent': '把提示词发给你的 AI 智能体',
  'The instructions are in English. You can reply in any language.': '提示词里的说明是英文的。你可以直接用中文回复。',
  'Copy the prompt and send it to an AI agent that remembers your chats. It writes about your year first. Reply with any changes or ask it to start composing.': '复制提示词，发给一个记得你们聊天内容的 AI 智能体。它会先写下你的这一年。你可以回复补充细节，或直接让它开始作曲。',
  'Copy the prompt and send it to your AI agent. It includes your story and instructions for composing a melody.': '复制提示词，发给你的 AI 智能体。里面有你的故事，也有教它写旋律的说明。',
  'Write down a memory': '写下一段回忆',
  'What happened? How did it feel? Write in any language.': '发生了什么？你当时有什么感受？用什么语言都行。',
  'When I was little, Dad waved until my train was out of sight. Today I was the one on the platform.': '小时候，每次坐火车，爸爸都会一直挥手，直到看不见火车。今天，站在月台上挥手的人是我。',
  'This page doesn’t send your story to an AI.': '这个页面不会把你的故事发给 AI。',
  'Write your story down first.': '请先把你的故事写下来。',
  'Composer’s comments in': '作曲说明语言',
  'Paste the whole block starting with melody: 1': '粘贴以 melody: 1 开头的整段文字',
  'Copy prompt': '复制提示词',
  'Include the whole guide, for an AI that can’t open links': '附上完整手册（给打不开链接的 AI）',
  'Read the prompt': '看看提示词',
  'Paste the score here': '把乐谱粘贴回来',
  'Copy the whole block starting with <b>melody: 1</b> from your AI’s reply. Paste it below, then choose <b>Load score</b> and <b>Listen</b>.': 'AI 回复里以 <b>melody: 1</b> 开头的那段文字就是乐谱。把它整段粘贴到下面，点「<b>载入乐谱</b>」，再点「<b>聆听</b>」。',
  'Load score': '载入乐谱',
  'Open .mld file': '打开 .mld 文件',
  'No AI? Edit a short example': '没有 AI？改一段小例子试试',
  'Only share details you trust your AI provider with.': '只分享你愿意交给 AI 服务商的内容。',
  'Copied. Paste it into your AI agent and press Send.': '已复制。粘贴给你的 AI 智能体，点发送。',
  'Press and hold to copy the selected prompt.': '长按复制选中的提示词。',
  'Clipboard unavailable. Send the downloaded text file to your AI.': '无法使用剪贴板。请把下载的文本文件发给你的 AI。',
  'No playable score found. Copy the entire block starting with melody: 1 from your AI’s reply.': '没找到乐谱。请从 AI 的回复里复制以 melody: 1 开头的整段文字。',
  'Close': '关闭',
  // Everything else a listener sees: the bar, the menus, the help, the ear and the photo.
  'Some recordings are still unavailable. Playing with synthesized sounds where needed.': '部分录音暂时无法载入，需要时会用合成音色代替。',
  'Try listening again in your phone’s browser.': '请在手机浏览器里再试一次。',
  'pause': '暂停',
  'play': '播放',
  'hear how you got there': '听听是怎么走到这里的',
  'kept <b>{0}</b> in {1}. Press <kbd>A</kbd> to hear how you got there.': '在「{1}」里记下了 <b>{0}</b>。按 <kbd>A</kbd> 听听是怎么走到这里的。',
  'kept <b>{0}</b>. Press <kbd>A</kbd> to hear how you got there.': '记下了 <b>{0}</b>。按 <kbd>A</kbd> 听听是怎么走到这里的。',
  'Nothing kept yet. When you hear something, press <kbd>W</kbd>, even a few seconds late.': '还没有记下什么。听到喜欢的地方就按 <kbd>W</kbd>，晚几秒也没关系。',
  'from <b>{0}</b>, to hear how you got to {1}': '从 <b>{0}</b> 开始，听听是怎么走到 {1} 的',
  'moving on': '继续往下',
  'staying here · <kbd>S</kbd> to move on': '停在这里 · 按 <kbd>S</kbd> 继续往下',
  'staying between <b>{0}</b> and <b>{1}</b>. <kbd>S</kbd> again to move on.': '在 <b>{0}</b> 到 <b>{1}</b> 之间循环。再按 <kbd>S</kbd> 继续往下。',
  'home: the piece as it was written': '回到原样：按原谱演奏',
  're-rolled from {0}': '从 {0} 重新掷过',
  'Nothing is left to chance after {0}: the rest is written. Try changing a voice, or the score.': '{0} 之后没有随机的部分了，剩下的都已写定。试试换一个声部，或者改乐谱。',
  'That roll came out the same. Try again?': '这次掷出来一样。再试一次？',
  'a new version from <b>{0}</b>.': '从 <b>{0}</b> 开始的新版本。',
  'The first difference arrives at <b>{0}</b>.': '第一处不同出现在 <b>{0}</b>。',
  'It starts now.': '现在就开始。',
  '<kbd>H</kbd> to go home.': '按 <kbd>H</kbd> 回到原样。',
  '{0} on {1} again': '{0} 换回 {1}',
  '{0} on {1}': '{0} 换成 {1}',
  '<b>{0}</b> is playing on <b>{1}</b> now.': '<b>{0}</b> 现在用 <b>{1}</b> 演奏。',
  'without the {0}': '去掉 {0}',
  'with the {0}': '加回 {0}',
  'without the <b>{0}</b>': '去掉了 <b>{0}</b>',
  'the <b>{0}</b> is back': '<b>{0}</b> 回来了',
  'It reads cleanly. Playing.': '没有问题，开始播放。',
  'line {0}': '第 {0} 行',
  'piece': '整首',
  'Playing your edit. <kbd>H</kbd> goes home to the piece as it was.': '正在播放你的修改。按 <kbd>H</kbd> 回到原来的样子。',
  '<b>{0}</b> is in your pieces now.': '<b>{0}</b> 已放进你的曲目。',
  'Some lines need attention. Open the score to check them.': '有几行需要注意，打开乐谱看看。',
  'That page has no piece inside it.': '这个网页里没有曲子。',
  'Preparing the offline instrument…': '正在准备离线乐器…',
  'Could not download the recordings. Save the .mld score or try again when online.': '录音下载失败。可以先保存 .mld 乐谱，或者联网后再试。',
  'A page with the whole instrument and this piece inside. It needs nothing else to play.': '一个装着整个乐器和这首曲子的网页，不需要任何别的东西就能播放。',
  'keeping it as sound… <b>{0}%</b>': '正在存成音频… <b>{0}%</b>',
  'kept as <b>{0}</b>': '已保存为 <b>{0}</b>',
  'Could not render it here: {0}': '这里无法渲染：{0}',
  'listening to the recording… {0}%': '正在聆听录音… {0}%',
  'listening notes saved · your score and story stay here': '聆听笔记已保存 · 乐谱和故事都留在这里',
  'could not make listening notes · {0}': '无法生成聆听笔记 · {0}',
  'Could not play this excerpt. {0}': '无法播放这一段。{0}',
  'Listening as you play. A familiar passage takes at least sixteen seconds to recognize and compare.': '边播放边听。一段熟悉的旋律至少要十六秒才能认出来并比较。',
  'Play the piece, or let the ear listen through the current mix offline.': '播放这首曲子，或者让耳朵离线把当前的混音听一遍。',
  'The strings hold {0} under both endings.': '两个结尾下面，弦乐都托着 {0}。',
  'The two lines meet without a held string part.': '两条旋律相遇，下面没有持续的弦乐。',
  'Finishing another recording. Try again in a moment.': '还在完成另一段录音，稍后再试。',
  'Listening…': '正在听…',
  'Listening… {0}%': '正在听… {0}%',
  'No close return this time. The piece may only say it once.': '这次没有找到相近的重现。这首曲子也许只说一次。',
  'full piece': '整首',
  'main melody': '主旋律',
  'side melody': '副旋律',
  'This score has no marked melody. Add <b>lead=</b> to a scene.': '这份乐谱没有标出主旋律。给某个段落加上 <b>lead=</b>。',
  'you are home': '已经是原样了',
  'home': '原样',
  'home · {0} other versions': '原样 · 另有 {0} 个版本',
  'home · one other version': '原样 · 另有 1 个版本',
  'click: hear how you got there · shift-click: forget it': '点击：听听是怎么走到这里的 · Shift+点击：删掉',
  'voices': '声部',
  'written for {0}': '原本写给 {0}',
  'instrument for {0}': '{0} 的乐器',
  'bring back': '恢复',
  'silence': '静音',
  'Give the same line to another instrument, or take a voice away. Each change is a new version; <kbd>H</kbd> always brings you home.': '把同一段旋律交给别的乐器，或者拿掉一个声部。每次改动都是一个新版本；按 <kbd>H</kbd> 随时回到原样。',
  'versions': '版本',
  'forget this version': '删掉这个版本',
  'pieces': '曲目',
  'stop after this piece': '这首放完就停',
  'earlier performances': '早先的演出',
  'yours': '你的',
  'remove from your pieces': '从你的曲目里移除',
  'open a .mld file…': '打开 .mld 文件…',
  'or drop one anywhere on the window': '或者直接拖进窗口',
  'volume': '音量',
  'save the score': '保存乐谱',
  '.mld file, with your changes': '.mld 文件，包含你的改动',
  'save as sound': '保存为音频',
  'how to use': '使用说明',
  'more tools': '更多工具',
  'listening': '聆听',
  'listen to': '听',
  'full': '整首',
  'main': '主旋律',
  'side': '副旋律',
  'mute or swap any instrument': '静音或换掉任何乐器',
  'wait — that part': '等等，就是那段',
  'mark the phrase from a few seconds ago': '记下几秒前听到的乐句',
  'step back and hear how you got here': '退回去，听听是怎么走到这里的',
  'move on': '继续往下',
  'stay here': '停在这里',
  'repeat this passage': '重复这一段',
  'change one small thing': '改变一点点',
  're-roll chance from here on': '从这里开始，随机的部分重新决定',
  'back home': '回到原样',
  'the piece as written': '按原谱演奏',
  'composing': '作曲',
  'read or change the score': '查看或修改乐谱',
  'every edit is a new version': '每次修改都是一个新版本',
  'write one from scratch': '从空白开始写',
  'a blank score': '一份空白乐谱',
  'copy the composer kit': '复制作曲包',
  'the guide and an example, for any AI': '手册和一个例子，给任何 AI',
  'returns, and a duet made from them': '重现的旋律，和用它们写成的二重奏',
  'a frequency photo': '频谱照片',
  'time across, pitch up, loudness as brightness': '横向是时间，纵向是音高，亮度是响度',
  'listening notes for the composer': '给作曲者的聆听笔记',
  'a reading of the sound, without score or story · .md': '只读声音，不含乐谱和故事 · .md',
  'this piece inside its own page': '把这首曲子存成独立网页',
  'one .html file that plays offline. It includes the notes and story, so check before sharing.': '一个离线也能播放的 .html 文件。里面包含笔记和故事，分享前请检查。',
  'the moment at {0}, as sound': '把 {0} 那一刻存成音频',
  'from how you got there to a little after': '从来路一直到稍后一点',
  'screen': '画面',
  'background': '背景',
  'universe': '星空',
  'minimal': '极简',
  'as written': '按乐谱',
  'paper': '纸上',
  'water': '水面',
  'lights': '灯火',
  'background: <b>{0}</b>': '背景：<b>{0}</b>',
  'background: the one the composer chose, the starry sky, quiet dark, paper, water, or lights': '背景：作曲者选的、星空、极简、纸上、水面，或灯火',
  'margins': '页边笔记',
  'shown': '显示',
  'hidden': '隐藏',
  'the moment at {0}': '{0} 那一刻',
  '❚❚ pause': '❚❚ 暂停',
  '▷ listen': '▷ 聆听',
  'pause the sound': '暂停声音',
  'listen to the sound': '聆听声音',
  'first ten minutes': '前十分钟',
  'Frequency photo of the sound: time runs left to right, pitch rises upward, brightness is loudness.': '声音的频谱照片：时间从左到右，音高向上，亮度是响度。',
  'developing the photograph…': '正在冲洗照片…',
  'developing the photograph… {0}%': '正在冲洗照片… {0}%',
  'still finishing another recording — one moment': '还在完成另一段录音，稍等一下',
  'rendering the sound… {0}%': '正在渲染声音… {0}%',
  'could not render the sound · {0}': '无法渲染声音 · {0}',
  'close': '关闭',
  'the inspiration': '灵感',
  'the composer’s notes': '作曲者的笔记',
  'the story it came from': '它来自的故事',
  'what the composer wished the instrument could say': '作曲者希望这件乐器能说出的话',
  'the instrument': '乐器',
  'one scene': '1 个段落',
  '{0} scenes': '{0} 个段落',
  'open-ended': '没有终点',
  '{0} sounds': '{0} 个声音',
  'language {0}': '语言 {0}',
  'How to use': '使用说明',
  'Choose a piece and press <b>Listen</b>. Press <b>W</b> to mark a moment you like and <b>A</b> to hear it again.': '选一首曲子，点<b>聆听</b>。按 <b>W</b> 标记喜欢的片段，按 <b>A</b> 再听一次。',
  'Choose <b>✦ Make a melody</b>, write your story and send the copied prompt to an AI agent with a computer, in the cloud or your own. Paste the text starting with <b>melody: 1</b> back here, or drop a .mld file onto the page.': '点<b>✦ 写一首旋律</b>，写下你的故事，把复制的提示词发给一个有电脑可用的 AI 智能体，在云端或你自己的电脑上都行。把以 <b>melody: 1</b> 开头的文字粘贴回来，或者把 .mld 文件拖到页面上。',
  'Keys': '快捷键',
  'space': '空格',
  'listen / pause': '聆听 / 暂停',
  'five seconds back or forward; with Shift, a whole phrase': '后退或前进五秒；按住 Shift 跳一整句',
  '<b>wait — that part.</b> Keeps the phrase you heard a few seconds ago. A star appears on the line.': '<b>等等，就是那段。</b>记下几秒前听到的乐句，时间线上会出现一颗星。',
  '<b>again.</b> Goes back far enough to hear how you got there.': '<b>再听一次。</b>退回足够远，听听是怎么走到这里的。',
  '<b>stay here.</b> Repeats this passage until you press it again.': '<b>停在这里。</b>重复这一段，直到你再按一次。',
  '<b>change one small thing.</b> Whatever was left to chance is decided again from here on.': '<b>改变一点点。</b>从这里开始，留给随机的部分重新决定。',
  'follow the main melody; with Shift, the side melody': '跟着主旋律听；按住 Shift 听副旋律',
  '<b>home.</b> The piece as it was written.': '<b>回到原样。</b>按原谱演奏。',
  'silence or bring back a voice': '静音或恢复一个声部',
  'the score: change anything, and Ctrl+Enter plays your edit': '乐谱：随便改，按 Ctrl+Enter 播放你的修改',
  'what came back: returns, and a duet made from them': '重现的段落：重现的旋律，和用它们写成的二重奏',
  'a frequency photo of the sound': '声音的频谱照片',
  'margins: the composer’s small notes, where they wrote them': '页边笔记：作曲者写在某个时刻的小字',
  'full screen': '全屏',
  'To keep a piece for good: <b>⋯ → more tools → this piece inside its own page</b>. One .html file that plays offline.': '想永久保存一首曲子：<b>⋯ → 更多工具 → 把这首曲子存成独立网页</b>。一个离线也能播放的 .html 文件。',
  'Only tested on Omarchy so far. Reports and pull requests from other systems are welcome. Please leave personal stories out of examples.': '目前只在 Omarchy 上测试过。欢迎来自其他系统的反馈和 pull request。示例里请不要放个人故事。',
  'for developers: <code>mol.help()</code> in the browser console': '开发者：在浏览器控制台输入 <code>mol.help()</code>',
  'margins shown: the composer’s notes appear where they were written': '页边笔记已显示：作曲者的小字会出现在写下它们的地方',
  'margins hidden': '页边笔记已隐藏',
  'Pieces': '曲目',
  'more': '更多',
  'let go to open this piece': '松手就能打开这首曲子',
  'What came back': '重现的段落',
  'listen through the piece': '把整首听一遍',
  'Five seconds sounded familiar. Listen past the line to hear what followed each time.': '有五秒听起来很熟悉。越过那条线听下去，听听每次之后发生了什么。',
  'then': '那时',
  'now': '现在',
  'A third possibility': '第三种可能',
  'The harp takes the first ending, the piano takes the second. A beat for each quarter second of sound.': '竖琴接第一个结尾，钢琴接第二个。每四分之一秒的声音对应一拍。',
  'hear the duet': '听二重奏',
  'save .mld ↓': '保存 .mld ↓',
  'Made on this device from the instrument’s sound. No microphone.': '在这台设备上，根据乐器自己的声音生成。不用麦克风。',
  'A frequency photo': '频谱照片',
  'Time runs left to right. Higher notes appear higher, louder notes brighter. Click to seek. Shift-drag or use the loupe to zoom. Double-click to reset.': '时间从左到右。音越高位置越高，越响越亮。点击可以跳转，按住 Shift 拖动或用放大镜放大，双击复原。',
  'rendering the sound…': '正在渲染声音…',
  'loupe': '放大镜',
  'full view': '全景',
  'save image ↓': '保存图片 ↓',
  'the score': '乐谱',
  'play this <kbd>ctrl ↵</kbd>': '播放 <kbd>ctrl ↵</kbd>',
  'keep in my pieces': '放进我的曲目',
  'open a file…': '打开文件…',
  'download': '下载',
  'Listen to': '收听',
  'Main melody · L': '主旋律 · L',
  'Side melody · Shift + L': '副旋律 · Shift + L',
  'Choose a return': '选一处重现',
  'Drag across a stretch to zoom in close': '拖过一段来放大',
};
const COUNT = { en: ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'], zh: ['', '一', '两', '三', '四', '五', '六', '七', '八', '九'] };
const KEY = 'mol:ui-language';

let lang = 'en';
// English by default. Chinese only after the listener chooses it.
// A choice lasts while this tab is open, so every new visit starts in English. Earlier versions
// kept it for good; that is cleared.
if (root.document) try { root.localStorage.removeItem(KEY); lang = root.sessionStorage.getItem(KEY) || 'en'; } catch { /* private mode */ }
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
  try { sessionStorage.setItem(KEY, lang); } catch { /* private mode */ }
  apply();
  api.onchange?.(lang);
}

const api = { tr, count, list, apply, set, ZH, onchange: null, get lang() { return lang; } };
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.MelodyI18n = api;
})(globalThis);
