// Renders a .mld score to FLAC, MP3, or WAV with the player's own engine.
// With Chrome it plays the built melody-of-life.html headless. Without Chrome
// (a cloud computer, for example) it runs the same engine in Node on
// node-web-audio-api: npm install --no-save node-web-audio-api
//
// usage:
//   node tools/render.mjs piece.mld out.flac
//   node tools/render.mjs piece.mld excerpt.flac --from 0:42 --to 1:07
//   node tools/render.mjs piece.mld bow.flac --voice bow
//   node tools/render.mjs piece.mld lead.flac --mix lead --tail 0
//   node tools/render.mjs piece.mld out.mp3
//   node tools/render.mjs piece.mld --balance      how loud each voice is, scene by scene
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const USAGE = `usage: node tools/render.mjs <piece.mld> <out.flac|out.mp3|out.wav> [options]
       node tools/render.mjs <piece.mld> --balance
  --balance        no audio: how loud each voice is in each scene, and which
                   backing voice is louder than the lead
  --from <time>    start time in seconds or m:ss (default 0)
  --to <time>      end time in seconds or m:ss (default end of piece, capped at 10:00)
  --tail <sec>     reverb tail seconds after --to (default 4, or 0 for excerpts)
  --mix <mode>     full | lead | backing (default full)
  --voice <name>   render only that voice (overrides --mix)
  --rate <hz>      sample rate (default 44100)
  --normalize      gently scale peak to -0.7 dBFS if quieter/louder
  --engine <name>  chrome | node (default: Chrome if found, else node)

Without Chrome, install the engine once: npm install --no-save node-web-audio-api (Node 22 or newer)
Plain .wav needs nothing else; .flac needs flac and .mp3 needs ffmpeg.`;

function parseTime(v) {
  if (!/^(?:\d+:)?\d+(?:\.\d+)?$/.test(v)) throw Error(`Invalid time "${v}".\n${USAGE}`);
  return v.split(':').reduce((t, n) => t * 60 + Number(n), 0);
}

function parseArgs(argv) {
  const pos = [], opts = { from: 0, to: null, tail: null, mix: 'full', voice: null, rate: 44100, normalize: false, engine: null, balance: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { console.log(USAGE); process.exit(0); }
    else if (a === '--from') opts.from = parseTime(argv[++i]);
    else if (a === '--to') opts.to = parseTime(argv[++i]);
    else if (a === '--tail') opts.tail = Number(argv[++i]);
    else if (a === '--mix') opts.mix = argv[++i];
    else if (a === '--voice') opts.voice = argv[++i];
    else if (a === '--rate') opts.rate = Number(argv[++i]);
    else if (a === '--normalize') opts.normalize = true;
    else if (a === '--engine') opts.engine = argv[++i];
    else if (a === '--balance') opts.balance = true;
    else if (a.startsWith('--')) throw Error(`Unknown option ${a}.\n${USAGE}`);
    else pos.push(a);
  }
  if (pos.length !== (opts.balance ? 1 : 2)) throw Error(USAGE);
  if (!['full', 'lead', 'backing'].includes(opts.mix)) throw Error(`Invalid --mix "${opts.mix}".`);
  if (opts.engine && !['chrome', 'node'].includes(opts.engine)) throw Error(`Invalid --engine "${opts.engine}".`);
  return { melodyPath: pos[0], outPath: pos[1], opts };
}

function findChrome() {
  if (process.env.CHROME_PATH) {
    try {
      fs.accessSync(process.env.CHROME_PATH, fs.constants.X_OK);
      if (fs.statSync(process.env.CHROME_PATH).isFile()) return process.env.CHROME_PATH;
    } catch { /* Fall through to standard locations. */ }
    console.error('Invalid CHROME_PATH. Checking standard browser locations.');
  }
  const win = process.platform === 'win32';
  const names = win ? ['chrome.exe', 'msedge.exe', 'chromium.exe'] :
    ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'chrome', 'microsoft-edge', 'microsoft-edge-stable', 'chrome-headless-shell', 'chromium-headless-shell'];
  const candidates = (process.env.PATH || '').split(path.delimiter).filter(Boolean)
    .flatMap(dir => names.map(name => path.join(dir, name)));
  if (process.platform === 'darwin') {
    for (const dir of ['/Applications', path.join(os.homedir(), 'Applications')]) {
      for (const app of ['Google Chrome', 'Chromium', 'Microsoft Edge']) {
        candidates.push(path.join(dir, app + '.app', 'Contents', 'MacOS', app));
      }
    }
  }
  if (win) {
    for (const dir of [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)) {
      candidates.push(path.join(dir, 'Google/Chrome/Application/chrome.exe'), path.join(dir, 'Microsoft/Edge/Application/msedge.exe'));
    }
  }
  for (const file of candidates) {
    try { fs.accessSync(file, fs.constants.X_OK); return file; } catch {}
  }
  return null;
}

