/* Melody of Life · the instrument you hold
 *
 * Opening pieces, listening, the moments you mark a few seconds late,
 * versions you make by changing one small thing, and the way home.
 */
(function () {
'use strict';
// The page as it arrived, before anything changed it: used to write a copy of
// the whole instrument with a piece inside, which plays without anything else.
const ORIGINAL_HTML = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;

const L = window.MelodyLanguage, A = window.MelodyAudio, P = window.MelodyPlayer, V = window.MelodyView;
const DATA = window.MOL_DATA || { pieces: [], language: '', version: 'dev' };
const I18N = window.MelodyI18n, tr = I18N.tr;
const $ = (id) => document.getElementById(id);
const clock = L.clock;
const LATE = 3.2;   // how late "wait, that part" usually is, in seconds
const EMBED_OPEN = '<script type="text/plain" id="embedded' + '-piece">';
const SCRIPT_CLOSE = '</scr' + 'ipt>';

const store = {
  get(k, d) { try { const v = localStorage.getItem('mol:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('mol:' + k, JSON.stringify(v)); } catch (e) { /* private mode: nothing kept */ } },
  del(k) { try { localStorage.removeItem('mol:' + k); } catch (e) { /* fine */ } },
};
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const svg = (inner, fill) => `<svg viewBox="0 0 20 20" fill="${fill ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;
const ICON = {
  play: svg('<path d="M7 4.8v10.4L15.4 10z"/>', true),
  pause: svg('<rect x="5.5" y="4.5" width="3" height="11" rx="0.8"/><rect x="11.5" y="4.5" width="3" height="11" rx="0.8"/>', true),
  star: svg('<path d="M10 2.2l1.7 6.1 6.1 1.7-6.1 1.7L10 17.8l-1.7-6.1L2.2 10l6.1-1.7z"/>', true),
  stay: svg('<path d="M6.4 7.2C4.6 7.2 3.3 8.4 3.3 10s1.3 2.8 3.1 2.8c2.9 0 4.3-5.6 7.2-5.6 1.8 0 3.1 1.2 3.1 2.8s-1.3 2.8-3.1 2.8c-2.9 0-4.3-5.6-7.2-5.6z"/>'),
  pieces: svg('<path d="M8 14.5V4.8l8-1.8v9.6"/><circle cx="6.1" cy="14.6" r="1.9"/><circle cx="14.1" cy="12.6" r="1.9"/>'),
  more: svg('<circle cx="4.5" cy="10" r="1.2" fill="currentColor"/><circle cx="10" cy="10" r="1.2" fill="currentColor"/><circle cx="15.5" cy="10" r="1.2" fill="currentColor"/>'),
};

const player = new P.Player();
const view = new V.View($('sky'));
// The background follows the score (world: paper) unless the listener picks one.
// An old choice of the starry sky was the default then, so only "minimal" carries over.
try { view.setWallpaper(localStorage.getItem('molWorld') || (localStorage.getItem('molWallpaper') === 'minimal' ? 'minimal' : 'auto')); } catch (e) { view.setWallpaper('auto'); }
const WORLD_COLOR = { paper: '#f6f1e8', water: '#e9eff1', lights: '#0c0809' };
function applyWorld() {
  const w = view.world();
  for (const k of ['paper', 'water', 'lights']) document.body.classList.toggle(k, w === k);
  document.body.classList.toggle('picture', w === 'picture');
  const bright = w === 'picture' && !!view.painter && view.painter.bright(player.now());
  document.body.classList.toggle('light', w === 'paper' || w === 'water' || bright);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = w === 'picture' ? view.painter.topColour(player.now()) : WORLD_COLOR[w] || '#04060d';
}
// A picture's sky can go from day to night in the middle of a piece. The words on top follow it.
let skyChecked = 0;
function followSky(t) {
  const now = performance.now();
  if (view.world() !== 'picture' || now - skyChecked < 250) return;
  skyChecked = now;
  if (view.painter.bright(t) !== document.body.classList.contains('light')) applyWorld();
}
function setWallpaper(id) {
  view.setWallpaper(id);
  try { localStorage.setItem('molWorld', view.wallpaper); } catch (e) { /* private mode */ }
  applyWorld();
  view.draw(player.now());
}
function nextWallpaper() {
  const list = V.WALLPAPERS, i = list.findIndex((w) => w.id === view.wallpaper);
  const w = list[(i + 1) % list.length];
  setWallpaper(w.id);
  toast(tr('background: <b>{0}</b>', tr(w.name)));
}

const app = {
  source: null,      // { kind: builtin|library|preview|embedded|scratch, id, title }
  homeText: '',
  key: '',
  versions: [],      // [{ id, label, text?, take, made }], [0] is home
  vi: 0,
  c: null,
  cache: {},
  moments: [],
  margins: false,
  idleTimer: null,
  lastMoment: null,
};

/* ------------------------------------------------------------ pieces */

function library() { return store.get('library', []); }
function saveLibrary(list) { store.set('library', list); }
function titleOf(text) { const m = /^\s*title\s*:\s*(.+)$/m.exec(text); return m ? m[1].trim() : 'Untitled'; }

function embedded() {
  const el = document.getElementById('embedded-piece');
  return el ? el.textContent.replace(/<\\\/script/gi, '</script') : null;
}

function emptyTake() { return { vary: [], swap: {}, mute: {} }; }
function cloneTake(t) { return { vary: (t.vary || []).map((v) => ({ t: v.t, seed: v.seed })), swap: Object.assign({}, t.swap), mute: Object.assign({}, t.mute) }; }
function versionText(v) { return v.text != null ? v.text : app.homeText; }

function compileVersion(v) {
  const k = v.id;
  if (!app.cache[k]) app.cache[k] = L.compile(versionText(v), v.take);
  return app.cache[k];
}

function openPiece(text, source, opts = {}) {
  if ($('year').open) $('year').close();
  if (earDialog.open) { resumeAfterEar = false; earDialog.close(); }
  ++pendingStart;
  chosen = null;
  player.pause();
  app.concert = !!opts.concert;
  app.welcome = !!opts.welcome;
  app.epigraph = !!opts.autoplay;
  clearTimeout(epigraphTimer);
  $('epigraph').classList.remove('show', 'gone');
  app.source = source;
  app.lastMoment = null;
  if (source.kind === 'builtin' && !app.welcome && location.hash !== '#' + source.id) {
    try { history.replaceState(null, '', '#' + source.id); } catch {}
  }
  app.homeText = text;
  app.key = L.fnv(text).toString(36);
  app.cache = {};
  let saved = source.kind === 'preview' ? null : store.get('piece:' + app.key, null);
  if (!saved && source.kind === 'builtin') {
    // The first two scores with lead markings already have listeners'
    // moments under the hashes of their otherwise identical earlier text.
    const old = text.replace(/^(scene .*) lead=[\w+-]+$/gm, '$1');
    if (old !== text) saved = store.get('piece:' + L.fnv(old).toString(36), null);
  }
  app.versions = [{ id: 'home', label: 'home', take: emptyTake(), made: 0 }];
  app.moments = [];
  if (saved) {
    for (const v of saved.versions || []) app.versions.push({ id: v.id, label: v.label, text: v.text, take: v.take || emptyTake(), made: v.made });
    app.moments = (saved.moments || []).filter((m) => app.versions.some((v) => v.id === m.version));
  }
  app.vi = 0;
  const c = compileVersion(app.versions[0]);
  app.c = c;
  // moments written into the file itself
  for (const m of c.take.moments || []) if (!app.moments.some((x) => Math.abs(x.t - m.t) < 0.05)) app.moments.push({ t: m.t, version: 'home', label: m.label, made: 0, fromFile: true });
  player.load(c, 0);
  player.setMix(opts.concert ? player.mix : 'full');
  view.setPiece(c);
  applyWorld();
  if (source.kind === 'builtin') store.set('last', { kind: source.kind, id: source.id });
  renderPieceChrome();
  showVeil('start');
  if (opts.autoplay) start();
}

function persist() {
  if (app.source.kind === 'preview') return;
  store.set('piece:' + app.key, {
    versions: app.versions.slice(1).map((v) => ({ id: v.id, label: v.label, text: v.text, take: v.take, made: v.made })),
    moments: app.moments.filter((m) => !m.fromFile),
  });
}

/* ------------------------------------------------------------ listening */

window.addEventListener('mol-sample-fallback', () =>
  toast(tr('Some recordings are still unavailable. Playing with synthesized sounds where needed.')));
let pendingStart = 0;
async function start() {
  const request = ++pendingStart;
  const timer = setTimeout(() => {
    if (pendingStart === request) $('v-listen').textContent = tr('loading instruments…');
  }, 250);
  try {
    await player.play();
    if (pendingStart === request && player.playing) {
      hideVeil();
      if (app.epigraph) { app.epigraph = false; showEpigraph(); }
    }
  } catch (err) {
    console.warn('Playback unavailable', err);
    toast(tr('Try listening again in your phone’s browser.'));
  } finally {
    clearTimeout(timer);
    if (pendingStart === request) $('v-listen').textContent = tr($('veil').dataset.mode === 'end' ? 'again' : 'listen');
    wake();
  }
}
function togglePlay() {
  if ($('veil').classList.contains('show')) return listenFromVeil();
  player.toggle();
  wake();
}

player.listen('seek', () => setStay(!!player.loop));
player.listen('state', (on) => {
  $('b-play').innerHTML = on ? ICON.pause : ICON.play;
  $('b-play').setAttribute('aria-label', on ? tr('pause') : tr('play'));
  if (!on) hideEpigraph();
  if (!on) wake(true);
});
function concertLabel() {
  return DATA.pieces.length === 2 ? tr('listen to both') : tr('listen to all {0}', I18N.count(DATA.pieces.length).toLowerCase());
}
function playConcert(index = 0) {
  const pc = DATA.pieces[index];
  closePanels();
  openPiece(pc.text, { kind: 'builtin', id: pc.id, title: pc.title }, { autoplay: true, concert: true });
}
player.listen('ended', () => {
  const i = DATA.pieces.findIndex(pc => pc.id === app.source.id);
  if (app.concert && i >= 0 && i + 1 < DATA.pieces.length) return playConcert(i + 1);
  app.concert = false;
  showVeil('end');
});

function pieceTitle() {
  return app.c.meta.title;
}

// The composers credited across the program, in order, by family name:
// "Claude Opus-5.5-xhigh · arranged by Codex Astra-6.3-high" gives Claude and Codex;
// "GPT-Astra-6.3-high · recomposed by Claude Opus-5.5" gives GPT and Claude.
function composers() {
  const names = [];
  for (const pc of DATA.pieces) for (const part of String(pc.line || '').split(' · ')) {
    const name = part.replace(/^(?:re)?(?:arranged|composed) by /, '').trim().split(/[\s-]/)[0];
    if (name && !names.includes(name)) names.push(name);
  }
  return names;
}

function showVeil(mode) {
  $('veil').dataset.mode = mode;
  const c = app.c;
  // A first visit says what this is. A shared link to a piece, or a piece you chose, shows that piece.
  const welcome = mode === 'start' && app.welcome && app.source.kind === 'builtin';
  $('veil').classList.toggle('welcome', welcome);
  const after = $('v-after');
  after.innerHTML = '';
  const add = (label, onclick) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.onclick = (e) => { e.stopPropagation(); onclick(); };
    after.appendChild(b);
    return b;
  };
  $('v-listen').textContent = tr(mode === 'end' ? 'again' : 'listen');
  if (welcome) {
    const names = composers();
    $('v-title').textContent = tr('Turn your story into a melody');
    $('v-listen').textContent = tr('Listen to examples');
    $('v-sub').textContent = tr('Tell your AI a story. It writes a melody as a text score. Paste that text here to listen.');
    $('v-by').textContent = names.length ? tr('{0} pieces by {1}', I18N.count(DATA.pieces.length), I18N.list(names)) : '';
    $('v-about').textContent = '';
    if (DATA.pieces.length > 1) add(tr('choose a piece'), () => togglePanel('p-pieces', renderPieces));
    $('veil').classList.add('show');
    return;
  }
  $('v-title').textContent = pieceTitle();
  $('v-by').textContent = [c.meta.by, c.meta.date].filter(Boolean).join(' · ');
  $('v-sub').textContent = c.meta.subtitle || '';
  $('v-about').textContent = mode === 'start' ? aboutLine() : '';
  const story = c.meta.notes || c.meta.story || inspiration();
  if (mode !== 'end' && story) add(tr('about this piece'), openAbout);
  if (mode === 'end' && player.ear.returns.length) add(tr('what came back'), openEar);
  if (mode === 'end') {
    const ms = app.moments.slice().sort((a, b) => a.t - b.t);
    for (const m of ms.slice(-6)) {
      const b = add('✶ ' + clock(m.t), () => { hideVeil(); again(m); });
      b.title = tr('hear how you got there');
    }
    if (story) add(tr('about this piece'), openAbout);
  }
  if (DATA.pieces.length > 1 && app.source.kind === 'builtin') add(concertLabel(), () => playConcert());
  if (DATA.pieces.length > 1) add(tr('choose a piece'), () => togglePanel('p-pieces', renderPieces));
  $('veil').classList.add('show');
}
function hideVeil() { $('veil').classList.remove('show'); }

// What a piece is about comes first. The built-in pieces carry a short
// inspiration (tools/about.json); a piece someone brings carries its composer's notes.
function inspiration() {
  if (app.source.kind !== 'builtin') return '';
  const a = DATA.pieces.find((pc) => pc.id === app.source.id)?.about;
  return a ? (a[I18N.lang] || a.en) : '';
}
function aboutLine() {
  return inspiration() || String(app.c.meta.notes || '').trim().split(/\n\s*\n/)[0].replace(/\s+/g, ' ');
}
// A piece that starts by itself shows its first line over the sky, briefly, then lets it go.
function firstLine(text) {
  const m = String(text).match(/^[\s\S]*?(?:[.!?](?=\s|$)|[。！？])/);
  const line = (m ? m[0] : String(text)).trim();
  return line.length > 140 ? line.slice(0, 137).trimEnd() + '…' : line;
}
let epigraphTimer = null;
function showEpigraph() {
  const el = $('epigraph'), text = firstLine(aboutLine());
  clearTimeout(epigraphTimer);
  el.classList.remove('show', 'gone');
  if (!text) return;
  el.querySelector('.t').textContent = pieceTitle();
  el.querySelector('.x').textContent = text;
  void el.offsetWidth;
  el.classList.add('show');
  epigraphTimer = setTimeout(hideEpigraph, 3400);
}
function hideEpigraph() {
  clearTimeout(epigraphTimer);
  const el = $('epigraph');
  if (el.classList.contains('show')) el.classList.replace('show', 'gone');
}
// On the opening screen, listening means the whole program, from the piece that is loaded.
function listenFromVeil() {
  if (!$('veil').classList.contains('welcome')) return start();
  const i = DATA.pieces.findIndex((pc) => pc.id === app.source.id);
  playConcert(Math.max(0, i));
}
$('v-listen').onclick = (e) => { e.stopPropagation(); listenFromVeil(); };
$('veil').onclick = () => listenFromVeil();

/* ------------------------------------------------------------ moments */

function marks() { return app.c.marks; }
function markBefore(t, slack = 0) { let best = null; for (const m of marks()) { if (m <= t + slack) best = m; else break; } return best; }
function markAfter(t) { for (const m of marks()) if (m > t) return m; return null; }

function markMoment() {
  if (!player.c) return;
  const now = player.now();
  const raw = Math.max(0, now - LATE);
  // the phrase you were hearing a few seconds ago probably began here
  let t = markBefore(raw, 0.5);
  if (t == null || t < raw - 5) t = raw;
  t = Math.max(0, Math.round(t * 100) / 100);
  const existing = app.moments.find((m) => Math.abs(m.t - t) < 0.6 && m.version === app.versions[app.vi].id);
  const m = existing || { t, version: app.versions[app.vi].id, label: '', made: Date.now() };
  if (!existing) app.moments.push(m);
  app.lastMoment = m;
  persist();
  renderMoments(m);
  toast(app.vi ? tr('kept <b>{0}</b> in {1}. Press <kbd>A</kbd> to hear how you got there.', clock(m.t), esc(app.versions[app.vi].label))
    : tr('kept <b>{0}</b>. Press <kbd>A</kbd> to hear how you got there.', clock(m.t)));
}

function leadIn(t) {
  let a = markBefore(t - 6);
  if (a == null || a < t - 16) a = t - 9;
  return Math.max(0, a);
}

function again(m) {
  m = m || app.lastMoment || app.moments.slice().sort((a, b) => b.made - a.made)[0];
  if (!m) { toast(tr('Nothing kept yet. When you hear something, press <kbd>W</kbd>, even a few seconds late.')); return; }
  app.lastMoment = m;
  const vi = app.versions.findIndex((v) => v.id === m.version);
  if (vi >= 0 && vi !== app.vi) switchVersion(vi, { quiet: true });
  player.clearLoop();
  setStay(false);
  const from = leadIn(m.t);
  player.seek(from);
  if (!player.playing) start();
  toast(tr('from <b>{0}</b>, to hear how you got to {1}', clock(from), clock(m.t)));
}

function deleteMoment(m) {
  app.moments = app.moments.filter((x) => x !== m);
  if (app.lastMoment === m) app.lastMoment = null;
  persist();
  renderMoments();
}

/* ------------------------------------------------------------ stay */

function toggleStay() {
  if (player.loop) { player.clearLoop(); setStay(false); toast(tr('moving on')); return; }
  const now = player.now();
  const scene = app.c.scenes.find(s => s.stay && s.t <= now && now < s.end);
  if (scene) {
    player.setLoop(scene.t, scene.end);
    setStay(true);
    if (!player.playing) start();
    toast(tr('staying here · <kbd>S</kbd> to move on'));
    return;
  }
  let a = markBefore(now - 1.2);
  if (a == null || a < now - 24) a = Math.max(0, now - 8);
  if (now - a < 3) { const a2 = markBefore(a - 0.1); if (a2 != null && now - a2 < 24) a = a2; }
  let b = markAfter(now + 0.8);
  if (b == null || b > now + 14) b = now + 4;
  if (!isFinite(app.c.duration)) b = Math.min(b, app.c.duration);
  if (b - a < 2.5) b = a + 4;
  player.setLoop(a, b);
  setStay(true);
  if (!player.playing) start();
  toast(tr('staying between <b>{0}</b> and <b>{1}</b>. <kbd>S</kbd> again to move on.', clock(a), clock(b)));
}
function setStay(on) {
  $('b-stay').classList.toggle('on', !!on);
  const el = $('tl-loop');
  if (on && player.loop && isFinite(app.c.duration)) {
    el.style.left = pct(player.loop.a) + '%';
    el.style.width = (pct(player.loop.b) - pct(player.loop.a)) + '%';
    el.classList.add('show');
  } else el.classList.remove('show');
}

/* ------------------------------------------------------------ versions */

function switchVersion(i, opts = {}) {
  if (i < 0 || i >= app.versions.length) return;
  const prev = app.c;
  app.vi = i;
  const c = compileVersion(app.versions[i]);
  app.c = c;
  view.setPiece(c);
  applyWorld();
  const voices = opts.voices !== undefined ? opts.voices : c.voices.map((v, k) => k);
  if (prev && prev.voices.length === c.voices.length && prev.voices.every((v, k) => v.name === c.voices[k].name && v.sample === c.voices[k].sample)) player.replace(c, voices);
  else { const t = player.now(); const was = player.playing; player.load(c, t); if (was) player.play(); }
  if (player.loop && isFinite(c.duration) && player.loop.b > c.duration) player.clearLoop();
  renderPieceChrome();
  if (!opts.quiet && i === 0) toast(tr('home: the piece as it was written'));
}

function newVersion(label, change, opts = {}) {
  const cur = app.versions[app.vi];
  const v = { id: 'v' + Date.now().toString(36) + Math.floor(Math.random() * 1e4), label, text: cur.text, take: cloneTake(cur.take), made: Date.now() };
  change(v);
  const c = compileVersion(v);
  const diff = L.firstDifference(app.c, c);
  if (diff === Infinity && !opts.force) { delete app.cache[v.id]; return null; }
  app.versions.push(v);
  persist();
  switchVersion(app.versions.length - 1, { voices: opts.voices === undefined ? null : opts.voices, quiet: true });
  return { v, diff };
}

function vary() {
  if (!player.c) return;
  const t = Math.round(player.now() * 100) / 100;
  const seed = (Math.random() * 4294967296) >>> 0;
  const r = newVersion(tr('re-rolled from {0}', clock(t)), (v) => { v.take.vary.push({ t, seed }); });
  if (!r) {
    const next = app.c.chance.find((x) => x >= t);
    toast(next == null ? tr('Nothing is left to chance after {0}: the rest is written. Try changing a voice, or the score.', clock(t))
      : tr('That roll came out the same. Try again?'));
    return;
  }
  const wait = r.diff - player.now();
  toast(tr('a new version from <b>{0}</b>.', clock(t)) + ' ' + (wait > 3 ? tr('The first difference arrives at <b>{0}</b>.', clock(r.diff)) : tr('It starts now.')) + ' ' + tr('<kbd>H</kbd> to go home.'));
}

function swapVoice(vi, inst) {
  const voice = app.c.voices[vi];
  const label = inst === voice.written ? tr('{0} on {1} again', voice.name, inst) : tr('{0} on {1}', voice.name, inst);
  const r = newVersion(label, (v) => { v.take.swap[voice.name] = inst === voice.written ? null : inst; }, { voices: [vi] });
  if (r) toast(tr('<b>{0}</b> is playing on <b>{1}</b> now.', esc(voice.name), inst) + ' ' + tr('<kbd>H</kbd> to go home.'));
  renderVoices();
}

function muteVoice(vi) {
  const voice = app.c.voices[vi];
  const muting = !voice.muted;
  const r = newVersion(muting ? tr('without the {0}', voice.name) : tr('with the {0}', voice.name), (v) => { v.take.mute[voice.name] = muting; }, { voices: [vi], force: true });
  if (r) toast(muting ? tr('without the <b>{0}</b>', esc(voice.name)) : tr('the <b>{0}</b> is back', esc(voice.name)));
  renderVoices();
}

function deleteVersion(i) {
  if (i <= 0) return;
  const v = app.versions[i];
  app.versions.splice(i, 1);
  app.moments = app.moments.filter((m) => m.version !== v.id);
  delete app.cache[v.id];
  if (app.vi === i) switchVersion(0, { quiet: true });
  else if (app.vi > i) app.vi--;
  persist();
  renderPieceChrome();
}

/* ------------------------------------------------------------ the score */

function openScore() {
  closePanels();
  const ta = $('s-text');
  ta.value = versionText(app.versions[app.vi]);
  renderWarnings(app.c);
  $('p-score').classList.add('show');
  // open at what is playing now: the line of the last sound that has started
  const now = player.now();
  let line = 0;
  for (const snd of app.c.sounds) { if (snd.t > now) break; if (snd.line) line = snd.line; }
  setTimeout(() => {
    if (!matchMedia('(pointer: coarse)').matches) ta.focus();
    if (!line) return;
    const lines = ta.value.split('\n');
    let a = 0;
    for (let i = 0; i < line - 1 && i < lines.length; i++) a += lines[i].length + 1;
    ta.setSelectionRange(a, a);
    const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
    ta.scrollTop = Math.max(0, (line - 6) * lh);
  }, 50);
}
function closeScore() { $('p-score').classList.remove('show'); $('s-text').blur(); }

function renderWarnings(c, fresh) {
  const box = $('s-warn');
  box.innerHTML = '';
  if (!c.warnings.length) {
    if (fresh) box.innerHTML = `<div class="ok">${tr('It reads cleanly. Playing.')}</div>`;
    return;
  }
  for (const w of c.warnings.slice(0, 60)) {
    const d = document.createElement('div');
    d.innerHTML = `<span>${w.line ? tr('line {0}', w.line) : tr('piece')}</span>${esc(w.msg)}`;
    d.onclick = () => selectLine(w.line);
    box.appendChild(d);
  }
}
function selectLine(n) {
  if (!n) return;
  const ta = $('s-text');
  const lines = ta.value.split('\n');
  let a = 0;
  for (let i = 0; i < n - 1 && i < lines.length; i++) a += lines[i].length + 1;
  ta.focus();
  ta.setSelectionRange(a, a + (lines[n - 1] || '').length);
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
  ta.scrollTop = Math.max(0, (n - 4) * lh);
}

function playScore() {
  const text = $('s-text').value;
  const cur = app.versions[app.vi];
  if (text === versionText(cur)) { renderWarnings(app.c, true); if (!player.playing) start(); return; }
  const before = versionText(cur).split('\n');
  const after = text.split('\n');
  let line = 0;
  while (line < after.length && after[line] === before[line]) line++;
  const r = newVersion(`edited at line ${line + 1}`, (v) => { v.text = text; }, { force: true });
  if (r) {
    renderWarnings(app.c, true);
    if (!player.playing) start();
    toast(tr('Playing your edit. <kbd>H</kbd> goes home to the piece as it was.'));
  }
}

function keepInLibrary(text) {
  const lib = library();
  const id = 'p' + Date.now().toString(36);
  lib.unshift({ id, title: titleOf(text), text, added: Date.now() });
  saveLibrary(lib);
  openPiece(text, { kind: 'library', id, title: titleOf(text) });
  toast(tr('<b>{0}</b> is in your pieces now.', esc(titleOf(text))));
}

function previewScore(text, fromChat = false) {
  const block = text.match(/```(?:melody|mld|text)?[ \t]*\r?\n([\s\S]*?)```/i);
  const score = fromChat ? window.MelodyPrompts.pastedScore(text) : (block ? block[1] : text).trim();
  const c = L.compile(score);
  if (!c.sounds.length) {
    const message = tr('No playable score found. Copy the entire block starting with melody: 1 from your AI’s reply.');
    if ($('year').open) $('year-error').textContent = message;
    else toast(message);
    return;
  }
  closePanels();
  closeScore();
  openPiece(score, { kind: 'preview', id: 'preview', title: c.meta.title });
  if (c.warnings.length) toast(tr('Some lines need attention. Open the score to check them.'));
}

function openFile(file) {
  if (!file) return;
  const fr = new FileReader();
  fr.onload = () => {
    const text = String(fr.result);
    if (/<html/i.test(text.slice(0, 400))) {
      const m = new RegExp(EMBED_OPEN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([\\s\\S]*?)<\\/script>').exec(text);
      if (m) { previewScore(m[1].replace(/<\\\/script/gi, '</script')); return; }
      toast(tr('That page has no piece inside it.'));
      return;
    }
    previewScore(text);
  };
  fr.readAsText(file);
}
$('file').onchange = (e) => { openFile(e.target.files[0]); e.target.value = ''; };

/* ------------------------------------------------------------ keeping */

function download(name, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
const fileName = (s) => (s || 'melody').replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'melody';

function keptText() {
  const v = app.versions[app.vi];
  const c = compileVersion(v);
  const moments = [];
  const seen = new Set();
  for (const m of (c.take.moments || []).concat(app.moments.filter((x) => x.version === v.id).map((x) => ({ t: x.t, label: x.label })))) {
    const k = Math.round(m.t * 100) + '|' + (m.label || '');
    if (seen.has(k)) continue;
    seen.add(k);
    moments.push(m);
  }
  moments.sort((a, b) => a.t - b.t);
  return L.writeTake(versionText(v), Object.assign({}, c.take, { moments }), app.vi ? v.label : '');
}

function keepMelody() {
  download(fileName(app.c.meta.title) + (app.vi ? ' (' + fileName(app.versions[app.vi].label) + ')' : '') + '.mld', new Blob([keptText()], { type: 'text/plain' }));
}

function standalone(text) {
  const safe = text.replace(/<\/script/gi, '<\\/script');
  let html = ORIGINAL_HTML;
  const re = new RegExp(EMBED_OPEN.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[\\s\\S]*?<\\/script>\\n?');
  const engineTag = '<script id="engine">';
  const at = html.indexOf(engineTag);
  // A page given to a friend must not carry the rest of the original program.
  const head = html.slice(0, at).replace(re, '')
    .replace('window.MOL_BANK = {};', () => 'window.MOL_BANK = ' + JSON.stringify(window.MOL_BANK) + ';')
    .replace(/window\.MOL_DATA = [\s\S]*?;<\/script>/,
    () => 'window.MOL_DATA = ' + JSON.stringify({ version: DATA.version, pieces: [], archive: [], language: DATA.language })
      .replace(/</g, '\\u003c') + ';</script>');
  html = head + EMBED_OPEN + safe + SCRIPT_CLOSE + '\n' + html.slice(at);
  html = html.replace(/<title>[\s\S]*?<\/title>/, () => '<title>' + esc(titleOf(text)) + ' · Melody of Life</title>');
  return html;
}
async function keepPage() {
  if (app.source.kind !== 'builtin' || app.vi) {
    const ok = confirm('This HTML includes your entire score, including any stories, names and comments. Review it before sharing. To share only the sound, cancel and export WAV. Save the page?');
    if (!ok) return;
  }
  const score = keptText(), title = fileName(app.c.meta.title);
  if (DATA.packs?.length) {
    toast(tr('Preparing the offline instrument…'));
    try { await A.completeBank(); } catch {
      toast(tr('Could not download the recordings. Save the .mld score or try again when online.'));
      return;
    }
  }
  download(title + '.html', new Blob([standalone(score)], { type: 'text/html' }));
  toast(tr('A page with the whole instrument and this piece inside. It needs nothing else to play.'));
}

let rendering = false;
async function keepSound(from, to, label) {
  if (rendering) return;
  rendering = true;
  try {
    const c = app.c;
    const mix = player.mix;
    if (to == null) to = isFinite(c.duration) ? c.duration : Math.max(600, player.now() + 60);
    toast(tr('keeping it as sound… <b>{0}%</b>', 0), 60000);
    const buf = await P.render(c, from, to, { mix, progress: (f) => toast(tr('keeping it as sound… <b>{0}%</b>', Math.round(f * 100)), 60000) });
    const name = fileName(c.meta.title) + (mix === 'full' ? '' : ' — ' + mixNames[mix]) + (label ? ' — ' + fileName(label) : '') + '.wav';
    download(name, A.encodeWav(buf));
    toast(tr('kept as <b>{0}</b>', esc(name)));
  } catch (e) {
    toast(tr('Could not render it here: {0}', esc(e.message || e)));
  }
  rendering = false;
}

// The player has the score. The listener receives only the rendered audio.
// No title, score text, story or track labels enter the listening notes.
async function listen(options = {}) {
  const c = app.c;
  const end = Math.min(isFinite(c.duration) ? c.duration : 600, options.until ?? Infinity);
  if (!Number.isFinite(end) || end <= 0) throw Error('Choose a positive duration in seconds.');
  const audio = await P.render(c, 0, end, { mix: player.mix, progress: options.progress, tail: 0 });
  const result = window.MelodyEar.scan(audio, options);
  if (options.pauseAfter != null && !result.pause) return 'No close return found after that point.';
  return window.MelodyEar.report(result);
}
async function keepListeningNotes() {
  if (rendering) return;
  rendering = true;
  try {
    const notes = await listen({ progress: f => toast(tr('listening to the recording… {0}%', Math.round(f * 100)), 60000) });
    download('listening.md', new Blob([notes], { type: 'text/markdown' }));
    toast(tr('listening notes saved · your score and story stay here'));
  } catch (err) {
    toast(tr('could not make listening notes · {0}', esc(err.message || err)));
  } finally { rendering = false; }
}

// A return has two continuations. Listen to either approach or an
// editable third reading. The audition never enters the live ear.
const earDialog = $('ear-dialog');
let chosen, preview, audition = 0, resumeAfterEar = false;
const Ear = window.MelodyEar, Returns = window.MelodyReturns;
function stopAudition() {
  audition++;
  if (preview) {
    const { ctx, source, volume } = preview;
    volume.gain.setTargetAtTime(0, ctx.currentTime, 0.012);
    source.stop(ctx.currentTime + 0.07);
    preview = null;
  }
  for (const button of earDialog.querySelectorAll('[data-part]')) {
    button.classList.remove('playing');
    button.querySelector('span').textContent = '▷';
  }
}
async function auditionPart(button) {
  const stop = button.classList.contains('playing');
  stopAudition();
  if (stop || !chosen) return;
  const token = audition, part = button.dataset.part;
  button.classList.add('playing');
  button.querySelector('span').textContent = '…';
  const ctx = player.context();
  // The transport uses AudioContext.suspend() for normal pauses. Keep
  // its clock stopped and use an independent context for this preview.
  const auditionCtx = new AudioContext({ sampleRate: ctx.sampleRate });
  try {
    await auditionCtx.resume();
    if (token !== audition) { auditionCtx.close(); return; }
    if (player.playing) { resumeAfterEar = true; await player.pause(); }
    const reply = part === 'reply';
    const score = reply ? L.compile(Returns.reply(chosen)) : app.c;
    const pivot = chosen[part] / Ear.HZ;
    const buffer = await P.render(score, reply ? 0 : pivot - Ear.BEFORE / Ear.HZ,
      reply ? score.duration : pivot + Ear.AFTER / Ear.HZ,
      { mix: reply ? 'full' : player.mix, tail: reply ? 2 : 0.5 });
    if (token !== audition) { auditionCtx.close(); return; }
    const source = auditionCtx.createBufferSource(), volume = auditionCtx.createGain();
    source.buffer = buffer;
    volume.gain.value = player.volume;
    source.connect(volume); volume.connect(auditionCtx.destination);
    preview = { ctx: auditionCtx, source, volume };
    source.onended = () => {
      auditionCtx.close();
      if (token === audition) { preview = null; stopAudition(); }
    };
    button.querySelector('span').textContent = 'Ⅱ';
    source.start();
  } catch (err) {
    auditionCtx.close();
    if (token === audition) {
      stopAudition();
      $('ear-shared').textContent = tr('Could not play this excerpt. {0}', err.message);
    }
  }
}
function drawContour(id, frames) {
  const svg = $(id);
  svg.replaceChildren();
  // One short stroke per quarter second. The vertical line marks the
  // instant at which the earlier continuation became a prediction.
  const ns = 'http://www.w3.org/2000/svg';
  function line(x, y, x2, y2, color, opacity) {
    const path = document.createElementNS(ns, 'line');
    for (const [k,v] of Object.entries({x1:x,y1:y,x2,y2,stroke:color,opacity})) path.setAttribute(k,v);
    svg.appendChild(path);
  }
  line(200, 1, 200, 49, 'currentColor', 0.34);
  frames.forEach(({peak,db},i) => {
    if (peak == null) return;
    const y = Math.max(3, Math.min(47, 76 - peak * 0.82));
    line(i*10+2, y, i*10+8, y, i < Ear.BEFORE ? '#c4cfe7' : id === 'ear-then' ? '#86e1de' : '#ffd3a1',
      Math.min(1, Math.max(0.28, (db + 60)/37)));
  });
}
function showReturns() {
  const list = player.ear.returns, select = $('ear-list');
  if (!list.includes(chosen)) chosen = list[0];
  $('ear-results').hidden = !chosen;
  $('ear-empty').hidden = !!chosen;
  select.replaceChildren();
  if (!chosen) {
    if ($('ear-scan').disabled) return;
    $('ear-status').textContent = player.playing && player.ear.tap
      ? tr('Listening as you play. A familiar passage takes at least sixteen seconds to recognize and compare.')
      : tr('Play the piece, or let the ear listen through the current mix offline.');
    return;
  }
  for (const m of list) select.add(new Option(Ear.time(m.old) + '  →  ' + Ear.time(m.at)));
  select.selectedIndex = list.indexOf(chosen);
  const data = Returns.describe(chosen);
  $('ear-then-at').textContent = Ear.time(chosen.old);
  $('ear-now-at').textContent = Ear.time(chosen.at);
  drawContour('ear-then', chosen.earlier);
  drawContour('ear-now', chosen.now);
  $('ear-shared').textContent = data.shared.length
    ? tr('The strings hold {0} under both endings.', I18N.list(data.shared))
    : tr('The two lines meet without a held string part.');
}
function openEar() {
  closePanels();
  if (!earDialog.open) earDialog.showModal();
  showReturns();
}
player.ear.onchange = () => {
  if (earDialog.open) showReturns();
};
$('ear-list').onchange = e => {
  stopAudition();
  chosen = player.ear.returns[e.target.selectedIndex];
  showReturns();
};
$('ear-scan').onclick = async () => {
  if (rendering) {
    $('ear-status').textContent = tr('Finishing another recording. Try again in a moment.');
    return;
  }
  const c = app.c, mix = player.mix;
  const button = $('ear-scan');
  button.disabled = true;
  rendering = true;
  const status = $('ear-status');
  try {
    status.textContent = tr('Listening…');
    const end = isFinite(c.duration) ? c.duration : 600;
    const buffer = await P.render(c, 0, end, { mix, tail: 0, progress: f => {
      status.textContent = tr('Listening… {0}%', Math.floor(100*f));
    } });
    if (c !== app.c || mix !== player.mix) return;
    const result = Ear.scan(buffer);
    for (const m of Ear.revisit(result).reverse()) player.ear.add(Returns.snapshot(result.frames, m));
    if (!player.ear.returns.length) status.textContent = tr('No close return this time. The piece may only say it once.');
  } catch (err) { status.textContent = err.message; }
  finally { button.disabled = false; rendering = false; }
};
$('ear-save').onclick = () => {
  if (chosen) download('reply-' + Ear.time(chosen.at).replace(':','-') + '.mld',
    new Blob([Returns.reply(chosen)], {type:'text/plain'}));
};
for (const b of earDialog.querySelectorAll('[data-part]')) b.onclick = () => auditionPart(b);
$('ear-close').onclick = () => earDialog.close();
earDialog.onclose = () => {
  stopAudition();
  if (resumeAfterEar) { resumeAfterEar = false; start(); }
};

function composeLink() {
  return location.hash === '#compose' ? 'story' : location.hash === '#2026' ? 'year' : null;
}
// Start with a story unless the listener follows the year link.
let composeMode = 'story';
// The notes come back in English, or in Chinese when the player is in Chinese,
// unless the listener picks another language for this visit.
let notesChoice = '';
function notesLanguage() {
  return notesChoice || (I18N.lang === 'zh' ? 'Chinese' : 'English');
}
function currentPrompt() {
  return window.MelodyPrompts.create({
    notesIn: $('year-notes-lang').value,
    recap: composeMode === 'year',
    manual: $('year-format').checked ? DATA.language : '',
    story: $('year-story').value,
  });
}
function refreshPrompts() {
  const pick = $('year-notes-lang');
  pick.value = notesLanguage();
  if (!pick.value) pick.value = 'English';
  syncNotes();
  $('year').dataset.mode = composeMode;
  $('year-title').textContent = tr(composeMode === 'year' ? 'What did your 2026 sound like?' : 'Turn your story into a melody');
  for (const b of document.querySelectorAll('.year-mode')) b.setAttribute('aria-pressed', String(b.dataset.mode === composeMode));
  $('year-status').textContent = '';
  $('year-extra').textContent = currentPrompt();
  $('year-manual').hidden = true;
  $('year-manual').value = '';
}
function kitText() {
  return DATA.language + '\n\n---\n\n' + 'Write an original wordless piece for the story I choose. In notes:, tell me what you heard, what you tried and what surprised you. Keep names and other personal details out of the score, notes included.';
}
function openYear(mode) {
  if (mode === 'year' || mode === 'story') composeMode = mode;
  closePanels();
  refreshPrompts();
  if (!$('year').open) $('year').showModal();
}
$('make-story').onclick = $('year-open').onclick = e => { e.stopPropagation(); openYear('story'); };
for (const b of document.querySelectorAll('.year-mode')) b.onclick = () => { composeMode = b.dataset.mode; refreshPrompts(); };
$('year-format').onchange = refreshPrompts;
$('year-story').oninput = () => { $('year-extra').textContent = currentPrompt(); $('year-status').textContent = ''; };
$('year-notes-lang').onchange = (e) => { notesChoice = e.target.value; refreshPrompts(); };

// The notes language opens a small menu of our own; the hidden select keeps the value.
const notesPick = $('year-notes-lang'), notesBtn = $('year-notes-btn'), notesMenu = $('year-notes-menu');
for (const o of notesPick.options) {
  const li = document.createElement('li');
  li.id = 'notes-' + o.value;
  li.setAttribute('role', 'option');
  li.dataset.value = o.value;
  li.textContent = o.textContent;
  notesMenu.appendChild(li);
}
let notesActive = null;
function syncNotes() {
  notesBtn.textContent = notesPick.selectedOptions[0]?.textContent || 'English';
  for (const li of notesMenu.children) li.setAttribute('aria-selected', String(li.dataset.value === notesPick.value));
}
function activateNote(li) {
  notesActive?.classList.remove('active');
  notesActive = li;
  if (!li) return;
  li.classList.add('active');
  notesMenu.setAttribute('aria-activedescendant', li.id);
  li.scrollIntoView({ block: 'nearest' });
}
function showNotes(open) {
  notesMenu.hidden = !open;
  notesBtn.setAttribute('aria-expanded', String(open));
  if (!open) return;
  activateNote(notesMenu.querySelector('[aria-selected="true"]') || notesMenu.firstElementChild);
  notesMenu.focus({ preventScroll: true });
}
function chooseNote(li) {
  notesPick.value = li.dataset.value;
  notesPick.dispatchEvent(new Event('change'));
  showNotes(false);
  notesBtn.focus();
}
notesBtn.onclick = (e) => { e.stopPropagation(); showNotes(notesMenu.hidden); };
notesBtn.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); showNotes(true); } };
notesMenu.onclick = (e) => { const li = e.target.closest('li'); if (li) chooseNote(li); };
notesMenu.onpointermove = (e) => { const li = e.target.closest('li'); if (li && li !== notesActive) activateNote(li); };
notesMenu.onkeydown = (e) => {
  const items = [...notesMenu.children], i = items.indexOf(notesActive);
  const go = (j) => { e.preventDefault(); activateNote(items[Math.max(0, Math.min(items.length - 1, j))]); };
  if (e.key === 'ArrowDown') go(i + 1);
  else if (e.key === 'ArrowUp') go(i - 1);
  else if (e.key === 'Home') go(0);
  else if (e.key === 'End') go(items.length - 1);
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (notesActive) chooseNote(notesActive); }
  else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); showNotes(false); notesBtn.focus(); }
  else if (e.key === 'Tab') showNotes(false);
  else if (e.key.length === 1) { const k = e.key.toLowerCase(), hit = items.find((li, j) => j > i && li.textContent.toLowerCase().startsWith(k)) || items.find((li) => li.textContent.toLowerCase().startsWith(k)); if (hit) activateNote(hit); }
};
document.addEventListener('pointerdown', (e) => { if (!notesMenu.hidden && !e.target.closest('.year-lang')) showNotes(false); });
$('year').addEventListener('close', () => showNotes(false));
$('year').onclose = () => {
  if (composeLink()) {
    try { history.replaceState(null, '', app.source.kind === 'builtin' ? '#' + app.source.id : location.pathname + location.search); } catch {}
  }
  $('year-text').value = '';
  $('year-error').textContent = '';
  $('year-review').open = false;
};
$('year-try').onclick = newScore;
$('year-file').onclick = () => $('file').click();
$('year-play').onclick = () => previewScore($('year-text').value, true);
$('year-copy').onclick = () => {
  // A story is written down before it is sent: the composer starts from all of it.
  if (composeMode === 'story' && !$('year-story').value.trim()) {
    $('year-status').textContent = tr('Write your story down first.');
    $('year-story').focus();
    return;
  }
  copyKit('music');
};

async function copyKit(mode = 'guide') {
  const text = mode === 'guide' ? kitText() : currentPrompt();
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const ta = document.createElement('textarea');
    ta.value = text; ($('year').open ? $('year') : document.body).appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
  }
  if (mode !== 'guide') {
    const manual = $('year-manual');
    manual.hidden = ok;
    if (!ok) {
      manual.value = text;
      manual.focus();
      manual.select();
      $('year-status').textContent = tr('Press and hold to copy the selected prompt.');
      return;
    }
  }
  const message = ok ? tr('Copied. Paste it into your AI chat and press Send.')
    : tr('Clipboard unavailable. Send the downloaded text file to your AI.');
  if (mode !== 'guide') $('year-status').textContent = message;
  else toast(message);
  if (!ok) download('Melody of Life — ' + mode + '.md', new Blob([text], { type: 'text/markdown' }));
}
/* ------------------------------------------------------------ chrome */

function pct(t) {
  const d = isFinite(app.c.duration) ? app.c.duration : Math.max(600, player.now() * 1.2);
  return Math.max(0, Math.min(100, (t / d) * 100));
}

// A listening choice, independent of edits to the score and its random seed.
const mixNames = {
  get full() { return tr('full piece'); },
  get lead() { return tr('main melody'); },
  get backing() { return tr('side melody'); },
};
function showMix() {
  // Only surface the mix pill when actively isolated; full mode stays quiet (all choices live in ⋯ and L / Shift+L).
  $('mix').hidden = !app.c.hasLead || player.mix === 'full';
  view.mix = player.mix;
  for (const button of $('mix').children) {
    button.setAttribute('aria-pressed', String(button.dataset.mix === player.mix));
  }
}
function listenFor(mode) {
  if (!app.c.hasLead) return toast(tr('This score has no marked melody. Add <b>lead=</b> to a scene.'));
  player.setMix(mode);
  showMix();
  if ($('p-more').classList.contains('show')) renderMore();
  wake();
}
for (const button of $('mix').children) button.onclick = () => listenFor(button.dataset.mix);
function home() {
  if (player.mix !== 'full') listenFor('full');
  if (app.vi) switchVersion(0);
  else toast(tr('you are home'));
}

function renderPieceChrome() {
  const c = app.c;
  if (!c.hasLead && player.mix !== 'full') player.setMix('full');
  showMix();
  $('h-title').textContent = pieceTitle();
  const v = app.versions[app.vi];
  $('h-version').innerHTML = app.vi ? `<b>${esc(v.label)}</b> · <span class="clickable" id="go-home">${tr('home')}</span>`
    : app.versions.length > 2 ? tr('home · {0} other versions', app.versions.length - 1) : app.versions.length > 1 ? tr('home · one other version') : '';
  const gh = $('go-home');
  if (gh) gh.onclick = () => switchVersion(0);
  const sc = $('tl-scenes');
  sc.innerHTML = '';
  if (isFinite(c.duration)) for (const s of c.scenes.slice(1)) { const e = document.createElement('span'); e.style.left = pct(s.t) + '%'; sc.appendChild(e); }
  renderMoments();
  setStay(!!player.loop);
  if ($('p-voices').classList.contains('show')) renderVoices();
  if ($('p-more').classList.contains('show')) renderMore();
  if ($('p-pieces').classList.contains('show')) renderPieces();
  document.title = app.source.kind === 'builtin' ? pieceTitle() + ' · Melody of Life' : 'Melody of Life';
}

function renderMoments(fresh) {
  const box = $('tl-moments');
  box.innerHTML = '';
  if (!app.c) return;
  const cur = app.versions[app.vi].id;
  for (const m of app.moments) {
    if (!isFinite(app.c.duration) && m.t > pct(100)) continue;
    const b = document.createElement('button');
    b.innerHTML = ICON.star;
    b.style.left = pct(m.t) + '%';
    if (m.version !== cur) b.classList.add('other');
    if (m === fresh) b.classList.add('fresh');
    const vl = app.versions.find((v) => v.id === m.version);
    b.title = `${clock(m.t)}${vl && vl.id !== 'home' ? ' · ' + vl.label : ''}\n` + tr('click: hear how you got there · shift-click: forget it');
    b.onclick = (e) => { e.stopPropagation(); if (e.shiftKey) deleteMoment(m); else again(m); };
    box.appendChild(b);
  }
}

function renderVoices() {
  const p = $('p-voices');
  const c = app.c;
  const insts = Object.keys(L.INSTRUMENTS);
  let h = `<h3>${tr('voices')}</h3>`;
  c.voices.forEach((v, i) => {
    h += `<div class="row ${v.muted ? 'muted' : ''}"><span class="dot" style="color:${esc(v.color)};background:${esc(v.color)}"></span>` +
      `<span class="name" title="${esc(tr('written for {0}', v.written))}">${esc(v.name)}</span>` +
      `<select data-v="${i}" aria-label="${esc(tr('instrument for {0}', v.name))}">${insts.map((n) => `<option value="${n}" ${n === v.inst ? 'selected' : ''}>${n}${n === v.written ? ' ·' : ''}</option>`).join('')}</select>` +
      `<button class="act" data-mute="${i}">${v.muted ? tr('bring back') : tr('silence')}</button></div>`;
  });
  h += `<p class="note">${tr('Give the same line to another instrument, or take a voice away. Each change is a new version; <kbd>H</kbd> always brings you home.')}</p>`;
  h += renderVersionList();
  p.innerHTML = h;
  p.querySelectorAll('select[data-v]').forEach((s) => { s.onchange = () => swapVoice(+s.dataset.v, s.value); });
  p.querySelectorAll('[data-mute]').forEach((b) => { b.onclick = () => muteVoice(+b.dataset.mute); });
  bindVersionList(p);
}

function renderVersionList() {
  if (app.versions.length < 2) return '';
  let h = `<h3>${tr('versions')}</h3>`;
  app.versions.forEach((v, i) => {
    h += `<div class="row clickable ${i === app.vi ? 'current' : ''}" data-ver="${i}"><span class="name">${i === 0 ? tr('home') : esc(v.label)}</span>` +
      `<span class="sub">${app.moments.filter((m) => m.version === v.id).length ? '✶' : ''}</span>` +
      (i ? `<button class="act" data-delver="${i}" title="${tr('forget this version')}">×</button>` : '') + '</div>';
  });
  return h;
}
function bindVersionList(p) {
  p.querySelectorAll('[data-ver]').forEach((r) => { r.onclick = () => switchVersion(+r.dataset.ver); });
  p.querySelectorAll('[data-delver]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); deleteVersion(+b.dataset.delver); }; });
}

function renderPieces() {
  const p = $('p-pieces');
  let h = `<h3>${tr('pieces')}</h3>`;
  DATA.pieces.forEach((pc, i) => {
    const cur = app.source && app.source.kind === 'builtin' && app.source.id === pc.id;
    h += `<button class="wide ${cur ? 'current' : ''}" data-builtin="${i}">${esc(pc.title)}<small>${esc(pc.line || '')}</small></button>`;
  });
  if (DATA.pieces.length > 1) {
    h += `<button class="wide" id="pc-concert">${app.concert ? tr('stop after this piece') : concertLabel()}</button>`;
  }
  if (DATA.archive?.length) {
    h += `<details><summary>${tr('earlier performances')}</summary>`;
    DATA.archive.forEach((pc, i) => {
      h += `<button class="wide" data-archive="${i}">${esc(pc.title)}<small>${esc(pc.edition)}</small></button>`;
    });
    h += '</details>';
  }
  h += `<h3>${tr('yours')}</h3>`;
  library().forEach((pc, i) => {
    const cur = app.source && app.source.kind === 'library' && app.source.id === pc.id;
    h += `<div class="row clickable ${cur ? 'current' : ''}" data-lib="${i}"><span class="name">${esc(pc.title)}</span><span class="sub">${new Date(pc.added).toLocaleDateString()}</span><button class="act" data-dellib="${i}" title="${tr('remove from your pieces')}">×</button></div>`;
  });
  h += `<button class="wide warm" id="pc-make">✦ ${tr('Make a melody')}</button>`;
  h += `<button class="wide" id="pc-open">${tr('open a .mld file…')}<small>${tr('or drop one anywhere on the window')}</small></button>`;
  p.innerHTML = h;
  p.querySelectorAll('[data-builtin]').forEach((b) => { b.onclick = () => { const pc = DATA.pieces[+b.dataset.builtin]; closePanels(); openPiece(pc.text, { kind: 'builtin', id: pc.id, title: pc.title }); }; });
  p.querySelectorAll('[data-lib]').forEach((r) => { r.onclick = () => { const pc = library()[+r.dataset.lib]; closePanels(); openPiece(pc.text, { kind: 'library', id: pc.id, title: pc.title }); }; });
  p.querySelectorAll('[data-dellib]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); const lib2 = library(); lib2.splice(+b.dataset.dellib, 1); saveLibrary(lib2); renderPieces(); }; });
  if ($('pc-concert')) $('pc-concert').onclick = () => {
    if (app.concert) { app.concert = false; closePanels(); }
    else playConcert();
  };
  p.querySelectorAll('[data-archive]').forEach(b => { b.onclick = () => {
    const pc = DATA.archive[+b.dataset.archive];
    closePanels();
    openPiece(pc.text, { kind: 'archive', id: pc.id, title: pc.title });
  }; });
  $('pc-make').onclick = () => openYear('story');
  $('pc-open').onclick = () => $('file').click();
}

const BLANK = `melody: 1
title: A new piece
tempo: 72
key: D major
voice hand: piano sample=upright

scene "1" lead=hand
  hand: mp A4:1 D5:2 C#5:1
        B4:1 F#4:2 E4:1 D4:3
`;

function newScore() {
  // Start fresh. Edits here belong to a temporary preview, never to the
  // previously selected piece or the browser's saved versions of it.
  previewScore(BLANK);
  openScore();
}

// The everyday things first. Everything for close listening and composing waits under "more tools".
let toolsOpen = false;
function renderMore() {
  const p = $('p-more');
  const ms = app.moments.slice().sort((a, b) => b.made - a.made);
  const last = app.lastMoment || ms[0];
  const item = (id, label, small, key) => `<button class="wide" id="${id}">${key ? `<kbd>${key}</kbd>` : ''}${label}${small ? `<small>${small}</small>` : ''}</button>`;
  let h = item('m-about', tr('about this piece'), '', 'I');
  h += `<div class="row"><span class="name">${tr('volume')}</span><input type="range" id="m-vol" min="0" max="1.4" step="0.01" value="${player.volume}" aria-label="${tr('volume')}"></div>`;
  h += item('m-melody', tr('save the score'), tr('.mld file, with your changes'));
  h += item('m-sound', tr('save as sound'), esc(mixNames[player.mix]) + ' · WAV');
  h += item('m-help', tr('how to use'), '', '?');
  h += `<details id="m-tools"${toolsOpen ? ' open' : ''}><summary>${tr('more tools')}</summary>`;
  h += `<h3>${tr('listening')}</h3>`;
  if (app.c.hasLead) {
    const b = (id, mode, label) => `<button class="act" id="${id}">${player.mix === mode ? `<b>${label}</b>` : label}</button>`;
    h += `<div class="row"><span class="name">${tr('listen to')}</span>${b('m-mix-full', 'full', tr('full'))}${b('m-mix-lead', 'lead', tr('main'))}${b('m-mix-bg', 'backing', tr('side'))}</div>`;
  }
  h += item('m-voices', tr('voices'), tr('mute or swap any instrument'));
  h += item('m-wait', tr('wait — that part'), tr('mark the phrase from a few seconds ago'), 'W');
  h += item('m-again', tr('again'), tr('step back and hear how you got here'), 'A');
  h += item('m-stay', player.loop ? tr('move on') : tr('stay here'), player.loop ? '' : tr('repeat this passage'), 'S');
  h += item('m-vary', tr('change one small thing'), tr('re-roll chance from here on'), 'V');
  if (app.vi) h += item('m-home', tr('back home'), tr('the piece as written'), 'H');
  h += renderVersionList();
  h += `<h3>${tr('composing')}</h3>`;
  h += item('m-score', tr('read or change the score'), tr('every edit is a new version'), 'E');
  h += item('m-new', tr('write one from scratch'), tr('a blank score'));
  h += item('m-kit', tr('copy the composer kit'), tr('the guide and an example, for any AI'));
  h += item('m-returns', tr('what came back'), tr('returns, and a duet made from them'), 'R');
  h += item('m-photo', tr('a frequency photo'), tr('time across, pitch up, loudness as brightness'), 'G');
  h += item('m-ear', tr('listening notes for the composer'), tr('a reading of the sound, without score or story · .md'));
  h += item('m-page', tr('this piece inside its own page'), tr('one .html file that plays offline. It includes the notes and story, so check before sharing.'));
  if (last) h += item('m-moment', tr('the moment at {0}, as sound', clock(last.t)), tr('from how you got there to a little after'));
  h += `<h3>${tr('screen')}</h3>`;
  h += `<div class="row" style="flex-wrap:wrap"><span class="name" style="flex:1 0 100%">${tr('background')} <kbd>B</kbd></span>` +
    V.WALLPAPERS.map((w) => `<button class="act" data-wp="${w.id}">${view.wallpaper === w.id ? `<b>${tr(w.name)}</b>` : tr(w.name)}</button>`).join('') + '</div>';
  if (app.c.margins.length) h += `<div class="row"><span class="name">${tr('margins')}</span><button class="act" id="m-margins">${app.margins ? tr('shown') : tr('hidden')}</button></div>`;
  h += '</details>';
  p.innerHTML = h;
  const act = (id, fn) => { $(id).onclick = () => { closePanels(); fn(); }; };
  act('m-about', openAbout);
  $('m-vol').oninput = (e) => player.setVolume(+e.target.value);
  $('m-melody').onclick = keepMelody;
  $('m-sound').onclick = () => keepSound(0, null, app.vi ? app.versions[app.vi].label : '');
  act('m-help', openHelp);
  $('m-tools').addEventListener('toggle', (e) => { toolsOpen = e.target.open; });
  if (app.c.hasLead) {
    $('m-mix-full').onclick = () => { listenFor('full'); renderMore(); };
    $('m-mix-lead').onclick = () => { listenFor('lead'); renderMore(); };
    $('m-mix-bg').onclick = () => { listenFor('backing'); renderMore(); };
  }
  $('m-voices').onclick = () => togglePanel('p-voices', renderVoices);
  act('m-wait', markMoment);
  act('m-again', () => again());
  act('m-stay', toggleStay);
  act('m-vary', vary);
  if (app.vi) act('m-home', home);
  act('m-score', openScore);
  act('m-new', newScore);
  $('m-kit').onclick = () => copyKit();
  act('m-returns', openEar);
  act('m-photo', () => openPhoto());
  $('m-ear').onclick = keepListeningNotes;
  $('m-page').onclick = keepPage;
  if (last) $('m-moment').onclick = () => keepSound(leadIn(last.t), Math.min(isFinite(app.c.duration) ? app.c.duration : Infinity, last.t + 20), tr('the moment at {0}', clock(last.t).replace(':', '.')));
  p.querySelectorAll('[data-wp]').forEach((b) => { b.onclick = () => { setWallpaper(b.dataset.wp); renderMore(); }; });
  if ($('m-margins')) $('m-margins').onclick = () => { setMargins(!app.margins); renderMore(); };
  bindVersionList(p);
}

function togglePanel(id, render) {
  const el = $(id);
  const open = !el.classList.contains('show');
  closePanels();
  if (open) { render(); el.classList.add('show'); }
}
function closePanels() { for (const id of ['p-voices', 'p-pieces', 'p-more']) $(id).classList.remove('show'); }
function closeOverlays() { $('o-help').classList.remove('show'); $('o-about').classList.remove('show'); }

/* ------------------------------------------------------------ the frequency photo */

const Photo = window.MelodyPhoto;
const photo = {
  dialog: $('photo-dialog'),
  canvas: $('photo-canvas'),
  ctx: $('photo-canvas').getContext('2d'),
  base: null, audio: null, c: null, mix: null, end: 0, duration: 0, openEnded: false,
  from: 0, to: 0, plot: null, levels: null, seq: 0, lastT: null,
  dragging: false, loupe: false, selA: null, selB: null, task: null,
};
const photoStatus = $('photo-status');

function photoZoomed() { return !!(photo.audio && (photo.from > 0.05 || photo.to < photo.duration - 0.05)); }
function photoPlayLabel(on) {
  const b = $('photo-play');
  b.textContent = on ? tr('❚❚ pause') : tr('▷ listen');
  b.setAttribute('aria-label', on ? tr('pause the sound') : tr('listen to the sound'));
}

function drawPhotoAt(t) {
  if (!photo.base || !photo.plot) return;
  t = Math.max(0, Math.min(photo.duration, t));
  const ctx = photo.ctx, p = photo.plot;
  const from = photo.from, to = photo.to, span = Math.max(0.01, to - from);
  ctx.clearRect(0, 0, photo.canvas.width, photo.canvas.height);
  ctx.drawImage(photo.base, 0, 0);
  if (t >= from && t <= to) {
    const x = p.x0 + ((t - from) / span) * (p.x1 - p.x0);
    ctx.save();
    ctx.strokeStyle = '#ffe4b7'; ctx.lineWidth = 1.6;
    ctx.shadowColor = 'rgba(255,173,92,0.9)'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.moveTo(x, p.y0 - 5); ctx.lineTo(x, p.waveY1 + 4); ctx.stroke();
    ctx.fillStyle = '#ffe4b7';
    ctx.beginPath(); ctx.arc(x, p.y0 - 5, 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  if (photo.selA != null && photo.selB != null) {
    const xa = Math.min(photo.selA, photo.selB), xb = Math.max(photo.selA, photo.selB);
    ctx.save();
    ctx.fillStyle = 'rgba(255,216,155,0.14)';
    ctx.strokeStyle = 'rgba(255,216,155,0.78)';
    ctx.lineWidth = 1.25;
    ctx.fillRect(xa, p.y0, xb - xa, p.waveY1 - p.y0);
    ctx.strokeRect(xa + 0.5, p.y0 + 0.5, Math.max(1, xb - xa - 1), p.waveY1 - p.y0 - 1);
    ctx.restore();
  }
  $('photo-time').textContent = clock(t) + ' / ' + clock(photo.duration);
  photo.lastT = t;
}

function showPhoto() {
  if (!photo.base || !photo.plot) return;
  photo.lastT = null;
  photo.canvas.width = photo.base.width;
  photo.canvas.height = photo.base.height;
  photo.ctx.imageSmoothingEnabled = true;
  photoStatus.textContent = '';
  const z = photoZoomed();
  $('photo-reset').hidden = !z;
  $('photo-mix').textContent = mixNames[photo.mix] + ' · ' +
    (z ? clock(photo.from) + '–' + clock(photo.to) : (photo.openEnded ? tr('first ten minutes') : clock(photo.duration)));
  $('photo-canvas').setAttribute('aria-label', tr('Frequency photo of the sound: time runs left to right, pitch rises upward, brightness is loudness.'));
  drawPhotoAt(Math.min(player.now(), photo.duration));
  $('photo-save').disabled = false;
}

async function developPhoto(opts = {}) {
  if (!photo.audio) return false;
  const seq = ++photo.seq;
  const end = photo.duration;
  const from = clamp(opts.from ?? 0, 0, Math.max(0, end - 0.1));
  const to = clamp(opts.to ?? end, Math.min(end, from + 0.1), end);
  if (photo.dialog.open) photoStatus.textContent = tr('developing the photograph…');
  const result = await Photo.photograph(photo.audio, {
    duration: end, from, to, fmin: opts.fmin, fmax: opts.fmax, pitches: opts.pitches,
    onProgress: (f) => {
      if (seq !== photo.seq || !photo.dialog.open) return;
      photoStatus.textContent = tr('developing the photograph… {0}%', Math.floor(f * 100));
    },
  });
  if (seq !== photo.seq) return false;
  photo.base = result.base; photo.plot = result.plot; photo.levels = result.levels;
  photo.from = result.from; photo.to = result.to;
  if (photo.dialog.open) showPhoto();
  return true;
}

function ensurePhoto(opts = {}) {
  const c = app.c, mix = player.mix;
  if (!c) return Promise.resolve(false);
  const openEnded = !isFinite(c.duration);
  const end = openEnded ? 600 : c.duration;
  const wantZoom = opts && (opts.from != null || opts.to != null || opts.fmin != null || opts.fmax != null || opts.pitches != null);
  if (photo.audio && photo.c === c && photo.mix === mix && photo.end === end && photo.openEnded === openEnded) {
    if (wantZoom) return developPhoto(opts);
    showPhoto(); return Promise.resolve(true);
  }
  // The listener may close the panel while a photograph is developing and
  // open it again. Wait on the same render rather than starting a second one.
  if (photo.task) {
    const t = photo.task;
    if (t.c === c && t.mix === mix && t.end === end && t.openEnded === openEnded) {
      if (photo.dialog.open) photoStatus.textContent = t.stage;
      return wantZoom ? t.promise.then((ok) => ok ? developPhoto(opts) : false) : t.promise;
    }
    if (photo.dialog.open) photoStatus.textContent = tr('still finishing another recording — one moment');
    return Promise.resolve(false);
  }
  if (rendering) {
    if (photo.dialog.open) photoStatus.textContent = tr('still finishing another recording — one moment');
    return Promise.resolve(false);
  }
  rendering = true;
  const seq = ++photo.seq;
  photo.base = null; photo.audio = null; photo.c = null; photo.mix = mix; photo.end = end; photo.openEnded = openEnded;
  photo.duration = end; photo.from = 0; photo.to = end; photo.plot = null; photo.levels = null;
  $('photo-save').disabled = true;
  $('photo-reset').hidden = true;
  $('photo-mix').textContent = mixNames[mix] + ' · ' + (openEnded ? tr('first ten minutes') : clock(end));
  $('photo-time').textContent = '';
  photo.ctx.clearRect(0, 0, photo.canvas.width, photo.canvas.height);
  if (photo.dialog.open) photoStatus.textContent = tr('rendering the sound… {0}%', 0);
  const task = { c, mix, end, openEnded, stage: 'rendering the sound…', promise: null };
  photo.task = task;
  task.promise = (async () => {
    try {
      let last = -1;
      const audio = await P.render(c, 0, end, { mix, tail: 0, progress: (f) => {
        if (seq !== photo.seq || !photo.dialog.open) return;
        const pc = Math.floor(f * 100);
        if (pc !== last && pc % 2 === 0) { last = pc; photoStatus.textContent = tr('rendering the sound… {0}%', pc); }
      }});
      if (seq !== photo.seq) return false;
      task.stage = 'developing the photograph…';
      if (photo.dialog.open) photoStatus.textContent = task.stage;
      const result = await Photo.photograph(audio, {
        duration: end, from: opts.from, to: opts.to, fmin: opts.fmin, fmax: opts.fmax, pitches: opts.pitches,
        onProgress: (f) => {
          if (seq !== photo.seq || !photo.dialog.open) return;
          const pc = Math.floor(f * 100);
          if (pc !== last && pc % 4 === 0) { last = pc; photoStatus.textContent = tr('developing the photograph… {0}%', pc); }
        },
      });
      if (seq !== photo.seq) return false;
      const current = app.c === c && player.mix === mix;
      if (current) {
        photo.c = c; photo.mix = mix; photo.end = end; photo.openEnded = openEnded;
        photo.audio = audio; photo.base = result.base; photo.duration = result.duration;
        photo.from = result.from; photo.to = result.to; photo.plot = result.plot; photo.levels = result.levels;
        if (photo.dialog.open) showPhoto();
      }
      return current;
    } catch (err) {
      if (seq === photo.seq && photo.dialog.open) photoStatus.textContent = tr('could not render the sound · {0}', err.message || err);
      return false;
    } finally {
      if (photo.task === task) photo.task = null;
      if (seq === photo.seq) rendering = false;
    }
  })();
  return task.promise;
}

function openPhoto(opts) {
  const c = app.c;
  if (!c) return Promise.resolve(false);
  const mix = player.mix;
  const end = isFinite(c.duration) ? c.duration : 600;
  const same = photo.task && photo.task.c === c && photo.task.mix === mix && photo.task.end === end;
  if (rendering && !same) { toast(tr('still finishing another recording — one moment')); return Promise.resolve(false); }
  closePanels(); closeOverlays();
  if (!photo.dialog.open) photo.dialog.showModal();
  photoPlayLabel(player.playing);
  wake(true);
  return ensurePhoto(opts || {});
}

function photoCanvasX(e) {
  const r = photo.canvas.getBoundingClientRect();
  return clamp((e.clientX - r.left) / Math.max(1, r.width), 0, 1) * photo.canvas.width;
}
function photoTimeAtX(x) {
  const p = photo.plot;
  const f = clamp((x - p.x0) / (p.x1 - p.x0), 0, 1);
  return photo.from + f * Math.max(0.01, photo.to - photo.from);
}
function photoSeek(e) {
  if (!photo.base || !photo.plot) return;
  const t = photoTimeAtX(photoCanvasX(e));
  player.seek(t);
  if ($('veil').classList.contains('show') && t > 0) hideVeil();
  drawPhotoAt(t);
  wake(true);
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

$('photo-close').onclick = () => photo.dialog.close();
$('photo-play').onclick = () => { if (app.c) { togglePlay(); wake(); } };
$('photo-loupe').onclick = () => {
  photo.loupe = !photo.loupe;
  $('photo-loupe').classList.toggle('on', photo.loupe);
  toast(photo.loupe ? 'drag across a stretch to zoom in' : 'click to go to a moment');
};
$('photo-reset').onclick = () => { if (photo.audio) developPhoto({ from: 0, to: photo.duration }); };
$('photo-save').onclick = () => {
  if (!photo.base) return;
  const range = photoZoomed() ? ' — ' + clock(photo.from) + '-' + clock(photo.to) : '';
  const name = fileName(app.c.meta.title) + (photo.mix === 'full' ? '' : ' — ' + mixNames[photo.mix]) + range + ' — frequency photo.png';
  photo.base.toBlob((blob) => { if (blob) download(name, blob); }, 'image/png');
};
photo.canvas.addEventListener('pointerdown', (e) => {
  if ((e.button != null && e.button !== 0) || !photo.base || !photo.plot) return;
  photo.dragging = true;
  try { photo.canvas.setPointerCapture(e.pointerId); } catch (err) { /* fine */ }
  if (photo.loupe || e.shiftKey) {
    const x = clamp(photoCanvasX(e), photo.plot.x0, photo.plot.x1);
    photo.selA = x; photo.selB = x;
    drawPhotoAt(player.now());
  } else {
    photoSeek(e);
  }
});
photo.canvas.addEventListener('pointermove', (e) => {
  if (!photo.dragging) return;
  if (photo.selA != null) {
    photo.selB = clamp(photoCanvasX(e), photo.plot.x0, photo.plot.x1);
    drawPhotoAt(player.now());
  } else {
    photoSeek(e);
  }
});
const endPhotoDrag = () => {
  if (photo.selA != null && photo.selB != null) {
    const xa = Math.min(photo.selA, photo.selB), xb = Math.max(photo.selA, photo.selB);
    photo.selA = null; photo.selB = null;
    photo.dragging = false;
    if (xb - xa >= 12 && photo.audio) {
      const from = photoTimeAtX(xa), to = photoTimeAtX(xb);
      photo.loupe = false; $('photo-loupe').classList.remove('on');
      developPhoto({ from, to });
      return;
    }
    drawPhotoAt(player.now());
  }
  photo.dragging = false;
};
photo.canvas.addEventListener('pointerup', endPhotoDrag);
photo.canvas.addEventListener('pointercancel', endPhotoDrag);
photo.canvas.addEventListener('dblclick', () => { if (photoZoomed()) developPhoto({ from: 0, to: photo.duration }); });
photo.dialog.addEventListener('close', endPhotoDrag);
player.listen('state', (on) => { if (photo.dialog.open) photoPlayLabel(on); });

function compileSolo(c, name) {
  if (!c || !Array.isArray(c.voices)) throw Error('Pass a compiled piece and a voice name.');
  const vi = c.voices.findIndex((v) => v.name === name);
  if (vi < 0) throw Error('There is no voice named "' + name + '".');
  const voices = c.voices.map((v, i) => Object.assign({}, v, { muted: i !== vi }));
  const sounds = c.sounds.map((s) => {
    if (s.v === vi) return s.muted ? Object.assign({}, s, { muted: false }) : s;
    return s.muted ? s : Object.assign({}, s, { muted: true });
  });
  return Object.assign({}, c, { voices, sounds, hasLead: false });
}
function saveFile(blob, name) {
  if (!(blob instanceof Blob)) throw Error('Pass a Blob, for example mol.A.encodeWav(buffer).');
  download(name || 'melody-of-life.bin', blob);
}
function molHelp() {
  return [
    'Melody of Life ' + DATA.version + ' · hooks for a composer at the console',
    '  mol.app.c                         the compiled piece (app.versions, app.vi)',
    '  mol.player.mix                    full | lead | backing',
    '  await mol.openPhoto({ from, to })   open the frequency photo (or zoom close)',
    '  await mol.listen({ until: 35 })   a text reading of the rendered mix',
    '  await mol.listen({ pauseAfter: 0 })  find a return in the sound',
    '  const one = mol.solo(mol.app.c, "singer")  a copy with one voice left',
    '  const buf = await mol.render(one, 0, 60, { tail: 0 })  an AudioBuffer',
    '  mol.save(mol.A.encodeWav(buf), "one.wav")  save a Blob',
    '  mol.heard()                       what the ear has been hearing',
  ].join('\n');
}

// text written in a file is wrapped by hand: paragraphs are what matter. lines that start
// like a list item, or are indented further, keep their own line.
function prose(text) {
  return String(text).trim().split(/\n\s*\n/).map((para) => {
    const lines = para.split('\n');
    let out = '';
    lines.forEach((ln, i) => {
      const keep = i > 0 && /^\s*([-*•]|\d+[.)])\s/.test(ln);
      out += (i === 0 ? '' : keep ? '<br>' : ' ') + esc(ln.trim());
    });
    return `<p>${out}</p>`;
  }).join('');
}

function openAbout() {
  closePanels();
  const c = app.c, m = c.meta;
  const insp = inspiration();
  let h = `<button class="close" aria-label="${tr('close')}">×</button><h2>${esc(pieceTitle())}</h2>`;
  if (m.subtitle) h += `<div class="sub">${esc(m.subtitle)}</div>`;
  if (m.by || m.date) h += `<div class="by">${esc([m.by, m.date].filter(Boolean).join(' · '))}</div>`;
  if (insp) h += `<h4>${tr('the inspiration')}</h4><div class="notes">${prose(insp)}</div>`;
  if (m.notes) h += `<h4>${tr('the composer’s notes')}</h4><div class="notes">${prose(m.notes)}</div>`;
  if (m.story) h += `<h4>${tr('the story it came from')}</h4><div class="story">${prose(m.story)}</div>`;
  if (m.wish) h += `<h4>${tr('what the composer wished the instrument could say')}</h4><div class="notes">${prose(m.wish)}</div>`;
  h += `<h4>${tr('the instrument')}</h4><p>${c.voices.map((v) => `<span style="color:${esc(v.color)}">●</span> ${esc(v.name)} <span style="color:var(--faint)">(${esc(v.inst)})</span>`).join(' &nbsp; ')}</p>`;
  const scenes = c.scenes.length === 1 ? tr('one scene') : tr('{0} scenes', c.scenes.length);
  h += `<p style="color:var(--faint)">${isFinite(c.duration) ? clock(c.duration) : tr('open-ended')} · ${esc(m.key.name)} · ${scenes} · ${tr('{0} sounds', c.sounds.length)} · ${tr('language {0}', m.version)}</p>`;
  $('o-about').querySelector('.sheet').innerHTML = h;
  $('o-about').classList.add('show');
  $('o-about').querySelector('.close').onclick = closeOverlays;
}

function openHelp() {
  closePanels();
  const k = (key, what) => `<kbd>${key}</kbd><span>${what}</span>`;
  const h = `<button class="close" aria-label="${tr('close')}">×</button><h2>${tr('How to use')}</h2>
  <p>${tr('Choose a piece and press <b>Listen</b>. Press <b>W</b> to mark a moment you like and <b>A</b> to hear it again.')}</p>
  <h4>${tr('Make a melody')}</h4>
  <p>${tr('Choose <b>✦ Make a melody</b>, write your story and send the copied prompt to your AI. Paste the text starting with <b>melody: 1</b> back here, or drop a .mld file onto the page.')}</p>
  <h4>${tr('Keys')}</h4>
  <div class="keys">
  ${k(tr('space'), tr('listen / pause'))}
  ${k('← →', tr('five seconds back or forward; with Shift, a whole phrase'))}
  ${k('P', tr('pieces'))}
  ${k('I', tr('about this piece'))}
  ${k('W', tr('<b>wait — that part.</b> Keeps the phrase you heard a few seconds ago. A star appears on the line.'))}
  ${k('A', tr('<b>again.</b> Goes back far enough to hear how you got there.'))}
  ${k('S', tr('<b>stay here.</b> Repeats this passage until you press it again.'))}
  ${k('V', tr('<b>change one small thing.</b> Whatever was left to chance is decided again from here on.'))}
  ${k('L', tr('follow the main melody; with Shift, the side melody'))}
  ${k('H', tr('<b>home.</b> The piece as it was written.'))}
  ${k('1–9', tr('silence or bring back a voice'))}
  ${k('E', tr('the score: change anything, and Ctrl+Enter plays your edit'))}
  ${k('R', tr('what came back: returns, and a duet made from them'))}
  ${k('G', tr('a frequency photo of the sound'))}
  ${k('M', tr('margins: the composer’s small notes, where they wrote them'))}
  ${k('B', tr('background: the one the composer chose, the starry sky, quiet dark, paper, water, or lights'))}
  ${k('F', tr('full screen'))}
  </div>
  <p>${tr('To keep a piece for good: <b>⋯ → more tools → this piece inside its own page</b>. One .html file that plays offline.')}</p>
  <p>${tr('Only tested on Omarchy so far. Reports and pull requests from other systems are welcome. Please leave personal stories out of examples.')}</p>
  <p style="color:var(--faint)">Melody of Life ${esc(DATA.version)} · ${tr('language {0}', L.LANGUAGE_VERSION)} · ${tr('for developers: <code>mol.help()</code> in the browser console')}</p>`;
  $('o-help').querySelector('.sheet').innerHTML = h;
  $('o-help').classList.add('show');
  $('o-help').querySelector('.close').onclick = closeOverlays;
}
$('o-help').onclick = (e) => { if (e.target.id === 'o-help') closeOverlays(); };
$('o-about').onclick = (e) => { if (e.target.id === 'o-about') closeOverlays(); };

function setMargins(on) {
  app.margins = on;
  store.set('margins', on);
  if (!on) $('margin').classList.remove('show');
  toast(on ? tr('margins shown: the composer’s notes appear where they were written') : tr('margins hidden'));
}

// The bar keeps what people use: pieces, making their own, and ⋯. "Stay" only shows while it is on.
// Labels follow the language; screen readers get the same words.
function renderBar() {
  $('b-play').setAttribute('aria-label', player.playing ? tr('pause') : tr('play'));
  $('b-stay').dataset.tip = tr('move on') + ' · S';
  $('b-stay').setAttribute('aria-label', tr('move on'));
  $('b-pieces').innerHTML = ICON.pieces + `<span>${tr('Pieces')}</span>`;
  $('b-make').innerHTML = ICON.star + `<span>${tr('Make a melody')}</span>`;
  $('b-more').dataset.tip = tr('more');
  $('b-more').setAttribute('aria-label', tr('more'));
  document.body.dataset.drop = tr('let go to open this piece');
}
// whatever is closed is out of reach for screen readers
{
  const sheets = ['veil', 'p-score', 'p-voices', 'p-pieces', 'p-more', 'o-help', 'o-about'].map($).filter(Boolean);
  const sync = (el) => { const open = el.classList.contains('show'); el.inert = !open; if (open) el.removeAttribute('aria-hidden'); else el.setAttribute('aria-hidden', 'true'); };
  const mo = new MutationObserver((list) => { for (const m of list) sync(m.target); });
  for (const el of sheets) { sync(el); mo.observe(el, { attributes: true, attributeFilter: ['class'] }); }
}

let toastTimer = null;
function toast(html, ms = 4200) {
  const el = $('toast');
  el.innerHTML = html;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
  wake();
}

/* ------------------------------------------------------------ idle */

function wake(stay) {
  $('hud').classList.remove('hidden');
  document.body.classList.remove('idle');
  clearTimeout(app.idleTimer);
  if (stay) return;
  app.idleTimer = setTimeout(() => {
    const busy = document.querySelector('.panel.show, .drawer.show, .overlay.show, dialog[open]');
    if (player.playing && !busy && !$('hud').matches(':hover')) {
      $('hud').classList.add('hidden');
      document.body.classList.add('idle');
    }
  }, 2800);
}
window.addEventListener('mousemove', () => wake());
window.addEventListener('touchstart', () => wake());

/* ------------------------------------------------------------ timeline */

const tl = $('tl');
function tlTime(e) {
  const r = $('tl-track').getBoundingClientRect();
  const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  const d = isFinite(app.c.duration) ? app.c.duration : Math.max(600, player.now() * 1.2);
  return f * d;
}
let dragging = false;
tl.addEventListener('mousedown', (e) => { if (e.target.closest('#tl-moments button')) return; dragging = true; player.seek(tlTime(e)); });
window.addEventListener('mousemove', (e) => {
  if (dragging) player.seek(tlTime(e));
  if (e.target.closest && e.target.closest('#tl')) {
    const tip = $('tl-tip');
    tip.style.display = 'block';
    const r = tl.getBoundingClientRect();
    tip.style.left = (e.clientX - r.left) + 'px';
    const t = tlTime(e);
    const sc = app.c.scenes.filter((s) => s.t <= t).pop();
    tip.textContent = clock(t) + (app.margins && sc && sc.name ? ' · ' + sc.name : '');
  } else $('tl-tip').style.display = 'none';
});
window.addEventListener('mouseup', () => { dragging = false; });

/* ------------------------------------------------------------ keys */

window.addEventListener('keydown', (e) => {
  if ($('year').open || (e.key === ' ' && e.target.tagName === 'BUTTON')) return;
  if (earDialog.open) {
    if (e.key.toLowerCase() === 'r') earDialog.close();
    return;
  }
  if (photo.dialog.open) {
    const k = e.key;
    if (k === 'Escape' || k.toLowerCase() === 'g') { e.preventDefault(); photo.dialog.close(); }
    else if (k === ' ') { e.preventDefault(); togglePlay(); wake(); }
    else if (k === 'ArrowLeft') { e.preventDefault(); seekBy(-5); }
    else if (k === 'ArrowRight') { e.preventDefault(); seekBy(5); }
    return;
  }
  const typing = e.target && (e.target.tagName === 'TEXTAREA' || e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT');
  if (typing) {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target.id === 's-text') { e.preventDefault(); playScore(); }
    else if (e.key === 'Escape') { e.target.blur(); if (e.target.id === 's-text') closeScore(); }
    return;
  }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  wake();
  const k = e.key;
  const handled = () => e.preventDefault();
  switch (k) {
    case ' ': handled(); togglePlay(); break;
    case 'r': case 'R': handled(); if (!e.repeat) openEar(); break;
    case 'w': case 'W': case 'Enter': handled(); markMoment(); break;
    case 'a': case 'A': handled(); again(); break;
    case 's': case 'S': handled(); toggleStay(); break;
    case 'v': case 'V': handled(); vary(); break;
    case 'l': case 'L': {
      handled();
      const mode = e.shiftKey ? 'backing' : 'lead';
      if (!e.repeat) listenFor(player.mix === mode ? 'full' : mode);
      break;
    }
    case 'h': case 'H': handled(); home(); break;
    case 'ArrowLeft': handled(); seekBy(e.shiftKey ? 'phrase-' : -5); break;
    case 'ArrowRight': handled(); seekBy(e.shiftKey ? 'phrase+' : 5); break;
    case 'm': case 'M': handled(); setMargins(!app.margins); break;
    case 'b': case 'B': handled(); nextWallpaper(); break;
    case 'g': case 'G': handled(); if (!e.repeat) openPhoto(); break;
    case 'e': case 'E': handled(); openScore(); break;
    case 'p': case 'P': handled(); togglePanel('p-pieces', renderPieces); break;
    case 'i': case 'I': handled(); openAbout(); break;
    case 'f': case 'F': handled(); if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); break;
    case '?': case '/': handled(); openHelp(); break;
    case 'Escape': closePanels(); closeOverlays(); closeScore(); break;
    default:
      if (/^[1-9]$/.test(k) && app.c.voices[+k - 1]) { handled(); muteVoice(+k - 1); }
  }
});
function seekBy(d) {
  const now = player.now();
  let t;
  if (d === 'phrase-') { t = markBefore(now - 1.2); if (t == null) t = 0; }
  else if (d === 'phrase+') { t = markAfter(now + 0.3); if (t == null) return; }
  else t = now + d;
  player.seek(Math.max(0, t));
  if ($('veil').classList.contains('show') && player.position > 0) hideVeil();
}

/* ------------------------------------------------------------ buttons */

$('b-play').innerHTML = ICON.play;
$('b-stay').innerHTML = ICON.stay;
$('b-more').innerHTML = ICON.more;
renderBar();
$('b-make').onclick = () => openYear('story');
$('b-play').onclick = togglePlay;
$('b-stay').onclick = toggleStay;
$('b-pieces').onclick = () => togglePanel('p-pieces', renderPieces);
$('b-more').onclick = () => togglePanel('p-more', renderMore);
$('s-close').onclick = closeScore;
$('s-play').onclick = playScore;
$('s-keep').onclick = () => { keepInLibrary($('s-text').value); closeScore(); };
$('s-open').onclick = () => $('file').click();
$('s-save').onclick = () => { const t = $('s-text').value; download(fileName(titleOf(t)) + '.mld', new Blob([t], { type: 'text/plain' })); };
// a clicked button should not keep the keyboard: space and enter belong to the music
document.addEventListener('click', (e) => { const b = e.target.closest && e.target.closest('button'); if (b && e.detail > 0) b.blur(); });
document.addEventListener('mousedown', (e) => {
  if (e.target.closest('.panel') || e.target.closest('#mix') || e.target.closest('#bar') || e.target.closest('.drawer') || e.target.closest('.overlay')) return;
  closePanels();
});

window.addEventListener('dragover', (e) => { e.preventDefault(); document.body.classList.add('dragging'); });
window.addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dragging'); });
window.addEventListener('drop', (e) => {
  e.preventDefault();
  document.body.classList.remove('dragging');
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) openFile(f);
});

/* ------------------------------------------------------------ frames */

let lastMargin = null;
function frame() {
  const t = player.now();
  if (app.c) {
    view.draw(t, { labels: app.margins });
    followSky(t);
    let title = pieceTitle();
    if (player.mix === 'lead') {
      const scene = app.c.scenes.find(s => s.t <= t && t < s.end);
      if (scene && !scene.lead.length) {
        const next = app.c.sounds.find(s => s.lead && !s.muted && s.t > t);
        title = player.loop ? 'main melody resting · S to move on' :
          next ? 'main melody returns in ' + clock(Math.ceil(next.t - t)) : 'main melody resting';
      }
    }
    if ($('h-title').textContent !== title) $('h-title').textContent = title;
    const d = app.c.duration;
    $('clock').textContent = isFinite(d) ? `${clock(Math.min(t, d))} / ${clock(d)}` : clock(t);
    const p = pct(Math.min(t, isFinite(d) ? d : t));
    $('tl-fill').style.width = p + '%';
    $('tl-head').style.left = p + '%';
    if (photo.dialog.open && photo.base) {
      const pt = Math.min(t, photo.duration);
      if (photo.lastT == null || Math.abs(pt - photo.lastT) > 0.005) drawPhotoAt(pt);
    }
    if (app.margins) {
      let note = null;
      for (const m of app.c.margins) { if (m.t <= t + 0.05) note = m; else break; }
      const sc = app.c.scenes.filter((s) => s.t <= t + 0.05).pop();
      const recentScene = sc && sc.name && t - sc.t < 6 ? sc : null;
      const show = (note && t - note.t < 7) ? note : null;
      const key = (show ? show.t + show.text : '') + '|' + (recentScene ? recentScene.name : '');
      if (key !== lastMargin) {
        lastMargin = key;
        const el = $('margin');
        if (show || recentScene) {
          el.innerHTML = (recentScene ? `<span class="scene">${esc(recentScene.name)}</span>` : '') + (show ? esc(show.text) : '');
          el.classList.add('show');
        } else el.classList.remove('show');
      }
    }
  }
  requestAnimationFrame(frame);
}

/* ------------------------------------------------------------ begin */

function openLinkedPiece() {
  const mode = composeLink();
  if (mode) { openYear(mode); return true; }
  const pc = DATA.pieces.find(p => p.id === location.hash.slice(1));
  if (!pc) return false;
  closePanels();
  openPiece(pc.text, { kind: 'builtin', id: pc.id, title: pc.title });
  return true;
}
app.margins = store.get('margins', false);
I18N.apply();
for (const b of document.querySelectorAll('.lang-switch')) b.onclick = (e) => { e.stopPropagation(); I18N.set(I18N.lang === 'zh' ? 'en' : 'zh'); };
I18N.onchange = () => {
  renderBar();
  renderPieceChrome();
  if ($('veil').classList.contains('show')) showVeil($('veil').dataset.mode || 'start');
  if ($('year').open) refreshPrompts();
  if ($('o-help').classList.contains('show')) openHelp();
  if ($('o-about').classList.contains('show')) openAbout();
  if (photo.dialog.open) photoPlayLabel(player.playing);
};
(function begin() {
  const promptMode = composeLink();
  const promptLink = promptMode ? location.hash : '';
  const emb = embedded();
  if (emb) { openPiece(emb, { kind: 'embedded', id: 'embedded', title: titleOf(emb) }); requestAnimationFrame(frame); return; }
  window.addEventListener('hashchange', openLinkedPiece);
  if (!promptLink && openLinkedPiece()) { requestAnimationFrame(frame); return; }
  const last = promptLink ? null : store.get('last', null);
  if (last?.kind === 'archive') {
    const pc = DATA.archive?.find(p => p.id === last.id);
    if (pc) { openPiece(pc.text, last); requestAnimationFrame(frame); return; }
  }
  // Never open saved private music automatically on a shared screen.
  let pc = DATA.pieces[0];
  if (last && last.kind === 'builtin') pc = DATA.pieces.find((p) => p.id === (last.id === 'the-other-sunday-chamber' ? 'the-other-sunday' : last.id)) || pc;
  if (pc) openPiece(pc.text, { kind: 'builtin', id: pc.id, title: pc.title }, { welcome: true });
  else openPiece(BLANK, { kind: 'scratch', id: 'blank', title: 'A new piece' });
  if (promptLink) {
    try { history.replaceState(null, '', promptLink); } catch {}
    openYear(promptMode);
  }
  requestAnimationFrame(frame);
})();

// for tests, and for the curious
// An AI may need longer than three seconds to answer. Arming is explicit
// and only affects the current playback. Ordinary listening never stops.
function holdNext(on = true) {
  if (on && (!player.playing || !player.ear.tap)) return false;
  player.ear.hold = !!on;
  return true;
}
window.mol = { heard: () => player.ear.read(), holdNext, app, player, view, listen, L, A, P, render: P.render, openPiece, compileVersion, standalone, kitText, markMoment, again, vary, toggleStay, switchVersion, swapVoice, muteVoice, openPhoto, solo: compileSolo, save: saveFile, help: molHelp };
})();
