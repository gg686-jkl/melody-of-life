/* Melody of Life · the sky
 *
 * A calm, static universe rendered once at resize (fast, silky, zero stutter),
 * washed softly by each melody's own changing colors. Notes arrive gently as
 * stars and ribbons flowing right to left into memory; rare quiet shooting
 * stars cross the open sky when the music turns or breathes.
 *
 * Every frame is a pure function of piece time, so replays and seeks match.
 *
 * A score can choose another world (world: paper): cream paper where every
 * note flies in as an ink bird, lands as it sounds, and drifts left with the
 * flock. The main melody's note is red while you hear it.
 */
(function (root) {
'use strict';
const L = root.MelodyLanguage;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

const WALLPAPERS = [
  { id: 'auto',     name: 'as written', note: 'the world the composer chose' },
  { id: 'universe', name: 'universe', note: 'classic still sky, colored by the melody' },
  { id: 'minimal',  name: 'minimal',  note: 'quiet dark, colored by the melody' },
  { id: 'paper',    name: 'paper',    note: 'ink birds on paper; the main melody turns red' },
  { id: 'water',    name: 'water',    note: 'drops and rings on still water' },
  { id: 'lights',   name: 'lights',   note: 'warm lights out of focus, like a street at night' },
];
const PAPER = [246, 241, 232], INK = [29, 26, 23], RED = [226, 64, 31];
const WATER = [233, 239, 241], DEEP = [24, 42, 52], BLUE = [8, 112, 160];
const AMBER = [255, 186, 112], GOLD = [255, 204, 128];
const SCORE_WORLDS = { paper: 'paper', water: 'water', lights: 'lights' };

const LOOKS = {
  night:  { bg: '#04060d', glow: '#1f3266', tint: '#dce4ff' },
  screen: { bg: '#03060b', glow: '#22527e', tint: '#bce2ff' },
  dusk:   { bg: '#090511', glow: '#6e2c44', tint: '#ffd6c2' },
  amber:  { bg: '#0b0603', glow: '#9a521c', tint: '#ffe0b0' },
  late:   { bg: '#05030b', glow: '#50295c', tint: '#ffd4e6' },
  dawn:   { bg: '#100a14', glow: '#be765a', tint: '#ffeedc' },
  sea:    { bg: '#01070a', glow: '#165864', tint: '#c4fff4' },
  ember:  { bg: '#0a0302', glow: '#84260e', tint: '#ffc69c' },
  snow:   { bg: '#090c12', glow: '#5e7690', tint: '#ffffff' },
  forest: { bg: '#020704', glow: '#225236', tint: '#d8ffe2' },
  space:  { bg: '#010205', glow: '#1f1848', tint: '#e4e8ff' },
  room:   { bg: '#070509', glow: '#5a3e2e', tint: '#ffe6cc' },
};

const KIND = { bowed: 'line', sung: 'line', blown: 'line', struck: 'star', held: 'haze', ambient: 'room' };
const DECAY = { piano: 1.1, fortepiano: 0.72, glass: 0.55, bell: 1.7, harp: 0.8, keys: 0.95, bass: 0.6, tick: 0.12, kit: 0.15 };

function rgb(h) {
  h = String(h).replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h.slice(0, 6), 16);
  return isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [220, 226, 246];
}
const mix = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f];
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a, 0, 1).toFixed(3)})`;
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); };

function resolveLook(name) {
  const s = String(name || 'night').trim().toLowerCase();
  if (LOOKS[s]) return { bg: rgb(LOOKS[s].bg), glow: rgb(LOOKS[s].glow), tint: rgb(LOOKS[s].tint) };
  if (s[0] === '#') {
    const [a, b] = s.split('/');
    const bg = rgb(a);
    return { bg, glow: b ? rgb(b) : mix(bg, [255, 255, 255], 0.3), tint: [240, 244, 255] };
  }
  return { bg: rgb(LOOKS.night.bg), glow: rgb(LOOKS.night.glow), tint: rgb(LOOKS.night.tint) };
}
function blendLook(a, b, f) {
  return { bg: mix(a.bg, b.bg, f), glow: mix(a.glow, b.glow, f), tint: mix(a.tint, b.tint, f) };
}

function ptAt(points, x) {
  if (!points.length) return 0;
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    if (points[i][0] >= x) {
      const a = points[i - 1], b = points[i];
      return b[0] <= a[0] ? b[1] : a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0]));
    }
  }
  return points[points.length - 1][1];
}
function pitchAt(pts, rel) {
  if (pts.length === 1) return pts[0][1];
  let i = 0;
  while (i + 1 < pts.length && pts[i + 1][0] <= rel) i++;
  const p = pts[i];
  if (i > 0 && p[2] > 0 && rel < p[0] + p[2]) {
    const f = (rel - p[0]) / p[2];
    return pts[i - 1][1] + (p[1] - pts[i - 1][1]) * (f * f * (3 - 2 * f));
  }
  return p[1];
}
// One ink bird: two wings, thick at the shoulder and thin at the tip. s is the wingspan.
function inkBird(g, x, y, s, lift, skew, tilt, col, alpha) {
  if (alpha < 0.01 || s < 0.5) return;
  const w = Math.max(1, s * 0.072);
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  g.strokeStyle = g.fillStyle = css(col, alpha);
  g.lineCap = 'round';
  const k = 0.55, lp = (a, b) => a + (b - a) * k;
  for (const side of [-1, 1]) {
    const ls = lift * (1 + side * skew);
    const p1x = side * 0.09 * s, p1y = -0.19 * s * ls, p2x = side * 0.30 * s, p2y = -0.24 * s * ls;
    const p3x = side * 0.5 * s, p3y = -0.05 * s * ls + 0.035 * s;
    const ax = lp(0, p1x), ay = lp(0, p1y), bx = lp(p1x, p2x), by = lp(p1y, p2y), cx = lp(p2x, p3x), cy = lp(p2y, p3y);
    const dx = lp(ax, bx), dy = lp(ay, by), ex = lp(bx, cx), ey = lp(by, cy), fx = lp(dx, ex), fy = lp(dy, ey);
    g.lineWidth = w;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(ax, ay, dx, dy, fx, fy); g.stroke();
    g.lineWidth = w * 0.62;
    g.beginPath(); g.moveTo(fx, fy); g.bezierCurveTo(ex, ey, cx, cy, p3x, p3y); g.stroke();
  }
  g.beginPath(); g.arc(0, 0.01 * s, w * 0.75, 0, Math.PI * 2); g.fill();
  g.restore();
}

function penPitch(pts, rel) {
  let i = 0;
  while (i + 1 < pts.length && pts[i + 1][0] <= rel) i++;
  const p = pts[i], next = pts[i + 1];
  const w = next ? Math.min(0.55, Math.max(0.12, next[2] || 0, (next[0] - p[0]) * 0.45)) : 0;
  if (next && rel > next[0] - w) {
    const f = (rel - (next[0] - w)) / w;
    return p[1] + (next[1] - p[1]) * f * f * (3 - 2 * f);
  }
  return p[1];
}

// Tiny per-pixel noise, so soft gradients on a cached ground never show bands.
function dither(g, W, H, amount) {
  try {
    const img = g.getImageData(0, 0, W, H), d = img.data;
    let n = 0x9e3779b9;
    const span = amount * 2 + 1;
    for (let i = 0; i < d.length; i += 4) {
      n ^= n << 13; n ^= n >>> 17; n ^= n << 5;
      const k = ((n >>> 0) % span) - amount;
      d[i] += k; d[i + 1] += k; d[i + 2] += k;
    }
    g.putImageData(img, 0, 0);
  } catch (e) { /* no pixels to dither here */ }
}

function lowerBound(list, t) {
  let lo = 0, hi = list.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (list[mid].t < t) lo = mid + 1; else hi = mid; }
  return lo;
}

class View {
  constructor(canvas) {
    this.cv = canvas;
    this.g = canvas.getContext('2d', { alpha: false });
    this.wallpaper = 'auto';
    this.sprites = {};
    this.skyCache = null;
    this.twinklers = [];
    this.comets = [];
    this.xs = new Float32Array(1400);
    this.ys = new Float32Array(1400);
    this.ws = new Float32Array(1400);
    this._d = { anchor: 0, speedMul: 1 };
    this.resize();
    root.addEventListener && root.addEventListener('resize', () => this.resize());
  }

  setWallpaper(id) {
    this.wallpaper = WALLPAPERS.some((w) => w.id === id) ? id : 'auto';
  }

  // The world being drawn: the listener's choice, or else the one the score asks for.
  world() {
    if (this.wallpaper !== 'auto') return this.wallpaper;
    if (this.painter) return 'picture';
    return (this.c && this.c.meta && SCORE_WORLDS[this.c.meta.world]) || 'universe';
  }

  resize() {
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const w = this.cv.clientWidth || root.innerWidth || 1280;
    const h = this.cv.clientHeight || root.innerHeight || 720;
    this.dpr = dpr;
    this.cv.width = Math.max(2, Math.round(w * dpr));
    this.cv.height = Math.max(2, Math.round(h * dpr));
    this.W = this.cv.width; this.H = this.cv.height;
    this.skyCache = null;
    this.paperCache = null;
    this.waterCache = null;
    this.lightsCache = null;
  }

  sprite(col) {
    const key = (col[0] | 0) + ',' + (col[1] | 0) + ',' + (col[2] | 0);
    if (this.sprites[key]) return this.sprites[key];
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, css(mix(col, [255, 255, 255], 0.78), 1));
    gr.addColorStop(0.11, css(mix(col, [255, 255, 255], 0.28), 0.72));
    gr.addColorStop(0.38, css(col, 0.18));
    gr.addColorStop(1, css(col, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    this.sprites[key] = c;
    return c;
  }

  // Static classic universe drawn ONCE on resize (fast, silky, zero stutter).
  buildUniverse() {
    if (this.skyCache) return this.skyCache;
    const W = this.W, H = this.H, dpr = this.dpr;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const r = L.rng(20261219);

    g.fillStyle = '#010206';
    g.fillRect(0, 0, W, H);

    // Rich, calm Milky Way haze arching gently across the entire sky
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 24; i++) {
      const u = i / 23;
      const cx = (u * 1.12 - 0.06) * W;
      const cy = H * (0.78 - u * 0.58 + Math.sin(u * Math.PI) * 0.05) + (r() - 0.5) * H * 0.14;
      const rad = (0.16 + r() * 0.18) * Math.max(W, H);
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
      const nearCore = Math.exp(-Math.pow((u - 0.58) * 2.8, 2));
      if (nearCore > 0.35) {
        gr.addColorStop(0, `rgba(218, 178, 136, ${(0.048 * nearCore).toFixed(3)})`);
        gr.addColorStop(0.38, `rgba(116, 84, 96, ${(0.026 * nearCore).toFixed(3)})`);
      } else {
        gr.addColorStop(0, 'rgba(68, 108, 186, 0.042)');
        gr.addColorStop(0.42, 'rgba(34, 52, 104, 0.020)');
      }
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gr;
      g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }

    // Soft dark dust rift slicing lightly through the core for quiet depth
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 12; i++) {
      const u = 0.22 + (i / 11) * 0.58;
      const cx = u * W;
      const cy = H * (0.78 - u * 0.58 + Math.sin(u * Math.PI) * 0.05) + (r() - 0.5) * H * 0.045;
      const rad = (0.055 + r() * 0.075) * Math.max(W, H);
      const gr = g.createRadialGradient(cx, cy, 0, cx, cy, rad);
      gr.addColorStop(0, 'rgba(2, 3, 8, 0.42)');
      gr.addColorStop(1, 'rgba(2, 3, 8, 0)');
      g.fillStyle = gr;
      g.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
    }

    // Fine pinprick starfield (2,600 dust/field stars + a few quiet gem stars)
    g.globalCompositeOperation = 'lighter';
    this.twinklers = [];
    for (let i = 0; i < 2600; i++) {
      const inBand = i < 1700;
      const u = r();
      const x = u * W;
      const spineY = H * (0.78 - u * 0.58 + Math.sin(u * Math.PI) * 0.05);
      const spread = ((r() + r() + r()) / 3 - 0.5) * H * (inBand ? 0.34 : 1.3);
      const y = inBand ? spineY + spread : r() * H;
      if (y < 0 || y > H) continue;
      const bright = Math.pow(r(), inBand ? 4.2 : 3.8);
      const rad = (0.28 + bright * 1.15) * dpr;
      const temp = r();
      const col = temp < 0.24 ? [255, 224, 188] : temp > 0.74 ? [184, 214, 255] : [238, 242, 255];
      const al = (inBand ? 0.08 : 0.11) + bright * 0.68;
      g.fillStyle = css(col, al);
      if (rad < 0.72 * dpr) g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      else { g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill(); }
      if (bright > 0.68) {
        // Delicate halo only on the rarest hero stars
        const hr = rad * 4.2;
        const hg = g.createRadialGradient(x, y, 0, x, y, hr);
        hg.addColorStop(0, css(col, al * 0.30));
        hg.addColorStop(1, css(col, 0));
        g.fillStyle = hg;
        g.beginPath(); g.arc(x, y, hr, 0, Math.PI * 2); g.fill();
      }
      if (bright > 0.52 && this.twinklers.length < 36) {
        this.twinklers.push({ x, y, rad, col, ph: r() * 6.283, sp: 0.35 + r() * 0.95 });
      }
    }

    this.skyCache = cv;
    return cv;
  }

  // Cream paper with a little light in the middle and a faint grain, drawn once on resize.
  buildPaper() {
    if (this.paperCache) return this.paperCache;
    const W = this.W, H = this.H, dpr = this.dpr;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    g.fillStyle = css(PAPER);
    g.fillRect(0, 0, W, H);
    const v = g.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.45, Math.hypot(W, H) * 0.62);
    v.addColorStop(0, 'rgba(255,253,248,0.55)');
    v.addColorStop(0.6, 'rgba(255,253,248,0)');
    v.addColorStop(1, 'rgba(120,98,70,0.10)');
    g.fillStyle = v;
    g.fillRect(0, 0, W, H);
    const r = L.rng(20261221);
    for (let i = 0; i < 1800; i++) {
      const x = r() * W, y = r() * H, a = 0.018 + r() * 0.035;
      g.fillStyle = r() < 0.5 ? `rgba(90,72,50,${a.toFixed(3)})` : `rgba(255,255,255,${(a * 2).toFixed(3)})`;
      const l = (0.6 + r() * 2.4) * dpr;
      g.save(); g.translate(x, y); g.rotate(r() * Math.PI); g.fillRect(-l / 2, -0.35 * dpr, l, 0.7 * dpr); g.restore();
    }
    dither(g, W, H, 2);
    this.paperCache = cv;
    return cv;
  }

  setPiece(c) {
    this.c = c;
    this.painter = c.picture && root.MelodyPicture ? new root.MelodyPicture.Painter(c) : null;
    this.cols = c.voices.map((v) => rgb(v.color));
    const lo = c.range[0], hi = c.range[1];
    const span = Math.max(14, hi - lo + 6);
    const mid = (lo + hi) / 2;
    this.lo = mid - span / 2; this.hi = mid + span / 2;
    this.short = []; this.long = [];
    for (const s of c.sounds) (s.d > 20 || s.fam === 'ambient' ? this.long : this.short).push(s);
    this.maxD = 0;
    for (const s of this.short) this.maxD = Math.max(this.maxD, s.d + 2);
    this.looks = c.looks.map((lk) => ({ t: lk.t, fade: Math.max(0.001, lk.fade || 0.001), look: resolveLook(lk.look) }));

    // Each voice breathes at its own depth plane (breaks any single vertical birth wall)
    this.voiceDepth = c.voices.map((_, i) => {
      const u = (i * 0.61803398875 + 0.23) % 1;
      return {
        anchorFrac: 0.44 + u * 0.34, // spread softly across 44%–78% of the sky
        speedMul: 0.80 + ((i * 0.381966 + 0.17) % 1) * 0.30, // gentle parallax depth
      };
    });

    // Quiet surprise: a rare shooting star gliding across the open upper sky at each scene turn
    this.comets = c.scenes.slice(1).map((sc, i) => ({
      t: sc.t,
      x0: 0.74 + hash(i * 7.3 + 1) * 0.24,
      y0: 0.04 + hash(i * 11.7 + 2) * 0.16,
      ang: Math.PI - (0.16 + hash(i * 5.9 + 3) * 0.16),
      len: 0.40 + hash(i * 13.1 + 4) * 0.24,
      dur: 2.0 + hash(i * 17.3 + 5) * 0.7,
    }));
  }

  depthOf(s) {
    const d = (this.voiceDepth && this.voiceDepth[s.v]) || { anchorFrac: 0.62, speedMul: 1 };
    const kind = KIND[s.fam];
    const out = this._d;
    if (kind === 'star') {
      // Struck stars scatter gently across the open sky so chords wake up like constellations, never a wall
      const spread = s.lead ? 0.18 : 0.32;
      const jitter = (hash(s.id * 3.71 + s.pts[0][1] * 1.13) - 0.5) * spread;
      out.anchor = clamp(d.anchorFrac + jitter, 0.26, 0.84) * this.W;
      out.speedMul = d.speedMul;
      return out;
    }
    if (kind === 'haze') {
      const jitter = (hash(s.id * 2.13 + 7.7) - 0.5) * 0.18;
      out.anchor = clamp(d.anchorFrac + jitter, 0.34, 0.80) * this.W;
      out.speedMul = 0.70;
      return out;
    }
    // Bowed/sung/blown lines stay continuous within their own voice plane
    out.anchor = d.anchorFrac * this.W;
    out.speedMul = d.speedMul;
    return out;
  }

  lookAt(t) {
    const list = this.looks || [];
    if (!list.length) return resolveLook('night');
    let cur = list[0].look;
    for (let i = 1; i < list.length; i++) {
      const lk = list[i];
      if (lk.t > t) break;
      const f = clamp((t - lk.t) / lk.fade, 0, 1);
      const next = list[i + 1];
      if (next && next.t <= t) cur = blendLook(cur, lk.look, clamp((next.t - lk.t) / lk.fade, 0, 1));
      else cur = blendLook(cur, lk.look, f);
    }
    return cur;
  }

  y(m) {
    return this.H * 0.78 - ((m - this.lo) / (this.hi - this.lo)) * this.H * 0.60;
  }

  level(s, rel) {
    if (rel < 0) return 0;
    const kind = KIND[s.fam];
    if (kind === 'star') {
      const tau = DECAY[s.inst] || 0.85;
      let v = s.vel * Math.exp(-rel / tau);
      if (rel > s.d) v *= Math.exp(-(rel - s.d) / 0.14);
      return v;
    }
    const attack = kind === 'haze' ? 0.6 : 0.09;
    const a = Math.min(1, rel / attack);
    if (rel > s.d) return ptAt(s.amp, s.d) * Math.exp(-(rel - s.d) / (kind === 'haze' ? 0.65 : 0.18));
    return a * ptAt(s.amp, rel);
  }

  hidden(s) {
    return s.muted || (this.mix === 'lead' && !s.lead) || (this.mix === 'backing' && s.lead);
  }

  loudness(t) {
    if (!this.c) return 0;
    let sum = 0;
    const S = this.short;
    for (let i = Math.max(0, lowerBound(S, t - 8)); i < S.length && S[i].t <= t; i++) {
      const s = S[i];
      if (!this.hidden(s)) sum += this.level(s, t - s.t) * (KIND[s.fam] === 'star' ? 0.6 : 1);
    }
    for (const s of this.long) if (!this.hidden(s) && s.t <= t && s.t + s.d >= t) sum += this.level(s, t - s.t) * 0.45;
    return clamp(sum * 0.45, 0, 1.3);
  }

  draw(t, opts = {}) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr;
    const look = this.lookAt(t);
    const loud = opts.loudness != null ? opts.loudness : this.loudness(t);
    const world = this.world();
    if (world === 'picture') return this.painter.draw(this.cv, g, W, H, t, (F) => this.drawFlock(t, opts, F || {}));
    if (world === 'paper') return this.drawPaper(t, look, loud, opts);
    if (world === 'water') return this.drawWater(t, look, loud, opts);
    if (world === 'lights') return this.drawLights(t, look, loud, opts);
    const breath = 0.78 + 0.46 * clamp(loud, 0, 1);

    // 1 · Static classic universe (zero stutter!) + dynamic color wash from the melody
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    if (world === 'universe') {
      g.drawImage(this.buildUniverse(), 0, 0);
      // Soft dynamic mood tint following the melody's own scene look
      g.globalCompositeOperation = 'lighter';
      const wash = g.createRadialGradient(W * 0.64, H * 0.56, 0, W * 0.64, H * 0.56, Math.max(W, H) * 0.85);
      wash.addColorStop(0, css(look.glow, 0.24 * breath));
      wash.addColorStop(0.5, css(look.glow, 0.09 * breath));
      wash.addColorStop(1, css(look.bg, 0));
      g.fillStyle = wash;
      g.fillRect(0, 0, W, H);

      // Gentle twinkle on the brightest static stars only (super cheap, pure stillness)
      for (const st of this.twinklers) {
        const tw = Math.pow(0.5 + 0.5 * Math.sin(t * st.sp + st.ph), 2.4);
        const a = tw * 0.35 * (0.8 + 0.35 * loud);
        if (a < 0.04) continue;
        const fl = st.rad * (2.6 + tw * 2.2);
        g.strokeStyle = css(st.col, a);
        g.lineWidth = 0.7 * dpr;
        g.beginPath();
        g.moveTo(st.x - fl, st.y); g.lineTo(st.x + fl, st.y);
        g.moveTo(st.x, st.y - fl); g.lineTo(st.x, st.y + fl);
        g.stroke();
      }
    } else {
      const bg = g.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, css(mix(look.bg, [0, 0, 0], 0.45)));
      bg.addColorStop(1, css(look.bg));
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      const wash = g.createRadialGradient(W * 0.62, H * 0.55, 0, W * 0.62, H * 0.55, Math.max(W, H) * 0.8);
      wash.addColorStop(0, css(look.glow, 0.26 * breath));
      wash.addColorStop(1, css(look.glow, 0));
      g.fillStyle = wash;
      g.fillRect(0, 0, W, H);
    }

    if (!this.c) return;

    // 2 · Quiet surprise: a rare delicate shooting star crossing on scene turns
    for (const cm of this.comets) {
      const rel = t - cm.t;
      if (rel < 0 || rel > cm.dur) continue;
      const u = rel / cm.dur;
      const ease = 1 - Math.pow(1 - u, 1.8);
      const dist = cm.len * Math.max(W, H) * ease;
      const hx = cm.x0 * W + Math.cos(cm.ang) * dist;
      const hy = cm.y0 * H + Math.sin(cm.ang) * dist;
      const tailLen = Math.min(dist, 165 * dpr);
      const tx = hx - Math.cos(cm.ang) * tailLen;
      const ty = hy - Math.sin(cm.ang) * tailLen;
      const fade = Math.sin(Math.PI * u);
      const gr = g.createLinearGradient(tx, ty, hx, hy);
      gr.addColorStop(0, css(look.tint, 0));
      gr.addColorStop(0.7, css(look.tint, fade * 0.28));
      gr.addColorStop(1, `rgba(255,252,244,${(fade * 0.85).toFixed(3)})`);
      g.strokeStyle = gr;
      g.lineWidth = 1.6 * dpr;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(tx, ty); g.lineTo(hx, hy); g.stroke();
      const spr = this.sprite(look.tint);
      if (spr) {
        const r = (10 + 10 * fade) * dpr;
        g.globalAlpha = fade * 0.8;
        g.drawImage(spr, hx - r, hy - r, r * 2, r * 2);
        g.globalAlpha = 1;
      }
    }

    const pps = W / 25;
    const lookAhead = 6.5;
    const lookBack = W / (pps * 0.70) + 2;
    const edge = (x) => clamp(x / (W * 0.16), 0, 1);
    const S = this.short;
    const heads = [];

    // 3 · Sleeping stars gliding freely across the whole sky before waking up to be heard
    // (No vertical line, no fixed nozzle: each star inhales softly right where its own depth carries it.)
    for (let i = lowerBound(S, t + 0.001); i < S.length && S[i].t <= t + lookAhead; i++) {
      const s = S[i];
      const kind = KIND[s.fam];
      if (this.hidden(s) || kind === 'room' || kind === 'haze') continue;
      const dt = s.t - t;
      const { anchor, speedMul } = this.depthOf(s);
      const x = anchor + dt * pps * speedMul;
      if (x > W + 40 * dpr) continue;
      const y = this.y(s.pts[0][1]);
      const wake = Math.exp(-dt / 1.55);
      const fadeIn = clamp((lookAhead - dt) / 2.2, 0, 1);
      const colr = mix(this.cols[s.v], look.tint, 0.58 * (1 - wake * 0.65));
      const al = fadeIn * (0.04 + 0.42 * wake * wake) * (0.55 + 0.45 * s.vel);
      const spr = this.sprite(colr);
      const r = (2.8 + 14 * wake * wake) * dpr * (0.65 + 0.35 * s.vel);
      g.globalAlpha = clamp(al * 1.35, 0, 0.82);
      if (spr) g.drawImage(spr, x - r, y - r, r * 2, r * 2);
      if (wake > 0.28) {
        g.globalAlpha = clamp(al * 0.9, 0, 0.72);
        g.fillStyle = css(mix(colr, [255, 252, 244], 0.68));
        g.beginPath(); g.arc(x, y, (0.6 + 1.2 * wake) * dpr, 0, Math.PI * 2); g.fill();
      }
      g.globalAlpha = 1;
    }

    // 4 · Living stars (struck notes drift freely and bloom) + silky breathing ribbons (bowed/sung/blown)
    const from = lowerBound(S, t - lookBack - this.maxD);
    const drawNote = (s) => {
      const end = s.t + s.d;
      const kind = KIND[s.fam];
      if (kind === 'room') return;
      const dim = this.hidden(s) ? 0.14 : 1;
      const colr = this.cols[s.v];
      const { anchor, speedMul } = this.depthOf(s);
      const sp = pps * speedMul;

      // Struck notes (piano, harp, bell, glass, bass, etc.): a real drifting star that opens right in space
      if (kind === 'star') {
        const rel = t - s.t;
        if (rel < 0) return;
        const tau = DECAY[s.inst] || 0.85;
        const maxLife = Math.max(s.d + 0.9, tau * 6.5);
        if (rel > maxLife) return;
        const x = anchor - rel * sp;
        if (x < -80 * dpr || x > W + 80 * dpr) return;
        const y = this.y(s.pts[0][1]);
        const lv = this.level(s, rel);
        if (lv < 0.006) return;
        const bloom = 1 - Math.exp(-rel / 0.055);
        // Perceptual brightness lift so tender piano notes shine unmistakably above the still sky
        const glow = clamp(Math.pow(lv, 0.56) * bloom * dim * edge(x), 0, 1);
        if (glow < 0.02) return;

        // Silky fading stardust wake trailing behind the gliding star (to the right)
        const desiredTail = (26 + 96 * Math.pow(glow, 0.72) * (0.7 + 0.3 * s.vel)) * dpr;
        const tailLen = Math.min(desiredTail, Math.max(10 * dpr, rel * sp * 1.35));
        if (tailLen > 2 * dpr) {
          const tg = g.createLinearGradient(x, y, x + tailLen, y);
          tg.addColorStop(0, css(mix(colr, [255, 252, 244], 0.42), clamp(glow * 0.68, 0, 0.78)));
          tg.addColorStop(0.28, css(colr, clamp(glow * 0.34, 0, 0.44)));
          tg.addColorStop(1, css(colr, 0));
          g.strokeStyle = tg;
          g.lineWidth = (1.3 + 2.8 * Math.pow(glow, 0.82)) * dpr;
          g.lineCap = 'round';
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + tailLen, y); g.stroke();
        }

        // Luminous voice-colored star halo + crisp warm pinpoint core
        const spr = this.sprite(colr);
        const r = (16 + 56 * Math.pow(glow, 0.72)) * dpr;
        g.globalAlpha = clamp(glow * 0.96, 0, 1);
        if (spr) g.drawImage(spr, x - r, y - r, r * 2, r * 2);
        g.globalAlpha = 1;
        g.fillStyle = css(mix(colr, [255, 252, 244], 0.78), clamp(glow, 0, 1));
        g.beginPath(); g.arc(x, y, (1.4 + 3.0 * Math.pow(glow, 0.82)) * dpr, 0, Math.PI * 2); g.fill();

        // Delicate softly-tilted cross-glint (never aligned into a ruler across simultaneous stars)
        if (s.vel > 0.22 && rel < 1.05) {
          const f = rel / 1.05;
          const tilt = (hash(s.id * 9.31) - 0.5) * 0.75;
          const fl = (1 - f) * bloom * (12 + 22 * Math.pow(s.vel, 0.65)) * dpr;
          const ca = Math.cos(tilt), sa = Math.sin(tilt);
          g.strokeStyle = css(mix(colr, [255, 252, 244], 0.82), (1 - f) * (1 - f) * 0.62 * dim);
          g.lineWidth = 0.9 * dpr;
          g.lineCap = 'round';
          g.beginPath();
          g.moveTo(x - ca * fl, y - sa * fl); g.lineTo(x + ca * fl, y + sa * fl);
          g.moveTo(x + sa * fl * 0.75, y - ca * fl * 0.75); g.lineTo(x - sa * fl * 0.75, y + ca * fl * 0.75);
          g.stroke();
        }
        if (glow > 0.04) heads.push({ s, x, y, lv: glow, colr, kind });
        return;
      }

      // Bowed / sung / blown / haze notes: continuous silk melody ribbon per voice plane
      const tail = kind === 'haze' ? 3.2 : 1.1;
      if (s.t > t || end + tail < t - lookBack) return;
      const tEnd = Math.min(t, end + tail);
      const t0 = Math.max(s.t, t - lookBack);
      if (tEnd <= t0) return;

      const X = (tt) => anchor - (t - tt) * sp;
      const step = ((kind === 'line' ? 1.5 : 3.2) * dpr) / sp;
      const n = Math.min(1400, Math.ceil((tEnd - t0) / step) + 1);
      const xs = this.xs, ys = this.ys, ws = this.ws;
      let maxW = 0;
      const vibD = kind === 'line' ? (s.words && s.words.still ? 0 : (0.12 + 0.2 * (s.vib || 0.6)) * (s.words && s.words.wide ? 1.7 : 1)) : 0;
      const wScale = (kind === 'haze' ? 22 : 8.5) * dpr;
      for (let i = 0; i < n; i++) {
        const tt = Math.min(tEnd, t0 + i * step);
        const rel = tt - s.t;
        const m = pitchAt(s.pts, rel);
        let wob = 0;
        if (vibD) {
          const ve = clamp((rel - 0.3) / 0.8, 0, 1) * (rel < s.d ? 1 : 0.4);
          wob = Math.sin(rel * 2 * Math.PI * (sp / (28 * dpr)) + s.id) * (0.5 + 3.5 * vibD) * dpr * ve;
        }
        const lv = this.level(s, rel);
        // Smooth organic taper at the very front so the ribbon spins out softly from light, never cut flat
        const noseTaper = tEnd >= t - 0.001 ? clamp((t - tt) / (kind === 'haze' ? 0.55 : 0.24), 0, 1) : 1;
        const sNose = 0.28 + 0.72 * (noseTaper * noseTaper * (3 - 2 * noseTaper));
        xs[i] = X(tt); ys[i] = this.y(m) + wob;
        ws[i] = 0.4 * dpr + wScale * Math.pow(lv, 0.9) * sNose;
        if (ws[i] > maxW) maxW = ws[i];
      }
      if (maxW < 0.35 * dpr) return;

      const xa = xs[0], xb = xs[n - 1];
      const liveHead = tEnd >= t - 0.001;
      const fade = (age) => Math.exp(-age / 9.5);
      for (const pass of [0, 1]) {
        const k = pass === 0 ? (kind === 'haze' ? 4.2 : 3.4) : 1;
        const base = pass === 0 ? (kind === 'haze' ? 0.09 : 0.11) : kind === 'haze' ? 0.14 : 0.78;
        const hwA = (ws[0] * k) / 2;
        const hwB = (ws[n - 1] * k) / 2;
        const capA = Math.min(hwA * 1.2, pass === 0 ? 18 * dpr : 10 * dpr);
        const capB = liveHead ? Math.min(hwB * 1.6, pass === 0 ? 22 * dpr : 12 * dpr) : Math.min(hwB * 1.1, 10 * dpr);
        const grad = g.createLinearGradient(xa - capA, 0, xb + capB, 0);
        grad.addColorStop(0, css(colr, 0));
        grad.addColorStop(Math.min(0.45, Math.max(0.05, (xa + capA * 0.5 - (xa - capA)) / Math.max(1, xb + capB - (xa - capA)))), css(colr, base * fade(t - t0) * edge(xa) * dim));
        grad.addColorStop(Math.min(0.92, Math.max(0.55, (xb - (xa - capA)) / Math.max(1, xb + capB - (xa - capA)))), css(pass === 1 ? mix(colr, [255, 252, 244], 0.24) : colr, base * fade(t - tEnd) * edge(xb) * dim * (liveHead ? 0.85 : 1)));
        grad.addColorStop(1, css(colr, 0));
        g.fillStyle = grad;
        g.beginPath();
        g.moveTo(xs[0], ys[0] - hwA);
        for (let i = 1; i < n; i++) g.lineTo(xs[i], ys[i] - (ws[i] * k) / 2);
        const cB = 0.5523;
        g.bezierCurveTo(xb + capB * cB, ys[n - 1] - hwB, xb + capB, ys[n - 1] - hwB * cB, xb + capB, ys[n - 1]);
        g.bezierCurveTo(xb + capB, ys[n - 1] + hwB * cB, xb + capB * cB, ys[n - 1] + hwB, xb, ys[n - 1] + hwB);
        for (let i = n - 2; i >= 0; i--) g.lineTo(xs[i], ys[i] + (ws[i] * k) / 2);
        g.bezierCurveTo(xa - capA * cB, ys[0] + hwA, xa - capA, ys[0] + hwA * cB, xa - capA, ys[0]);
        g.bezierCurveTo(xa - capA, ys[0] - hwA * cB, xa - capA * cB, ys[0] - hwA, xa, ys[0] - hwA);
        g.closePath();
        g.fill();
      }
      const rel = t - s.t;
      const lvNow = this.level(s, rel);
      if (lvNow > 0.015 && liveHead) {
        const spr = this.sprite(colr);
        const r = (10 + 42 * Math.pow(lvNow * dim, 0.82)) * dpr * (kind === 'haze' ? 1.4 : 1);
        g.globalAlpha = clamp(lvNow * dim * (kind === 'haze' ? 0.42 : 0.88), 0, 1);
        if (spr) g.drawImage(spr, xb - r, ys[n - 1] - r, r * 2, r * 2);
        g.globalAlpha = 1;
        heads.push({ s, x: xb, y: ys[n - 1], lv: lvNow * dim, colr, kind });
      }
    };
    for (let i = from; i < S.length && S[i].t <= t; i++) drawNote(S[i]);
    for (const s of this.long) drawNote(s);

    if (opts.labels) {
      g.globalCompositeOperation = 'source-over';
      g.font = `${11 * dpr}px ui-sans-serif, system-ui, sans-serif`;
      const done = new Set();
      for (const h of heads) {
        if (done.has(h.s.v)) continue;
        done.add(h.s.v);
        g.fillStyle = css(h.colr, 0.78);
        g.fillText(this.c.voices[h.s.v].name, h.x + 14 * dpr, h.y - 10 * dpr);
      }
    }
  }

  // Paper: each note is an ink bird. It flies in from the right a few seconds early,
  // lands as the note sounds, and drifts left with the rest of the flock. Held notes
  // draw a thin thread back to where they still sound. The main melody's note is red
  // while you hear it. Like the night sky, every frame is a pure function of time.
  drawPaper(t, look, loud, opts) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr;
    const breath = 0.78 + 0.46 * clamp(loud, 0, 1);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.drawImage(this.buildPaper(), 0, 0);
    // The look tints the paper, like the light in the room.
    const wash = g.createRadialGradient(W * 0.6, H * 0.5, 0, W * 0.6, H * 0.5, Math.max(W, H) * 0.8);
    wash.addColorStop(0, css(look.glow, 0.075 * breath));
    wash.addColorStop(1, css(look.glow, 0.02));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);
    this.drawFlock(t, opts);
  }

  // F comes from a flock line in the composer's own picture: which voices, which ink, how close.
  drawFlock(t, opts, F = null) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr;
    if (!this.c) return;
    const own = F || {}, ink = own.ink || INK, veil = own.alpha == null ? 1 : own.alpha, grow = own.size == null ? 1 : own.size;
    const hot = own.hot || RED, warms = (s) => s.lead || !!own.hot;

    const u = Math.min(W, H) / 1080;
    const pps = own.speed ? (W * own.speed) / 1600 : W / 25, lookAhead = 6.5, lookBack = W / (pps * 0.70) + 2;
    const skip = (s) => F && (s.inst === 'tick' || s.inst === 'drum' || s.inst === 'cymbal' || (F.member && !F.member(s)));
    // loose=0 keeps a flock in formation: every note exactly at its moment, quick notes as smaller birds.
    const close = own.loose == null ? 0 : 1 - clamp(own.loose, 0, 1);
    const depth = (s) => {
      const d = this.depthOf(s);
      if (close) { d.anchor += (0.62 * W - d.anchor) * close; d.speedMul += (1 - d.speedMul) * close; }
      return d;
    };
    const quick = (d) => (close ? 1 - close * (1 - clamp(Math.sqrt(d / 0.5), 0.4, 1)) : 1);
    const edge = (x) => clamp(x / (W * 0.12), 0, 1);
    const S = this.short;
    const heads = [];

    // At each turn of the scene, a few far birds cross the top of the page.
    if (!own.second) for (const cm of this.comets) {
      const rel = t - cm.t, dur = 7.5;
      if (rel < 0 || rel > dur) continue;
      const p = rel / dur, fade = Math.sin(Math.PI * p);
      const x0 = W * (1.05 - p * 1.25), y0 = H * (cm.y0 + 0.05) - p * H * 0.04;
      for (let k = 0; k < 6; k++) {
        const side = k % 2 ? 1 : -1, row = Math.ceil(k / 2);
        inkBird(g, x0 + row * 26 * u, y0 + side * row * 13 * u, (10 + hash(k * 3.1 + cm.t) * 4) * u,
          1 + 0.5 * Math.sin(t * 9 + k * 1.7), 0, 0, ink, 0.4 * fade * veil);
      }
    }

    const birdOf = (s, d = s.d) => {
      const h1 = hash(s.id * 3.71 + 0.5), h2 = hash(s.id * 1.93 + 2.1), h3 = hash(s.id * 7.17 + 4.3);
      return {
        size: (s.lead ? 46 + 18 * s.vel : 16 + 22 * s.vel) * u * (0.9 + 0.2 * h1) * grow * quick(d),
        tilt: (h2 - 0.5) * (s.lead ? 0.32 : 0.6),
        skew: (h3 - 0.5) * 0.36,
        shape: 0.78 + 0.5 * h1,
        flap: 0.42 + 0.22 * h2,
        off: (h3 - 0.5) * H * 0.16,
        ink: (s.lead ? 0.95 : own.ink ? 0.62 + 0.36 * s.vel : 0.42 + 0.6 * s.vel) * veil,
      };
    };
    const wing = (b, s) => Math.sin((2 * Math.PI * t) / b.flap + s.id);

    // 1 · Birds on their way: small and far, flapping, landing where their note will sound.
    for (let i = lowerBound(S, t + 0.001); i < S.length && S[i].t <= t + lookAhead; i++) {
      const s = S[i];
      if (skip(s)) continue;
      const kind = KIND[s.fam];
      if (this.hidden(s) || kind === 'room' || kind === 'haze') continue;
      const dt = s.t - t;
      const { anchor, speedMul } = depth(s);
      const x = anchor + dt * pps * speedMul;
      if (x > W + 60 * dpr) continue;
      const b = birdOf(s);
      const near = Math.exp(-dt / 1.6);
      const fadeIn = clamp((lookAhead - dt) / 2.2, 0, 1);
      const y = this.y(s.pts[0][1]) + b.off * (1 - near);
      inkBird(g, x, y, b.size * (0.35 + 0.65 * near), b.shape * (1 + 0.6 * wing(b, s)), b.skew,
        b.tilt * near - 0.12 * (1 - near), ink, fadeIn * (0.1 * veil + (b.ink * edge(x) - 0.1 * veil) * near * near));
    }

    // 2 · The flock: everything already heard, the side voices first so the tune sits on top.
    const from = lowerBound(S, t - lookBack - this.maxD);
    const drawNote = (s) => {
      if (skip(s)) return;
      const kind = KIND[s.fam];
      if (kind === 'room') return;
      const rel = t - s.t;
      if (rel < 0) return;
      const dim = this.hidden(s) ? 0.14 : 1;
      const { anchor, speedMul } = depth(s);
      const sp = pps * speedMul;
      const end = s.t + s.d;

      if (kind === 'haze') {
        // A held chord is a faint pencil line, like a horizon in a sketch, not a bird.
        const tEnd = Math.min(t, end + 1.5), t0 = Math.max(s.t, t - lookBack);
        if (tEnd <= t0) return;
        const fadeT = t > end ? Math.exp(-(t - end) / 0.6) : 1;
        const lv = this.level(s, Math.min(rel, s.d));
        g.strokeStyle = css(ink, (0.08 + 0.12 * lv) * dim * fadeT * veil);
        g.lineWidth = 0.8 * u;
        g.lineCap = g.lineJoin = 'round';
        g.beginPath();
        const step = (6 * dpr) / sp, n = Math.min(300, Math.ceil((tEnd - t0) / step) + 1);
        for (let i = 0; i < n; i++) {
          const tt = Math.min(tEnd, t0 + i * step);
          const xx = anchor - (t - tt) * sp, yy = this.y(penPitch(s.pts, tt - s.t));
          if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy);
        }
        g.stroke();
        return;
      }

      // One bird for every note, even inside a slur: each lands where and when its pitch begins.
      const pts = kind === 'line' ? s.pts : [s.pts[0]];
      if (kind === 'line' && pts.length) {
        const tEnd = Math.min(t, end), fadeT = t > end ? Math.exp(-(t - end) / 0.8) : 1;
        if (fadeT > 0.02 && tEnd > s.t && anchor - (t - tEnd) * sp > -60 * dpr) {
          const t0 = Math.max(s.t, t - lookBack);
          const step = (3 * dpr) / sp, n = Math.min(400, Math.ceil((tEnd - t0) / step) + 1);
          const xa = anchor - (t - t0) * sp;
          g.strokeStyle = css(warms(s) && t <= end ? mix(ink, hot, 0.7) : ink, 0.34 * fadeT * dim * edge(Math.max(0, xa)) * veil);
          g.lineWidth = (0.8 + 1.4 * Math.pow(this.level(s, Math.min(rel, s.d)), 0.8)) * u;
          g.lineCap = g.lineJoin = 'round';
          g.beginPath();
          for (let i = 0; i < n; i++) {
            const tt = Math.min(tEnd, t0 + i * step);
            const xx = anchor - (t - tt) * sp, yy = this.y(penPitch(pts, tt - s.t));
            if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy);
          }
          g.stroke();
        }
      }
      for (let j = 0; j < pts.length; j++) {
        const p = pts[j];
        if (j && p[1] === pts[j - 1][1]) continue;
        const long = (j + 1 < pts.length ? pts[j + 1][0] : s.d) - p[0];
        const b = j ? birdOf({ id: s.id + j * 0.37, lead: s.lead, vel: s.vel }, long) : birdOf(s, long);
        const relj = rel - p[0];
        const y = this.y(p[1]);
        if (relj < 0) {
          // A note later in the slur: on its way in.
          const dt = -relj;
          if (dt > 1.8) continue;
          const near = Math.exp(-dt / 0.6);
          inkBird(g, anchor + dt * sp, y + b.off * 0.5 * (1 - near), b.size * (0.35 + 0.65 * near), b.shape * (1 + 0.6 * wing(b, s)),
            b.skew, b.tilt * near - 0.12 * (1 - near), ink, (0.08 * veil + (b.ink - 0.08 * veil) * near * near) * dim);
          continue;
        }
        const x = anchor - relj * sp;
        if (x < -60 * dpr) continue;
        const endj = s.t + Math.min(j + 1 < pts.length ? pts[j + 1][0] : s.d, s.d);
        const sounding = t <= endj ? 1 : clamp(1 - (t - endj) / 0.7, 0, 1);
        const col = warms(s) ? mix(ink, hot, sounding) : ink;
        const A = b.ink * dim * edge(x);
        let env = Math.exp(-relj / 0.9);
        for (let k = 0; k < 2; k++) {
          const h = hash((s.id + j * 0.37) * (5.3 + k) + 1.1);
          if (h < 0.45) env += Math.exp(-Math.pow((relj - (2.5 + h * 40)) / 0.45, 2));   // now and then, a bird flaps again
        }
        const lift = b.shape * (1 + 0.55 * wing(b, s) * Math.min(1, env));
        inkBird(g, x, y + 2.2 * u * Math.sin(0.8 * t + s.id + j), b.size, lift, b.skew, b.tilt, col, A);
        if (A > 0.1 && t <= endj + 0.2) heads.push({ s, x, y });
      }
    };
    for (const lead of [false, true]) {
      for (let i = from; i < S.length && S[i].t <= t; i++) if (!!S[i].lead === lead) drawNote(S[i]);
      for (const s of this.long) if (!!s.lead === lead) drawNote(s);
    }

    if (opts.labels) {
      g.font = `${11 * dpr}px ui-sans-serif, system-ui, sans-serif`;
      g.fillStyle = css(INK, 0.6);
      const done = new Set();
      for (const h of heads) {
        if (done.has(h.s.v)) continue;
        done.add(h.s.v);
        g.fillText(this.c.voices[h.s.v].name, h.x + 14 * dpr, h.y - 10 * dpr);
      }
    }
  }
  // Water: still and pale, a little deeper toward you, with faint streaks where the light lies on it.
  buildWater() {
    if (this.waterCache) return this.waterCache;
    const W = this.W, H = this.H, dpr = this.dpr;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgb(240,245,246)');
    bg.addColorStop(0.45, 'rgb(226,235,238)');
    bg.addColorStop(1, 'rgb(198,214,221)');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const r = L.rng(20261222);
    for (let i = 0; i < 1100; i++) {
      const f = Math.pow(r(), 0.75), y = H * (0.06 + 0.94 * f);
      const len = (14 + r() * 120) * dpr * (0.35 + f), x = r() * (W + len) - len / 2;
      const a = 0.02 + r() * 0.045;
      g.fillStyle = r() < 0.55 ? `rgba(96,124,136,${a.toFixed(3)})` : `rgba(255,255,255,${(a * 2.2).toFixed(3)})`;
      g.fillRect(x, y, len, (0.5 + r() * 0.8) * dpr);
    }
    dither(g, W, H, 2);
    this.waterCache = cv;
    return cv;
  }

  // Water: every note is a drop. It falls for the last half second before it sounds, lands
  // as you hear it, and opens into rings that spread, fade, and drift left with the current.
  // A held note leaves a thin wake; a held chord is light shimmering on the surface.
  // The main melody's rings are blue while they sound. Every frame is a pure function of time.
  drawWater(t, look, loud, opts) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr;
    const breath = 0.78 + 0.46 * clamp(loud, 0, 1);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.drawImage(this.buildWater(), 0, 0);
    const wash = g.createRadialGradient(W * 0.6, H * 0.45, 0, W * 0.6, H * 0.45, Math.max(W, H) * 0.8);
    wash.addColorStop(0, css(look.glow, 0.07 * breath));
    wash.addColorStop(1, css(look.glow, 0.015));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);
    if (!this.c) return;

    const u = Math.min(W, H) / 1080;
    const pps = W / 25, lookBack = W / (pps * 0.70) + 2;
    const edge = (x) => clamp(x / (W * 0.12), 0, 1);
    const far = (y) => 0.58 + 0.55 * clamp(y / H, 0, 1);   // nearer water, wider rings
    const S = this.short;
    const heads = [];
    g.lineCap = g.lineJoin = 'round';

    // A breath of wind at each turn of the scene: a patch of small ripples crossing the far water.
    for (const cm of this.comets) {
      const rel = t - cm.t, dur = 6;
      if (rel < 0 || rel > dur) continue;
      const p = rel / dur, fade = Math.sin(Math.PI * p);
      const cx = W * (1.1 - p * 1.3), cy = H * (0.12 + cm.y0);
      for (let k = 0; k < 34; k++) {
        const hx = hash(k * 4.7 + cm.t), hy = hash(k * 8.3 + cm.t * 1.7);
        const x = cx + (hx - 0.5) * W * 0.34, y = cy + (hy - 0.5) * H * 0.1;
        const w = (6 + hash(k * 2.9) * 16) * u * far(y);
        g.strokeStyle = css(DEEP, 0.16 * fade * (1 - Math.abs(hx - 0.5) * 1.6));
        g.lineWidth = 0.9 * u;
        g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x, y - 2.4 * u, x + w, y); g.stroke();
      }
    }

    const ringsAt = (x, y, rel, size, col, A, lead) => {
      const sc = far(y);
      // the drop itself, for a moment
      if (rel < 0.28) {
        g.fillStyle = css(col, A * (1 - rel / 0.28));
        g.beginPath(); g.ellipse(x, y, (2.2 + 2 * size) * u * sc * (1 - rel), (1.2 + size) * u * sc * (1 - rel), 0, 0, Math.PI * 2); g.fill();
      }
      for (let k = 0; k < 3; k++) {
        const rk = rel - k * 0.24;
        if (rk <= 0) continue;
        const life = lead ? 6.5 : 4.5;
        if (rk > life) continue;
        const rad = (8 + Math.pow(rk, 0.6) * (lead ? 70 : 42) * (0.55 + size)) * u * sc;
        const a = A * (1 - rk / life) * Math.exp(-rk / (lead ? 3.4 : 2.4)) * (1 - k * 0.2);
        if (a < 0.01) continue;
        const lw = Math.max(0.8, (lead ? 3.4 : 2.1) * (1 - rk / life * 0.55) - k * 0.4) * u;
        if (k < 2) {   // the lit side of the wave, just nearer
          g.strokeStyle = `rgba(255,255,255,${Math.min(0.9, a * 1.3).toFixed(3)})`;
          g.lineWidth = lw;
          g.beginPath(); g.ellipse(x, y + 1.8 * u * sc, rad, rad * 0.32, 0, 0, Math.PI * 2); g.stroke();
        }
        g.strokeStyle = css(col, a);
        g.lineWidth = lw;
        g.beginPath(); g.ellipse(x, y, rad, rad * 0.32, 0, 0, Math.PI * 2); g.stroke();
      }
      // what stays: a small mark on the water, drifting away
      const keep = A * (lead ? 0.85 : 0.5) * Math.exp(-rel / 16) * clamp(rel / 0.6, 0, 1);
      if (keep > 0.012) {
        const rr = (lead ? 12 : 6) * u * sc * (0.7 + size * 0.5);
        g.strokeStyle = css(col, keep * 0.8);
        g.lineWidth = (lead ? 1.5 : 1) * u;
        g.beginPath(); g.ellipse(x, y, rr, rr * 0.32, 0, 0, Math.PI * 2); g.stroke();
        g.fillStyle = css(col, keep);
        g.beginPath(); g.ellipse(x, y, (lead ? 2.6 : 1.7) * u * sc, (lead ? 1.3 : 0.9) * u * sc, 0, 0, Math.PI * 2); g.fill();
      }
    };

    // 1 · Drops falling: the half second before a note sounds.
    for (let i = lowerBound(S, t + 0.001); i < S.length && S[i].t <= t + 0.6; i++) {
      const s = S[i];
      const kind = KIND[s.fam];
      if (this.hidden(s) || kind === 'room' || kind === 'haze') continue;
      const dt = s.t - t;
      const { anchor } = this.depthOf(s);
      const x = anchor, y = this.y(s.pts[0][1]), sc = far(y);
      const f = dt / 0.6, drop = (s.lead ? 150 : 90) * u * sc * f * f;
      const len = (s.lead ? 13 : 8) * u * sc * (0.5 + 0.5 * (1 - f));
      g.strokeStyle = css(s.lead ? BLUE : DEEP, (s.lead ? 0.7 : 0.35) * (1 - f) * edge(x));
      g.lineWidth = (s.lead ? 1.8 : 1.1) * u;
      g.beginPath(); g.moveTo(x, y - drop - len); g.lineTo(x, y - drop); g.stroke();
    }

    // 2 · The surface: everything already heard, side voices first so the tune is on top.
    const from = lowerBound(S, t - lookBack - this.maxD);
    const drawNote = (s) => {
      const kind = KIND[s.fam];
      if (kind === 'room') return;
      const rel = t - s.t;
      if (rel < 0) return;
      const dim = this.hidden(s) ? 0.14 : 1;
      const { anchor, speedMul } = this.depthOf(s);
      const sp = pps * speedMul;
      const end = s.t + s.d;

      if (kind === 'haze') {
        // A held chord: light lying on the water, a scatter of short bright strokes along its pitch.
        const tEnd = Math.min(t, end + 2), t0 = Math.max(s.t, t - lookBack);
        if (tEnd <= t0) return;
        const fadeT = t > end ? Math.exp(-(t - end) / 0.8) : 1;
        const lv = this.level(s, Math.min(rel, s.d));
        for (let tt = Math.ceil(t0 / 0.3) * 0.3; tt <= tEnd; tt += 0.3) {
          const h = hash(tt * 13.7 + s.id), h2 = hash(tt * 5.1 + s.id * 2.3);
          const x = anchor - (t - tt) * sp, y = this.y(penPitch(s.pts, tt - s.t)) + (h - 0.5) * 26 * u;
          const w = (8 + h2 * 26) * u * far(y);
          const shimmer = 0.55 + 0.45 * Math.sin(t * 2.3 + h * 40);
          g.strokeStyle = css(DEEP, (0.05 + 0.13 * lv) * dim * fadeT * shimmer * edge(x));
          g.lineWidth = 1 * u;
          g.beginPath(); g.moveTo(x - w, y); g.lineTo(x + w, y); g.stroke();
        }
        return;
      }

      const pts = kind === 'line' ? s.pts : [s.pts[0]];
      if (kind === 'line' && pts.length) {
        // A held note: a thin wake along its pitch.
        const tEnd = Math.min(t, end), fadeT = t > end ? Math.exp(-(t - end) / 0.9) : 1;
        if (fadeT > 0.02 && tEnd > s.t && anchor - (t - tEnd) * sp > -60 * dpr) {
          const t0 = Math.max(s.t, t - lookBack);
          const step = (3 * dpr) / sp, n = Math.min(400, Math.ceil((tEnd - t0) / step) + 1);
          const xa = anchor - (t - t0) * sp;
          g.strokeStyle = css(s.lead && t <= end ? BLUE : DEEP, 0.3 * fadeT * dim * edge(Math.max(0, xa)));
          g.lineWidth = (0.8 + 1.2 * Math.pow(this.level(s, Math.min(rel, s.d)), 0.8)) * u;
          g.beginPath();
          for (let i = 0; i < n; i++) {
            const tt = Math.min(tEnd, t0 + i * step);
            const xx = anchor - (t - tt) * sp;
            const yy = this.y(penPitch(pts, tt - s.t)) + Math.sin(xx / (22 * u) + t * 1.6) * 1.1 * u * clamp((t - tt) / 1.5, 0, 1);
            if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy);
          }
          g.stroke();
        }
      }
      for (let j = 0; j < pts.length; j++) {
        const p = pts[j];
        if (j && p[1] === pts[j - 1][1]) continue;
        const relj = rel - p[0];
        if (relj < 0) continue;
        const x = anchor - relj * sp;
        if (x < -80 * dpr) continue;
        const y = this.y(p[1]);
        const endj = s.t + Math.min(j + 1 < pts.length ? pts[j + 1][0] : s.d, s.d);
        const sounding = t <= endj ? 1 : clamp(1 - (t - endj) / 0.9, 0, 1);
        const col = s.lead ? mix(DEEP, BLUE, sounding) : DEEP;
        const A = (s.lead ? 1 : 0.55 + 0.45 * s.vel) * dim * edge(x);
        ringsAt(x, y, relj, s.lead ? 0.6 + 0.4 * s.vel : 0.15 + 0.45 * s.vel, col, A, s.lead);
        if (A > 0.1 && t <= endj + 0.2) heads.push({ s, x, y });
      }
    };
    for (const lead of [false, true]) {
      for (let i = from; i < S.length && S[i].t <= t; i++) if (!!S[i].lead === lead) drawNote(S[i]);
      for (const s of this.long) if (!!s.lead === lead) drawNote(s);
    }

    if (opts.labels) {
      g.font = `${11 * dpr}px ui-sans-serif, system-ui, sans-serif`;
      g.fillStyle = css(DEEP, 0.6);
      const done = new Set();
      for (const h of heads) {
        if (done.has(h.s.v)) continue;
        done.add(h.s.v);
        g.fillText(this.c.voices[h.s.v].name, h.x + 14 * dpr, h.y - 12 * dpr);
      }
    }
  }

  // A light out of focus: an even disc with a slightly brighter rim, like a street light through a lens.
  bokeh(col) {
    const key = 'b' + (col[0] | 0) + ',' + (col[1] | 0) + ',' + (col[2] | 0);
    if (this.sprites[key]) return this.sprites[key];
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 63);
    gr.addColorStop(0, css(mix(col, [255, 250, 240], 0.25), 0.5));
    gr.addColorStop(0.72, css(col, 0.46));
    gr.addColorStop(0.9, css(mix(col, [255, 250, 240], 0.2), 0.62));
    gr.addColorStop(0.97, css(col, 0.2));
    gr.addColorStop(1, css(col, 0));
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 128);
    this.sprites[key] = c;
    return c;
  }

  // Lights: a warm dark street seen without glasses: a few far lights already there, out of focus.
  buildLights() {
    if (this.lightsCache) return this.lightsCache;
    const W = this.W, H = this.H, dpr = this.dpr;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const g = cv.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgb(9,6,8)');
    bg.addColorStop(0.6, 'rgb(20,12,11)');
    bg.addColorStop(1, 'rgb(31,18,13)');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const r = L.rng(20261223), u = Math.min(W, H) / 1080;
    const tones = [[255, 170, 90], [255, 128, 72], [255, 214, 150], [255, 190, 120], [120, 168, 220]];
    for (let i = 0; i < 30; i++) {
      const col = tones[r() < 0.1 ? 4 : (r() * 4) | 0];
      const y = H * (0.45 + 0.6 * Math.pow(r(), 0.8)), x = r() * W;
      const rad = (30 + r() * 90) * u * (0.6 + 0.6 * y / H);
      g.globalAlpha = 0.02 + r() * 0.04;
      g.drawImage(this.bokeh(col), x - rad, y - rad, rad * 2, rad * 2);
    }
    g.globalAlpha = 1;
    dither(g, W, H, 2);
    this.lightsCache = cv;
    return cv;
  }

  // Lights: every note is a light. It comes from far away as a pinpoint, and as it sounds it
  // flares in focus for a moment, then opens into a soft disc that stays lit, dimming, as it
  // drifts left. A held note is a string of small lights; a held chord a wide glow.
  // The main melody is gold. Every frame is a pure function of time.
  drawLights(t, look, loud, opts) {
    const g = this.g, W = this.W, H = this.H, dpr = this.dpr;
    const breath = 0.78 + 0.46 * clamp(loud, 0, 1);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.drawImage(this.buildLights(), 0, 0);
    g.globalCompositeOperation = 'lighter';
    const wash = g.createRadialGradient(W * 0.6, H * 0.6, 0, W * 0.6, H * 0.6, Math.max(W, H) * 0.8);
    wash.addColorStop(0, css(look.glow, 0.16 * breath));
    wash.addColorStop(1, css(look.glow, 0));
    g.fillStyle = wash;
    g.fillRect(0, 0, W, H);
    if (!this.c) { g.globalCompositeOperation = 'source-over'; return; }

    const u = Math.min(W, H) / 1080;
    const pps = W / 25, lookAhead = 6.5, lookBack = W / (pps * 0.70) + 2;
    const edge = (x) => clamp(x / (W * 0.14), 0, 1);
    const S = this.short;
    const heads = [];
    const tone = (s) => s.lead ? mix(this.cols[s.v], GOLD, 0.82) : mix(this.cols[s.v], AMBER, 0.4);
    const disc = (col, x, y, rad, a) => {
      if (a < 0.006 || rad < 0.5) return;
      g.globalAlpha = clamp(a, 0, 1);
      g.drawImage(this.bokeh(col), x - rad, y - rad, rad * 2, rad * 2);
    };

    // A car passing below at each turn of the scene: one long soft streak.
    for (const cm of this.comets) {
      const rel = t - cm.t, dur = 3.2;
      if (rel < 0 || rel > dur) continue;
      const p = rel / dur, fade = Math.sin(Math.PI * p);
      const y = H * (0.9 + cm.y0 * 0.3), hx = W * (-0.2 + p * 1.4), len = W * 0.45;
      const gr = g.createLinearGradient(hx - len, y, hx, y);
      gr.addColorStop(0, 'rgba(255,200,150,0)');
      gr.addColorStop(1, `rgba(255,214,170,${(0.22 * fade).toFixed(3)})`);
      g.globalAlpha = 1;
      g.strokeStyle = gr;
      g.lineWidth = 7 * u;
      g.lineCap = 'round';
      g.beginPath(); g.moveTo(hx - len, y); g.lineTo(hx, y); g.stroke();
    }

    // 1 · Far lights coming nearer: pinpoints that grow as their note approaches.
    for (let i = lowerBound(S, t + 0.001); i < S.length && S[i].t <= t + lookAhead; i++) {
      const s = S[i];
      const kind = KIND[s.fam];
      if (this.hidden(s) || kind === 'room' || kind === 'haze') continue;
      const dt = s.t - t;
      const { anchor, speedMul } = this.depthOf(s);
      const x = anchor + dt * pps * speedMul;
      if (x > W + 40 * dpr) continue;
      const near = Math.exp(-dt / 1.5);
      const fadeIn = clamp((lookAhead - dt) / 2.2, 0, 1);
      const col = tone(s);
      disc(col, x, this.y(s.pts[0][1]), (2 + 6 * near) * u * (s.lead ? 1.4 : 1), fadeIn * (0.18 + 0.5 * near * near));
    }

    // 2 · The street: everything already heard, side voices first, the tune on top.
    const from = lowerBound(S, t - lookBack - this.maxD);
    const drawNote = (s) => {
      const kind = KIND[s.fam];
      if (kind === 'room') return;
      const rel = t - s.t;
      if (rel < 0) return;
      const dim = this.hidden(s) ? 0.14 : 1;
      const { anchor, speedMul } = this.depthOf(s);
      const sp = pps * speedMul;
      const end = s.t + s.d;
      const col = tone(s);

      if (kind === 'haze') {
        const tEnd = Math.min(t, end + 2), t0 = Math.max(s.t, t - lookBack);
        if (tEnd <= t0) return;
        const fadeT = t > end ? Math.exp(-(t - end) / 1) : 1;
        const lv = this.level(s, Math.min(rel, s.d));
        for (let tt = Math.ceil(t0 / 0.9) * 0.9; tt <= tEnd; tt += 0.9) {
          const x = anchor - (t - tt) * sp, y = this.y(penPitch(s.pts, tt - s.t));
          disc(col, x, y, (54 + 30 * hash(tt + s.id)) * u, (0.03 + 0.06 * lv) * dim * fadeT * edge(x));
        }
        return;
      }

      const pts = kind === 'line' ? s.pts : [s.pts[0]];
      if (kind === 'line' && pts.length) {
        // A held note: a string of small lights along its pitch, on a faint wire.
        const tEnd = Math.min(t, end), t0 = Math.max(s.t, t - lookBack);
        const fadeT = t > end ? 0.35 + 0.65 * Math.exp(-(t - end) / 1.2) : 1;
        const age = Math.exp(-Math.max(0, t - end) / 16);
        if (tEnd > t0 && age > 0.02) {
          g.globalAlpha = 1;
          g.strokeStyle = css(col, 0.09 * age * dim);
          g.lineWidth = 0.8 * u;
          g.beginPath();
          const step = (4 * dpr) / sp, n = Math.min(300, Math.ceil((tEnd - t0) / step) + 1);
          for (let i = 0; i < n; i++) {
            const tt = Math.min(tEnd, t0 + i * step);
            const xx = anchor - (t - tt) * sp, yy = this.y(penPitch(pts, tt - s.t));
            if (i) g.lineTo(xx, yy); else g.moveTo(xx, yy);
          }
          g.stroke();
          const gap = 0.22;
          for (let tt = s.t + gap * 0.5; tt <= tEnd; tt += gap) {
            if (tt < t0) continue;
            const x = anchor - (t - tt) * sp;
            const lv = this.level(s, tt - s.t);
            const glow = t <= end ? 0.25 + 0.75 * Math.exp(-(t - tt) / 1.4) : fadeT * 0.3;
            disc(col, x, this.y(penPitch(pts, tt - s.t)), (3.2 + 4.5 * s.vel) * u * (s.lead ? 1.3 : 1), (0.2 + 0.6 * lv) * glow * age * dim * edge(x));
          }
        }
      }
      for (let j = 0; j < pts.length; j++) {
        const p = pts[j];
        if (j && p[1] === pts[j - 1][1]) continue;
        const relj = rel - p[0];
        if (relj < 0) continue;
        const x = anchor - relj * sp;
        if (x < -100 * dpr) continue;
        const y = this.y(p[1]);
        const endj = s.t + Math.min(j + 1 < pts.length ? pts[j + 1][0] : s.d, s.d);
        const lv = kind === 'star' ? this.level(s, relj) : (t <= endj ? this.level(s, rel) : 0);
        const big = (s.lead ? 30 + 22 * s.vel : 10 + 20 * s.vel) * u * (0.85 + 0.3 * hash(s.id * 2.7 + j));
        const open = 1 - Math.exp(-relj / 0.16);
        const rest = (s.lead ? 0.3 : 0.13) * Math.exp(-relj / 20);
        const A = dim * edge(x);
        disc(col, x, y, big * (0.25 + 0.75 * open), (rest + (s.lead ? 0.65 : 0.5) * Math.pow(lv, 0.7)) * A);
        // the moment it sounds, it is in focus: a bright small point that softens away
        const focus = Math.exp(-relj / 0.3) * (s.lead ? 1 : 0.6);
        if (focus > 0.02) {
          disc(mix(col, [255, 250, 240], 0.6), x, y, (3 + 5 * s.vel) * u, focus * A);
          disc(col, x, y, (9 + 12 * s.vel) * u, focus * 0.5 * A);
        }
        if (A > 0.1 && t <= endj + 0.2) heads.push({ s, x, y, col });
      }
    };
    for (const lead of [false, true]) {
      for (let i = from; i < S.length && S[i].t <= t; i++) if (!!S[i].lead === lead) drawNote(S[i]);
      for (const s of this.long) if (!!s.lead === lead) drawNote(s);
    }
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';

    if (opts.labels) {
      g.font = `${11 * dpr}px ui-sans-serif, system-ui, sans-serif`;
      const done = new Set();
      for (const h of heads) {
        if (done.has(h.s.v)) continue;
        done.add(h.s.v);
        g.fillStyle = css(mix(h.col, [255, 250, 240], 0.3), 0.75);
        g.fillText(this.c.voices[h.s.v].name, h.x + 16 * dpr, h.y - 14 * dpr);
      }
    }
  }
}

root.MelodyView = { View, WALLPAPERS };
})(typeof globalThis !== 'undefined' ? globalThis : this);