const INSTALL = 'npm install --no-save node-web-audio-api';

// The Node engine: { W } when it loads, { missing: true } when it isn't installed, { why } when it is but can't load.
async function nodeAudio(repoRoot) {
  let file = null;
  for (const from of [path.join(repoRoot, 'package.json'), path.join(process.cwd(), 'package.json')]) {
    try { file = createRequire(from).resolve('node-web-audio-api'); break; } catch {}
  }
  if (!file) return { missing: true };
  const major = parseInt(process.versions.node, 10);
  try {
    return { W: await import(pathToFileURL(file).href) };
  } catch (e) {
    const text = String(e && e.message || e);
    const lib = /([\w.+-]+\.so(?:\.[\d.]+)?): cannot open shared object/.exec(text);
    const needs = [];
    if (major < 22) needs.push(`Node 22 or newer (this is Node ${process.versions.node})`);
    if (lib) needs.push(`system libraries this computer doesn't have, starting with ${lib[1]}\n` +
      '  On Debian or Ubuntu: apt-get install -y libpipewire-0.3-0 libasound2 libdbus-1-3');
    if (!needs.length) return { why: text.split('\n').slice(0, 4).join('\n') + '\nOr install Chrome or Chromium, which renders without it.' };
    return { why: `It needs ${needs.join('\nand ')}\nOr install Chrome or Chromium: it renders without these, on Node 18 or newer.` };
  }
}

// The same steps the page takes, run on the player's own source in Node.
async function renderInNode(W, repoRoot, text, opts) {
  const g = globalThis;
  g.OfflineAudioContext = W.OfflineAudioContext;
  g.AudioContext = W.AudioContext;
  if (!g.MelodyPlayer) {
    const read = (f) => fs.readFileSync(path.join(repoRoot, f), 'utf8');
    g.MOL_BANK = { ...JSON.parse(read('assets/chamber.json')), ...JSON.parse(read('assets/solo.json')), ...JSON.parse(read('assets/orchestra.json')), ...JSON.parse(read('assets/bows.json')) };
    for (const f of ['src/language.js', 'src/audio.js', 'src/player.js']) vm.runInThisContext(read(f), { filename: f });
  }
  const L = g.MelodyLanguage, A = g.MelodyAudio, P = g.MelodyPlayer;
  let c = L.compile(text);
  const warnings = c.warnings.map(w => 'line ' + w.line + ': ' + w.msg);
  if (opts.balance) return { balance: await P.measure(c, opts.to != null ? { to: opts.to } : undefined), warnings };
  if (opts.voice) {
    const vi = c.voices.findIndex((v) => v.name === opts.voice);
    if (vi < 0) throw Error('There is no voice named "' + opts.voice + '".');
    c = Object.assign({}, c, {
      voices: c.voices.map((v, i) => Object.assign({}, v, { muted: i !== vi })),
      sounds: c.sounds.map((s) => s.v === vi ? (s.muted ? Object.assign({}, s, { muted: false }) : s) : (s.muted ? s : Object.assign({}, s, { muted: true }))),
      hasLead: false,
    });
  }
  const fullDur = isFinite(c.duration) ? c.duration : 600;
  const from = Math.max(0, Math.min(fullDur, opts.from));
  const to = opts.to === null ? fullDur : Math.max(from + 0.05, Math.min(fullDur, opts.to));
  const tail = opts.tail != null ? opts.tail : (opts.to != null || opts.from > 0 ? 0.5 : 4);
  const buf = await P.render(c, from, to, { sampleRate: opts.rate, tail, mix: opts.voice ? 'full' : opts.mix });
  let peak = 0;
  const chs = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
  for (const ch of chs) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
  const scale = opts.normalize && peak > 1e-5 ? 0.92 / peak : peak > 0.98 ? 0.96 / peak : 1;
  if (scale !== 1) {
    for (const ch of chs) for (let i = 0; i < ch.length; i++) ch[i] *= scale;
    peak *= scale;
  }
  const bytes = Buffer.from(await A.encodeWav(buf).arrayBuffer());
  return {
    bytes,
    info: { title: c.meta.title, warnings, from, to, duration: buf.length / buf.sampleRate, peakDb: +(20 * Math.log10(peak + 1e-9)).toFixed(1) },
  };
}

