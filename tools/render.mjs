// Renders a .mld score to FLAC, MP3, or WAV using the
// built melody-of-life.html instrument and its window.mol API.
//
// usage:
//   node tools/render.mjs piece.mld out.flac
//   node tools/render.mjs piece.mld excerpt.flac --from 0:42 --to 1:07
//   node tools/render.mjs piece.mld bow.flac --voice bow
//   node tools/render.mjs piece.mld lead.flac --mix lead --tail 0
//   node tools/render.mjs piece.mld out.mp3
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const USAGE = `usage: node tools/render.mjs <piece.mld> <out.flac|out.mp3|out.wav> [options]
  --from <time>    start time in seconds or m:ss (default 0)
  --to <time>      end time in seconds or m:ss (default end of piece, capped at 10:00)
  --tail <sec>     reverb tail seconds after --to (default 4, or 0 for excerpts)
  --mix <mode>     full | lead | backing (default full)
  --voice <name>   render only that voice (overrides --mix)
  --rate <hz>      sample rate (default 44100)
  --normalize      gently scale peak to -0.7 dBFS if quieter/louder`;

function parseTime(v) {
  if (!/^(?:\d+:)?\d+(?:\.\d+)?$/.test(v)) throw Error(`Invalid time "${v}".\n${USAGE}`);
  return v.split(':').reduce((t, n) => t * 60 + Number(n), 0);
}

function parseArgs(argv) {
  const pos = [], opts = { from: 0, to: null, tail: null, mix: 'full', voice: null, rate: 44100, normalize: false };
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
    else if (a.startsWith('--')) throw Error(`Unknown option ${a}.\n${USAGE}`);
    else pos.push(a);
  }
  if (pos.length !== 2) throw Error(USAGE);
  if (!['full', 'lead', 'backing'].includes(opts.mix)) throw Error(`Invalid --mix "${opts.mix}".`);
  return { melodyPath: pos[0], outPath: pos[1], opts };
}

function findChrome() {
  if (process.env.CHROME_PATH) {
    fs.accessSync(process.env.CHROME_PATH, fs.constants.X_OK);
    return process.env.CHROME_PATH;
  }
  const win = process.platform === 'win32';
  const names = win ? ['chrome.exe', 'msedge.exe', 'chromium.exe'] :
    ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable'];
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
  throw Error('Set CHROME_PATH to your Chrome, Chromium or Edge executable, or export WAV in the player.');
}

async function waitForPage(userData) {
  for (let i = 0; i < 80; i++) {
    try {
      const port = parseInt(fs.readFileSync(path.join(userData, 'DevToolsActivePort'), 'utf8'), 10);
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      const list = await r.json();
      const page = list.find((t) => t.type === 'page' && t.url.includes('melody-of-life.html'));
      if (page?.webSocketDebuggerUrl) return page.webSocketDebuggerUrl;
    } catch {}
    await new Promise((r) => setTimeout(r, 150));
  }
  throw Error('Timed out waiting for headless Chromium.');
}

function makeCdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    }
  });
  return {
    ready: new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true });
      ws.addEventListener('error', rej, { once: true });
    }),
    send(method, params = {}) {
      const mid = ++id;
      return new Promise((resolve, reject) => {
        pending.set(mid, { resolve, reject });
        ws.send(JSON.stringify({ id: mid, method, params }));
      });
    },
    close() { ws.close(); },
  };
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
  if (!fs.existsSync(htmlPath)) throw Error('melody-of-life.html not found. Run node tools/build.mjs first.');

  const text = fs.readFileSync(path.resolve(melodyPath), 'utf8');
  const resolvedOut = path.resolve(outPath);
  fs.mkdirSync(path.dirname(resolvedOut), { recursive: true });
  const ext = path.extname(resolvedOut).toLowerCase();
  const wantMp3 = ext === '.mp3';
  const wantFlac = ext === '.flac';
  const wavPath = wantMp3 || wantFlac ? path.join(os.tmpdir(), `mol-render-${Date.now()}.wav`) : resolvedOut;
  const chromeBin = findChrome();

  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'mol-chrome-'));

  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--disable-gpu', '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required',
    '--remote-debugging-port=0',
    `--user-data-dir=${userData}`,
    pathToFileURL(htmlPath).href,
  ], { stdio: 'ignore' });

  try {
    const wsUrl = await waitForPage(userData);
    const cdp = makeCdp(wsUrl);
    await cdp.ready;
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
    const out = fs.createWriteStream(wavPath);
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
      out.write(Buffer.from(b64.result.value, 'base64'));
    }
    await new Promise((r) => out.end(r));
    cdp.close();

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
  } finally {
    if (chrome.exitCode === null && chrome.signalCode === null) {
      const done = new Promise(resolve => chrome.once('exit', resolve));
      chrome.kill('SIGKILL');
      await done;
    }
    if (wantFlac || wantMp3) fs.rmSync(wavPath, { force: true });
    fs.rmSync(userData, { recursive: true, force: true, maxRetries: 6 });
  }
}

main().catch((e) => { console.error(e.message || e); process.exitCode = 1; });