// Chrome speaks the DevTools protocol over a pipe: messages are JSON, each ended by a zero byte.
function launchChrome(bin, htmlPath, userData, noSandbox) {
  const args = ['--headless=new', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required', '--remote-debugging-pipe', `--user-data-dir=${userData}`];
  if (noSandbox) args.push('--no-sandbox');
  const chrome = spawn(bin, [...args, pathToFileURL(htmlPath).href], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] });
  let said = '';
  chrome.stderr.on('data', (d) => { said = (said + d).slice(-6000); });
  chrome.on('error', (e) => { said += '\n' + e.message; });
  const toChrome = chrome.stdio[3], fromChrome = chrome.stdio[4];
  toChrome.on('error', () => {});
  let id = 0, inbox = Buffer.alloc(0);
  const pending = new Map();
  const gone = new Promise((resolve) => chrome.once('exit', resolve));
  gone.then(() => { for (const p of pending.values()) p.reject(Error('Chrome closed.')); pending.clear(); });
  fromChrome.on('data', (d) => {
    inbox = inbox.length ? Buffer.concat([inbox, d]) : d;
    let i;
    while ((i = inbox.indexOf(0)) >= 0) {
      const msg = JSON.parse(inbox.subarray(0, i).toString('utf8'));
      inbox = inbox.subarray(i + 1);
      const p = msg.id && pending.get(msg.id);
      if (!p) continue;
      pending.delete(msg.id);
      if (msg.error) p.reject(Error(JSON.stringify(msg.error))); else p.resolve(msg.result);
    }
  });
  let session = null;
  const raw = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    if (chrome.exitCode !== null || chrome.signalCode !== null) return reject(Error('Chrome closed.'));
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    toChrome.write(JSON.stringify(sessionId ? { id: mid, method, params, sessionId } : { id: mid, method, params }) + '\0');
  });
  return {
    chrome,
    said: () => said.trim().split('\n').filter((l) => l.trim()).slice(-6).join('\n'),
    alive: () => chrome.exitCode === null && chrome.signalCode === null,
    // Wait for the page and attach to it.
    async open() {
      for (let i = 0; i < 100; i++) {
        if (chrome.exitCode !== null || chrome.signalCode !== null) throw Error('Chrome closed before the page opened.');
        try {
          const { targetInfos } = await raw('Target.getTargets');
          const page = targetInfos.find((t) => t.type === 'page' && t.url.includes('melody-of-life.html'));
          if (page) { session = (await raw('Target.attachToTarget', { targetId: page.targetId, flatten: true })).sessionId; return; }
        } catch (e) { if (!/closed/.test(e.message)) throw e; }
        await new Promise((r) => setTimeout(r, 150));
      }
      throw Error('Timed out waiting for headless Chrome.');
    },
    send: (method, params = {}) => raw(method, params, session),
    async close() {
      if (chrome.exitCode === null && chrome.signalCode === null) { chrome.kill('SIGKILL'); await gone; }
    },
  };
}

// Inside containers Chrome's sandbox often can't start, and as root it refuses to.
async function startChrome(bin, htmlPath, userData) {
  const root = typeof process.getuid === 'function' && process.getuid() === 0;
  let cdp = launchChrome(bin, htmlPath, userData, root);
  try { await cdp.open(); return cdp; } catch (e) {
    const said = cdp.said();
    await cdp.close();
    if (root) throw Error(`Chrome didn't start: ${e.message}${said ? '\n' + said : ''}`);
  }
  cdp = launchChrome(bin, htmlPath, userData, true);
  try { await cdp.open(); return cdp; } catch (e) {
    const said = cdp.said();
    await cdp.close();
    throw Error(`Chrome didn't start: ${e.message}${said ? '\n' + said : ''}`);
  }
}

function clock(sec) {
  const hundredths = Math.max(0, Math.round(sec * 100));
  const m = Math.floor(hundredths / 6000), s = (hundredths % 6000) / 100;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}

async function main() {
  const { melodyPath, outPath, opts } = parseArgs(process.argv.slice(2));
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const htmlPath = path.join(repoRoot, 'melody-of-life.html');
  const text = fs.readFileSync(path.resolve(melodyPath), 'utf8');
  if (opts.balance) return balance(text, repoRoot, htmlPath, opts);
  const resolvedOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  const ext = path.extname(resolvedOut).toLowerCase();
  const wantMp3 = ext === '.mp3';
  const wantFlac = ext === '.flac';
  const wavPath = wantMp3 || wantFlac ? path.join(os.tmpdir(), `mol-render-${Date.now()}.wav`) : resolvedOut;
  const out = { wantMp3, wantFlac, wavPath, resolvedOut, outPath, opts };
  const inNode = async (W) => {
    try {
      const { bytes, info } = await renderInNode(W, repoRoot, text, opts);
      fs.writeFileSync(wavPath, bytes);
      finish(info, out);
    } finally {
      if (wantFlac || wantMp3) fs.rmSync(wavPath, { force: true });
    }
  };
  const chromeBin = opts.engine === 'node' ? null : findChrome();
  if (opts.engine === 'chrome' && !chromeBin) throw Error('Chrome not found. Set CHROME_PATH to Chrome, Chromium or Edge.');
  if (!chromeBin) {
    const engine = await nodeAudio(repoRoot);
    if (engine.W) return inNode(engine.W);
    if (engine.missing) throw Error(`${opts.engine === 'node' ? 'The Node sound engine isn\'t installed.' : 'No Chrome found, and the Node sound engine isn\'t installed.'}\nInstall it once, in this folder:\n  ${INSTALL}\nIt needs Node 22 or newer. Or set CHROME_PATH to Chrome, Chromium or Edge.`);
    throw Error(`The Node sound engine is installed but can't load. ${engine.why}`);
  }
  build(repoRoot, htmlPath);

  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-chrome-'));
  let cdp = null;
  try {
    try {
      cdp = await startChrome(chromeBin, htmlPath, userData);
    } catch (e) {
      // Chrome is there but won't run here: use the Node engine if it can.
      const engine = opts.engine === 'chrome' ? {} : await nodeAudio(repoRoot);
      if (!engine.W) throw Error(`${e.message}${opts.engine === 'chrome' ? '' : `\nOr skip Chrome: ${INSTALL} (Node 22 or newer), then add --engine node.`}`);
      console.error('Chrome wouldn\'t start here, so this used the Node engine.');
      return await inNode(engine.W);
    }
    await cdp.send('Runtime.enable');
    for (let i = 0; i < 60; i++) {
      const res = await cdp.send('Runtime.evaluate', {
        expression: '!!(window.mol && window.mol.render && window.MOL_BANK)',
        returnByValue: true,
      });
      if (res.result?.value) break;
      await new Promise((r) => setTimeout(r, 150));
    }

    const tail = opts.tail != null ? opts.tail : (opts.to != null || opts.from > 0 ? 0.5 : 4);
    const expr = `(async () => {
      const mol = window.mol;
      let c = mol.L.compile(${JSON.stringify(text)});
      const warnings = c.warnings.map(w => 'line ' + w.line + ': ' + w.msg);
      if (${JSON.stringify(opts.voice)}) c = mol.solo(c, ${JSON.stringify(opts.voice)});
      const fullDur = isFinite(c.duration) ? c.duration : 600;
      const from = Math.max(0, Math.min(fullDur, ${opts.from}));
      const to = ${opts.to === null ? 'fullDur' : `Math.max(from + 0.05, Math.min(fullDur, ${opts.to}))`};
      const buf = await mol.render(c, from, to, { sampleRate: ${opts.rate}, tail: ${tail}, mix: ${JSON.stringify(opts.voice ? 'full' : opts.mix)} });
      let peak = 0;
      const chs = Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i));
      for (const ch of chs) for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
      if (${opts.normalize} && peak > 1e-5) {
        const g = 0.92 / peak;
        for (const ch of chs) for (let i = 0; i < ch.length; i++) ch[i] *= g;
        peak = 0.92;
      } else if (peak > 0.98) {
        const g = 0.96 / peak;
        for (const ch of chs) for (let i = 0; i < ch.length; i++) ch[i] *= g;
        peak = 0.96;
      }
      const blob = mol.A.encodeWav(buf);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      window.__molOut = bytes;
      return {
        title: c.meta.title,
        warnings,
        from, to, duration: buf.length / buf.sampleRate,
        size: bytes.length,
        peak: +peak.toFixed(3),
        peakDb: +(20 * Math.log10(peak + 1e-9)).toFixed(1),
        voices: c.voices.map(v => v.name),
      };
    })()`;

    const res = await cdp.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) {
      const msg = res.exceptionDetails.exception?.description || JSON.stringify(res.exceptionDetails);
      throw Error(msg);
    }
    const info = res.result.value;
    const file = fs.createWriteStream(wavPath);
    const chunk = 1024 * 1024;
    for (let off = 0; off < info.size; off += chunk) {
      const end = Math.min(info.size, off + chunk);
      const b64 = await cdp.send('Runtime.evaluate', {
        expression: `(() => {
          const s = window.__molOut.subarray(${off}, ${end});
          let out = '';
          for (let i = 0; i < s.length; i += 0x8000) out += String.fromCharCode.apply(null, s.subarray(i, Math.min(i + 0x8000, s.length)));
          return btoa(out);
        })()`,
        returnByValue: true,
      });
      file.write(Buffer.from(b64.result.value, 'base64'));
    }
    await new Promise((r) => file.end(r));
    await cdp.close();

    finish(info, out);
  } finally {
    if (cdp) await cdp.close();
    // Cleanup never hides what went wrong.
    try { if (wantFlac || wantMp3) fs.rmSync(wavPath, { force: true }); } catch {}
    try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 6 }); } catch {}
  }
}

// Chrome plays the built page. A fresh clone hasn't built it yet, and after a
// change to the instrument it is out of date; building takes a moment.
function build(repoRoot, htmlPath) {
  const newest = (dir) => fs.readdirSync(dir, { withFileTypes: true })
    .reduce((t, e) => Math.max(t, e.isDirectory() ? newest(path.join(dir, e.name)) : fs.statSync(path.join(dir, e.name)).mtimeMs), 0);
  const made = fs.existsSync(htmlPath) ? fs.statSync(htmlPath).mtimeMs : 0;
  if (made && made >= Math.max(newest(path.join(repoRoot, 'src')), newest(path.join(repoRoot, 'assets')))) return;
  try { execFileSync(process.execPath, [path.join(repoRoot, 'tools', 'build.mjs')], { cwd: repoRoot, stdio: 'pipe' }); }
  catch (e) { throw Error(`Couldn't build melody-of-life.html for Chrome:\n${String(e.stderr || e.message).trim()}\nOr render with --engine node.`); }
}

// --balance: one render with each voice on its own channel; prints levels, writes nothing.
async function balance(text, repoRoot, htmlPath, opts) {
  const report = (m, warnings) => { for (const w of warnings) console.error('! ' + w); printBalance(m); };
  const chromeBin = opts.engine === 'node' ? null : findChrome();
  if (opts.engine === 'chrome' && !chromeBin) throw Error('Chrome not found. Set CHROME_PATH to Chrome, Chromium or Edge.');
  const inNode = async () => {
    const engine = await nodeAudio(repoRoot);
    if (engine.missing) throw Error(`No Chrome found, and the Node sound engine isn't installed.\nInstall it once, in this folder:\n  ${INSTALL}\nIt needs Node 22 or newer.`);
    if (!engine.W) throw Error(`The Node sound engine is installed but can't load. ${engine.why}`);
    const r = await renderInNode(engine.W, repoRoot, text, opts);
    report(r.balance, r.warnings);
  };
  if (!chromeBin) return inNode();
  build(repoRoot, htmlPath);
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-chrome-'));
  let cdp = null;
  try {
    try { cdp = await startChrome(chromeBin, htmlPath, userData); }
    catch (e) {
      if (opts.engine === 'chrome' || (await nodeAudio(repoRoot)).W == null) throw e;
      console.error('Chrome wouldn\'t start here, so this used the Node engine.');
      return await inNode();
    }
    await cdp.send('Runtime.enable');
    for (let i = 0; i < 60; i++) {
      const res = await cdp.send('Runtime.evaluate', { expression: '!!(window.mol && window.mol.P && window.mol.P.measure && window.MOL_BANK)', returnByValue: true });
      if (res.result?.value) break;
      await new Promise((r) => setTimeout(r, 150));
    }
    const measureOpts = opts.to != null ? JSON.stringify({ to: opts.to }) : '{}';
    const res = await cdp.send('Runtime.evaluate', {
      expression: `(async () => { const c = window.mol.L.compile(${JSON.stringify(text)}); return { m: await window.mol.P.measure(c, ${measureOpts}), warnings: c.warnings.map(w => 'line ' + w.line + ': ' + w.msg) }; })()`,
      awaitPromise: true, returnByValue: true,
    });
    if (res.exceptionDetails) throw Error(res.exceptionDetails.exception?.description || JSON.stringify(res.exceptionDetails));
    report(res.result.value.m, res.result.value.warnings);
  } finally {
    if (cdp) await cdp.close();
    try { fs.rmSync(userData, { recursive: true, force: true, maxRetries: 6 }); } catch {}
  }
}

function printBalance(m) {
  console.log(`${m.title} · how loud each voice is while it plays (dB, the room's echo left out)`);
  for (const sc of m.scenes) {
    console.log(`scene ${sc.index + 1} "${sc.name}"  ${clock(sc.t)} → ${clock(sc.end)}${sc.lead.length ? '  · lead ' + sc.lead.join(' + ') : ''}`);
    if (!sc.voices.length) console.log('  (silence)');
    const isTailVoice = (v) => v.onset === false || (v.onset == null && v.playing < 0.01);
    const active = sc.voices.filter((v) => !isTailVoice(v));
    const loudest = active.length ? Math.max(...active.map((v) => v.db)) : null;
    for (const v of sc.voices.sort((a, b) => isTailVoice(a) - isTailVoice(b) || b.lead - a.lead || b.db - a.db)) {
      const notes = [];
      const isTail = isTailVoice(v);
      if (v.lead) notes.push('lead');
      if (isTail) {
        const from = sc.index === 0 ? 'boundary bleed' : 'tail from previous scene';
        notes.push(v.playing < 0.01 ? `${from} (<1%)` : `${from} (${Math.round(v.playing * 100)}%)`);
      }
      else {
        if (v.over != null && v.over >= 0.25) notes.push(`louder than the lead ${Math.round(v.over * 100)}% of the time they overlap`);
        if (v.playing < 0.25) notes.push(`plays ${Math.round(v.playing * 100)}% of the scene`);
      }
      const mark = !isTail && loudest != null && v.db === loudest && active.length > 1 ? '*' : ' ';
      console.log(`  ${v.name.padEnd(10)} ${v.db.toFixed(1).padStart(6)} dB${mark}  ${notes.join(' · ')}`.trimEnd());
    }
  }
  if (m.left.length) console.log(`(only the first 32 voices are measured; not ${m.left.join(', ')})`);
  console.log('* loudest in the scene. Change a voice with vol= or a softer dynamic, then measure again.');
}

function finish(info, { wantMp3, wantFlac, wavPath, resolvedOut, outPath, opts }) {
  if (wantMp3) {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', wavPath, '-b:a', '160k', resolvedOut]);
    fs.rmSync(wavPath, { force: true });
  } else if (wantFlac) {
    execFileSync('flac', ['--best', '--silent', '--force', wavPath, '-o', resolvedOut]);
    fs.rmSync(wavPath, { force: true });
  }
  for (const w of info.warnings) console.error('! ' + w);
  const scope = opts.voice ? `voice=${opts.voice}` : `mix=${opts.mix}`;
  console.log(`${info.title} · ${scope} · ${clock(info.from)} → ${clock(info.to)} (${info.duration.toFixed(2)}s) · peak ${info.peakDb} dBFS → ${outPath}`);
}

main().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
