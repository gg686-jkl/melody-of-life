// The composer's own picture: draws the shapes, colours and times read from picture: in a score.
// The land, the lights and everything that moves follow the notes. Like the other worlds, every
// frame is a pure function of time, so seeking, looping and filming all give the same picture.
(function (root) {
'use strict';
const FW = 1600, FH = 900;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, f) => a + (b - a) * f;
const smooth = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const rand = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); };
const TAU = Math.PI * 2;

const rgbCache = {};
function rgb(h) {
  if (rgbCache[h]) return rgbCache[h];
  let s = h.slice(1);
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  const n = parseInt(s, 16);
  return (rgbCache[h] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]);
}
const mix = (a, b, f) => [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)];
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${clamp(a, 0, 1).toFixed(3)})`;
const luminance = (c) => (0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]) / 255;

// Rough outline of an SVG path: its box (for gradients) and its length (for trace=).
function measure(d) {
  const ARGS = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
  const toks = d.match(/[a-z]|-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/gi) || [];
  let i = 0, x = 0, y = 0, sx = 0, sy = 0, cmd = 'M', len = 0;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const see = (a, b) => { x0 = Math.min(x0, a); x1 = Math.max(x1, a); y0 = Math.min(y0, b); y1 = Math.max(y1, b); };
  while (i < toks.length) {
    if (/[a-z]/i.test(toks[i])) cmd = toks[i++];
    const lc = cmd.toLowerCase(), rel = cmd === lc, n = ARGS[lc];
    if (n == null) break;
    if (!n) { len += Math.hypot(sx - x, sy - y); x = sx; y = sy; if (i < toks.length && !/[a-z]/i.test(toks[i])) break; continue; }
    const a = toks.slice(i, i + n).map(Number);
    if (a.length < n || a.some((v) => !isFinite(v))) break;
    i += n;
    const px = x, py = y;
    if (lc === 'h') x = (rel ? x : 0) + a[0];
    else if (lc === 'v') y = (rel ? y : 0) + a[0];
    else {
      if (lc !== 'a') for (let k = 0; k + 2 < n; k += 2) see((rel ? px : 0) + a[k], (rel ? py : 0) + a[k + 1]);
      x = (rel ? px : 0) + a[n - 2]; y = (rel ? py : 0) + a[n - 1];
    }
    see(x, y);
    const chord = Math.hypot(x - px, y - py);
    if (lc === 'm') { sx = x; sy = y; cmd = rel ? 'l' : 'L'; } else len += lc === 'a' ? Math.max(chord, 1.3 * chord) : chord * (n > 2 ? 1.12 : 1);
  }
  return isFinite(x0) ? { x0, y0, x1, y1, len: Math.max(1, len) } : { x0: 0, y0: 0, x1: 1, y1: 1, len: 1 };
}

// Value noise with a few octaves: makes a slope look like a mountain and not like a graph.
function rough(x, seed) {
  let v = 0, a = 0.5, f = 1;
  for (let o = 0; o < 4; o++) {
    const p = x * f, i = Math.floor(p), u = smooth(p - i);
    v += a * (lerp(rand(i + seed * 0.013 + o * 17), rand(i + 1 + seed * 0.013 + o * 17), u) - 0.5);
    a *= 0.5; f *= 2.1;
  }
  return v;
}

const OWN = {
  bird: 'M-14 -3 C-9 -11 -3 -9 0 0 C3 -9 9 -11 14 -3 C8 -6 3 -4 0 4 C-3 -4 -8 -6 -14 -3 Z',
  leaf: 'M0 -10 C7 -5 7 5 0 11 C-7 5 -7 -5 0 -10 Z',
  star: 'M0 -10 L2 -2 L10 0 L2 2 L0 10 L-2 2 L-10 0 L-2 -2 Z',
};

class Painter {
  constructor(c) {
    this.c = c;
    this.dur = isFinite(c.duration) ? c.duration : Math.max(60, c.scenes.length ? c.scenes[c.scenes.length - 1].t + 60 : 60);
    this.now = 1000; this.speed = 64; this.wholeAt = Infinity; this.wholeOver = 10;
    this.skies = []; this.items = [];
    this.halos = {};
    for (const it of c.picture.items) {
      if (it.kind === 'view') {
        if (it.now != null) this.now = clamp(it.now, 100, 1500);
        if (it.speed != null) this.speed = clamp(it.speed, 4, 600);
        if (it.whole != null) this.wholeAt = it.whole;
        if (it.over != null) this.wholeOver = Math.max(0.1, it.over);
      } else if (it.kind === 'sky') this.skies.push({ from: it.from, fade: it.fade == null ? 4 : Math.max(0.05, it.fade), stops: Painter.stops(it.stops) });
      else this.items.push(this.prepare(it));
    }
    this.skies.sort((a, b) => a.from - b.from);
    // A voice named on one flock line flies only there; the other flocks leave it out.
    const flocks = this.items.filter((i) => i.kind === 'flock'), named = new Set(flocks.flatMap((i) => (i.who ? i.who.v : [])));
    flocks.forEach((it, k) => {
      const f = it.who && this.follows(it.who), mine = new Set(it.who ? it.who.v : []);
      it.second = k > 0;
      it.member = (s) => mine.has(s.v) || (!named.has(s.v) && (!f || f(s)));
    });
    // Where things on the land stand: they shrink towards this line when the view opens out.
    const land = this.items.find((i) => i.kind === 'ridge' && !i.down) || this.items.find((i) => i.kind === 'ridge');
    const lake = this.items.find((i) => i.kind === 'water');
    this.ground = land ? land.base : lake ? lake.py : 600;
    if (!this.skies.length) this.skies.push({ from: 0, fade: 1, stops: Painter.stops(['#04060d', '#121a30']) });
  }

  // Any number of sky colours becomes seven, so two skies can melt into each other.
  static stops(list) {
    const cols = list.map(rgb), out = [];
    for (let i = 0; i < 7; i++) {
      const p = (i / 6) * (cols.length - 1), k = Math.min(cols.length - 1, Math.floor(p));
      out.push(mix(cols[k], cols[Math.min(cols.length - 1, k + 1)], p - k));
    }
    return out;
  }

  follows(who) {
    const set = new Set(who.v);
    return (s) => s.fam !== 'ambient' || set.has(s.v) ? set.has(s.v) || (who.lead === true && s.lead) || (who.lead === 'side' && !s.lead) : false;
  }

  // Every moment one of these voices begins a new pitch, slurred or not.
  onsets(who, only) {
    const f = this.follows(who), out = [];
    for (const s of this.c.sounds) {
      if (s.muted || !f(s)) continue;
      s.pts.forEach((p, j) => {
        if (j && p[1] === s.pts[j - 1][1]) return;
        if (only && !only.some((n) => (n.any ? (Math.round(p[1] - n.m) % 12) === 0 : Math.round(p[1]) === n.m))) return;
        const next = s.pts.slice(j + 1).find((q) => q[1] !== p[1]);
        out.push({ t: s.t + p[0], m: p[1], vel: s.vel, d: (next ? next[0] : s.d) - p[0], s });
      });
    }
    return out.sort((a, b) => a.t - b.t);
  }

  prepare(src) {
    const it = { ...src };
    if (it.d) {
      it.box = measure(it.d);
      it.shapePath = root.Path2D ? new root.Path2D(it.d) : null;
    }
    for (const k of ['swing', 'pulse', 'hop']) if (it[k]) it[k] = { by: it[k].by, on: this.onsets(it[k].who, it.only) };
    if (it.kind === 'ridge') {
      const all = this.onsets(it.who, it.only), pts = [];
      for (const o of all) {
        const last = pts[pts.length - 1];
        if (last && o.t - last.t < 0.06) { if (it.down ? o.m < last.m : o.m > last.m) last.m = o.m; } else pts.push({ t: o.t, m: o.m });
      }
      it.pts = pts;
      it.lo = Math.min(...pts.map((p) => p.m), 127); it.hi = Math.max(...pts.map((p) => p.m), 0);
      it.base = it.base == null ? 600 : it.base;
      it.height = it.height == null ? 14 : it.height;
      it.reach = it.smooth == null ? 2 : clamp(it.smooth, 0.2, 12);
      it.member = this.follows(it.who);
    }
    if (it.kind === 'notes') {
      it.on2 = this.onsets(it.who, it.only);
      const name = OWN[it.shape];
      if (name) it.shapePath = root.Path2D ? new root.Path2D(name) : null;
    }
    const n = it.many || 1;
    it.copies = [];
    for (let k = 0; k < n; k++) {
      const h = (j) => rand((it.seed % 9973) + k * 3.71 + j * 1.37);
      const loose = it.loose == null ? (n > 1 ? 0.35 : 0) : clamp(it.loose, 0, 1);
      it.copies.push({
        x: it.spread ? (h(1) - 0.5) * it.spread[0] : 0,
        y: it.spread ? (h(2) - 0.5) * (it.spread[1] || 0) : 0,
        k: 1 + (h(3) - 0.5) * 2 * loose,
        ph: h(4) * TAU,
        at: it.at == null ? null : it.at2 == null ? it.at : lerp(it.at, it.at2, (k + 0.5 + (h(5) - 0.5) * loose * 1.6) / n),
      });
    }
    return it;
  }

  // ---- time -----------------------------------------------------------------------------

  progress(it, t) {
    const span = it.over != null ? it.over : (it.to != null ? it.to : this.dur) - it.from;
    return smooth((t - it.from) / Math.max(0.01, span));
  }
  num(it, key, t, dflt) {
    const v = it[key];
    if (!v) return dflt;
    if (v.length === 1) return v[0];
    const p = this.progress(it, t) * (v.length - 1), i = Math.min(v.length - 2, Math.floor(p));
    return lerp(v[i], v[i + 1], p - i);
  }
  // A colour, or a gradient from top to bottom, as it is right now.
  tones(list, it, t) {
    if (!list || list === 'none') return null;
    const p = list.length > 1 ? this.progress(it, t) * (list.length - 1) : 0;
    const i = Math.min(list.length - 1, Math.floor(p)), a = list[i], b = list[Math.min(list.length - 1, i + 1)], f = p - i;
    const n = Math.max(a.length, b.length), out = [];
    for (let k = 0; k < n; k++) out.push(mix(rgb(a[Math.min(k, a.length - 1)]), rgb(b[Math.min(k, b.length - 1)]), f));
    return out;
  }
  paint(g, tones, y0, y1) {
    if (tones.length === 1) return css(tones[0]);
    const gr = g.createLinearGradient(0, y0, 0, y1 === y0 ? y0 + 1 : y1);
    tones.forEach((c, i) => gr.addColorStop(i / (tones.length - 1), css(c)));
    return gr;
  }
  shown(it, t) {
    const fade = it.fade == null ? 1.5 : Math.max(0.01, it.fade);
    let a = it.from <= 0 ? 1 : smooth((t - it.from) / fade);
    if (it.to != null) a *= 1 - smooth((t - it.to) / fade);
    return a * clamp(this.num(it, 'alpha', t, 1), 0, 1);
  }
  skyAt(t) {
    let cur = this.skies[0].stops;
    for (let i = 1; i < this.skies.length; i++) {
      const s = this.skies[i];
      if (s.from > t) break;
      const f = smooth((t - s.from) / s.fade);
      cur = cur.map((c, k) => mix(c, s.stops[k], f));
    }
    return cur;
  }
  // Is it bright enough here for dark words on top?
  bright(t) {
    const s = this.skyAt(t);
    return (luminance(s[0]) + luminance(s[1]) + luminance(s[2])) / 3 > 0.52;
  }

  topColour(t) { const c = this.skyAt(t)[0]; return '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''); }

  before(list, t) {
    let lo = 0, hi = list.length;
    while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].t <= t) lo = m + 1; else hi = m; }
    return lo - 1;
  }
  // swing: each note sends it to the other side, like a hand waving in time.
  swingAt(link, t) {
    const L = link.on, i = this.before(L, t);
    if (i < 0) return 0;
    const side = (k) => (k % 2 ? -1 : 1);
    const rest = (gap) => (gap < 1.4 ? 1 : Math.exp(-(gap - 1.4) / 0.7));
    const gap = i ? L[i].t - L[i - 1].t : 9;
    const prev = i && gap < 6 ? side(i - 1) * rest(gap) : 0;
    const take = Math.min(0.42, gap * 0.95);
    return lerp(prev, side(i), smooth((t - L[i].t) / take)) * rest(t - L[i].t);
  }
  pulseAt(link, t) {
    const L = link.on;
    let v = 0;
    for (let i = this.before(L, t), n = 0; i >= 0 && n < 8; i--, n++) {
      const rel = t - L[i].t;
      const held = Math.max(0, L[i].d), e = rel < held ? Math.exp(-rel / Math.max(1.4, held * 0.9)) : Math.exp(-held / Math.max(1.4, held * 0.9)) * Math.exp(-(rel - held) / 0.3);
      v = Math.max(v, Math.min(1, rel / 0.04) * L[i].vel * e);
    }
    return clamp(v * 1.35, 0, 1);
  }
  hopAt(link, t) {
    const i = this.before(link.on, t);
    if (i < 0) return 0;
    const p = (t - link.on[i].t) / 0.36;
    return p < 1 ? 4 * p * (1 - p) * (0.5 + 0.5 * link.on[i].vel) : 0;
  }

  // ---- place ----------------------------------------------------------------------------

  // The land scrolls past a fixed "now". When the view opens out, the whole piece fits in the frame.
  place(t) {
    const z = smooth((t - this.wholeAt) / this.wholeOver);
    const a = this.left + this.vis * 0.07, b = this.left + this.vis * 0.93, ws = (b - a) / this.dur;
    const sp = Math.exp(lerp(Math.log(this.speed), Math.log(ws), z));
    this.z = z; this.sp = sp; this.ref = lerp(this.now, a + Math.min(t, this.dur) * ws, z); this.t = Math.min(t, z > 0.999 ? this.dur : t);
    this.shrink = lerp(1, clamp(Math.pow(ws / this.speed, 0.35), 0.3, 1), z);
  }
  landX(tt, far = 0) { return this.ref + (tt - this.t) * this.sp * lerp(1 - 0.75 * far, 1, this.z); }
  landT(x, far = 0) { return this.t + (x - this.ref) / (this.sp * lerp(1 - 0.75 * far, 1, this.z)); }

  // Height of the land at a moment of the piece: every note pushes up a peak as it sounds.
  rise(r, tt, t) {
    const P = r.pts, w = r.reach;
    let h = 0;
    for (let i = this.before(P, tt - w) + 1; i < P.length && P[i].t < tt + w; i++) {
      if (P[i].t > t) break;
      const k = 1 - Math.abs(tt - P[i].t) / w;
      if (k <= 0) continue;
      const age = (t - P[i].t) / 0.7, grow = age >= 1 ? 1 : 1 - Math.pow(1 - age, 3) * Math.cos(age * 4.2);
      const tall = ((r.down ? r.hi - P[i].m : P[i].m - r.lo) + 2) * r.height;
      h = Math.max(h, tall * Math.pow(k, 1.55) * grow);
    }
    if (h > 0) h += rough(tt * 1.7, r.seed % 997) * (r.rough == null ? 1 : r.rough) * (6 + h * 0.14) * Math.min(1, h / 30);
    return Math.max(0, h) * (1 - 0.35 * (r.far || 0));
  }

  halo(col) {
    const key = col.map((v) => v | 0).join();
    if (this.halos[key]) return this.halos[key];
    const cv = document.createElement('canvas');
    cv.width = cv.height = 96;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    gr.addColorStop(0, css(col, 0.9)); gr.addColorStop(0.22, css(col, 0.42)); gr.addColorStop(0.55, css(col, 0.1)); gr.addColorStop(1, css(col, 0));
    g.fillStyle = gr; g.fillRect(0, 0, 96, 96);
    return (this.halos[key] = cv);
  }

  // ---- drawing --------------------------------------------------------------------------

  draw(cv, g, W, H, t, drawFlock) {
    const s = Math.max(W / FW, H / FH);
    this.s = s;
    this.vis = Math.min(FW, W / s);
    this.left = clamp(this.now - 0.625 * this.vis, 0, FW - this.vis);
    const oy = (H - FH * s) / 2, ox = -this.left * s;
    this.oy = oy; this.ox = ox;
    this.place(t);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    const sky = this.skyAt(t), gr = g.createLinearGradient(0, 0, 0, H);
    sky.forEach((c, i) => gr.addColorStop(i / 6, css(c)));
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    const home = () => g.setTransform(s, 0, 0, s, ox, oy);
    for (const it of this.items) {
      const a = this.shown(it, t);
      if (a < 0.004) continue;
      home();
      g.globalAlpha = a;
      g.globalCompositeOperation = 'source-over';
      if (it.kind === 'flock') {
        // Paper places its birds in screen pixels, independent of the landscape camera.
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        if (drawFlock) drawFlock({
          member: it.member, second: it.second, alpha: a, loose: it.loose, speed: it.speed, size: this.num(it, 'size', t, 1),
          ink: it.fill && it.fill !== 'none' ? this.tones(it.fill, it, t)[0] : null,
          hot: it.stroke && it.stroke !== 'none' ? this.tones(it.stroke, it, t)[0] : null,
        });
        g.restore();
      } else if (it.kind === 'ridge') this.ridge(g, it, t, a);
      else if (it.kind === 'notes') this.notes(g, it, t, a);
      else if (it.kind === 'water') this.water(cv, g, it, t, a, W, H);
      else if (it.kind === 'stars' || it.kind === 'rain' || it.kind === 'snow') this.weather(g, it, t, a);
      else if (it.kind === 'mist') this.mist(g, it, t, a);
      else this.shape(g, it, t, a, home);
    }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
  }

  shape(g, it, t, alpha, home) {
    const fill = it.fill === 'none' ? null : this.tones(it.fill || (it.stroke ? null : [['#ffffff']]), it, t);
    const stroke = this.tones(it.stroke, it, t);
    const size = this.num(it, 'size', t, 1), turn = this.num(it, 'turn', t, 0);
    const dx = this.num(it, 'x', t, 0), dy = this.num(it, 'y', t, 0);
    const swing = it.swing ? this.swingAt(it.swing, t) * (it.swing.by == null ? 20 : it.swing.by) : 0;
    const pulse = it.pulse ? lerp(1, this.pulseAt(it.pulse, t), it.pulse.by == null ? 0.7 : clamp(it.pulse.by, 0, 1)) : 1;
    const hop = it.hop ? this.hopAt(it.hop, t) * (it.hop.by == null ? 20 : it.hop.by) : 0;
    const px = it.px || 0, py = it.py || 0;
    for (const c of it.copies) {
      let x = px + c.x + dx, y = py + c.y + dy - hop;
      if (it.drift) {
        const dt = t - it.from, wrap = (v, n) => ((((v + 200) % (n + 400)) + n + 400) % (n + 400)) - 200;
        if (it.drift[0]) x = wrap(x + it.drift[0] * dt, FW);
        if (it.drift[1]) y = wrap(y + it.drift[1] * dt, FH);
      }
      if (it.sway) x += it.sway * Math.sin(t * 0.8 + c.ph);
      let k = size * c.k;
      if (c.at != null) {
        const far = it.far || 0;
        k *= this.shrink;
        x = this.landX(c.at, far) + x * this.shrink;
        y = this.ground + (y - this.ground) * this.shrink;
        if (x < this.left - 900 || x > this.left + this.vis + 900) continue;
      }
      if (k <= 0) continue;
      home();
      g.translate(x, y);
      if (turn || swing) g.rotate(((turn + swing) * Math.PI) / 180);
      if (k !== 1) g.scale(k, k);
      g.globalAlpha = alpha * pulse;
      this.trace(g, it, t, fill, stroke, px, py);
    }
  }

  trace(g, it, t, fill, stroke, px, py) {
    let y0, y1, len = 0;
    const path = () => {
      g.beginPath();
      if (it.kind === 'circle') { if (g.ellipse) g.ellipse(0, 0, Math.max(0, it.pr), Math.max(0, it.pr2 == null ? it.pr : it.pr2), 0, 0, TAU); else g.arc(0, 0, it.pr, 0, TAU); }
      else if (it.kind === 'rect') {
        const r = Math.min(it.pr || 0, it.pw / 2, it.ph / 2);
        if (r > 0 && g.roundRect) g.roundRect(0, 0, it.pw, it.ph, r); else g.rect(0, 0, it.pw, it.ph);
      } else for (let i = 0; i < it.pts.length; i += 2) { if (i) g.lineTo(it.pts[i], it.pts[i + 1]); else g.moveTo(it.pts[i], it.pts[i + 1]); }
    };
    if (it.kind === 'circle') { y0 = -it.pr; y1 = it.pr; len = TAU * it.pr; }
    else if (it.kind === 'rect') { y0 = 0; y1 = it.ph; len = 2 * (it.pw + it.ph); }
    else if (it.kind === 'line') {
      const ys = it.pts.filter((_, i) => i % 2); y0 = Math.min(...ys); y1 = Math.max(...ys);
      for (let i = 2; i < it.pts.length; i += 2) len += Math.hypot(it.pts[i] - it.pts[i - 2], it.pts[i + 1] - it.pts[i - 1]);
    } else { y0 = it.box.y0; y1 = it.box.y1; len = it.box.len; }
    const P = it.kind === 'path' ? it.shapePath : null;
    if (it.kind === 'path' && !P) return;
    const main = fill || stroke;
    if (it.glow && main) {
      if (it.kind === 'circle') {
        const R = it.pr + it.glow * 2.4;
        g.drawImage(this.halo(main[0]), -R, -R, R * 2, R * 2);
      } else { g.shadowBlur = it.glow * this.s; g.shadowColor = css(main[0], 0.9); }
    }
    if (fill && it.kind !== 'line') {
      g.fillStyle = this.paint(g, fill, y0, y1);
      if (P) g.fill(P); else { path(); g.fill(); }
    }
    if (stroke || it.kind === 'line') {
      g.strokeStyle = this.paint(g, stroke || fill || [[255, 255, 255]], y0, y1);
      g.lineWidth = it.width == null ? 2 : it.width;
      g.lineCap = g.lineJoin = 'round';
      const tr = this.num(it, 'trace', t, null);
      if (tr != null && g.setLineDash) { if (tr <= 0) { g.shadowBlur = 0; return; } g.setLineDash([len * clamp(tr, 0, 1), len * 2]); }
      if (P) g.stroke(P); else { path(); g.stroke(); }
      if (tr != null && g.setLineDash) g.setLineDash([]);
    }
    if (it.glow) g.shadowBlur = 0;
  }

  ridge(g, it, t, alpha) {
    if (!it.pts.length) return;
    const step = 2.5, dir = it.down ? 1 : -1, far = it.far || 0, xs = [], ys = [];
    let any = false;
    for (let x = this.left - 4; x <= this.left + this.vis + 4; x += step) {
      const h = this.rise(it, this.landT(x, far), t);
      if (h > 0.2) any = true;
      xs.push(x); ys.push(it.base + dir * h);
    }
    if (!any) return;
    const fill = this.tones(it.fill || [['#1a2438']], it, t);
    const top = it.base + dir * (it.hi - it.lo + 2) * it.height * (1 - 0.35 * far);
    if (fill) {
      g.fillStyle = this.paint(g, fill, top, it.base);
      g.beginPath();
      g.moveTo(xs[0], it.base);
      for (let i = 0; i < xs.length; i++) g.lineTo(xs[i], ys[i]);
      g.lineTo(xs[xs.length - 1], it.base);
      g.closePath();
      g.fill();
    }
    const edge = this.tones(it.edge, it, t);
    if (edge) {
      g.strokeStyle = css(edge[0]);
      g.lineWidth = it.width == null ? 1.6 : it.width;
      g.lineJoin = 'round';
      g.beginPath();
      let pen = false;
      for (let i = 0; i < xs.length; i++) {
        if (Math.abs(ys[i] - it.base) < 0.6) { pen = false; continue; }
        if (pen) g.lineTo(xs[i], ys[i]); else { g.moveTo(xs[i], ys[i]); pen = true; }
      }
      g.stroke();
    }
  }

  notes(g, it, t, alpha) {
    const col = this.tones(it.fill || [['#fff1d8']], it, t);
    if (!col) return;
    const N = it.on2, size = this.num(it, 'size', t, 1), keep = it.keep == null ? 0.35 : clamp(it.keep, 0, 1);
    const [lo, hi] = this.c.range, band = it.band || [150, 520], far = it.far || 0;
    const land = it.on === 'ridge' ? this.items.find((r) => r.kind === 'ridge' && N.length && N.some((o) => r.member(o.s))) : null;
    const yOf = (m) => lerp(band[1] == null ? band[0] + 300 : band[1], band[0], (m - lo) / Math.max(1, hi - lo));
    const c0 = col[0], lift = (it.rise || 0) - (it.fall || 0);
    const t0 = this.landT(this.left - 60, far);
    for (let i = Math.max(0, this.before(N, t0 - (it.shape === 'thread' ? 30 : 0))); i < N.length && N[i].t <= t; i++) {
      const o = N[i], rel = t - o.t;
      const x = this.landX(o.t, far) + (it.sway ? it.sway * Math.sin(rel * 0.9 + i) * Math.min(1, rel / 3) : 0);
      if (it.shape !== 'thread' && (x < this.left - 60 || x > this.left + this.vis + 60)) continue;
      let y = yOf(o.m);
      if (land) y = land.base + (land.down ? 1 : -1) * this.rise(land, o.t, t);
      y -= lift * rel;
      if (y < -60 || y > FH + 60) continue;
      const born = clamp(rel / 0.12, 0, 1), flash = Math.exp(-rel / 0.55), life = keep + (1 - keep) * Math.exp(-rel / 1.8);
      const k = size * (0.6 + 0.8 * o.vel) * lerp(1, this.shrink, 0.6), A = alpha * born * life;
      if (A < 0.01) continue;
      if (it.shape === 'light' || it.shape === 'dot') {
        g.globalAlpha = A;
        if (it.shape === 'light') {
          const R = (13 + 34 * flash) * k;
          g.drawImage(this.halo(mix(c0, [255, 255, 255], 0.25)), x - R, y - R, R * 2, R * 2);
        }
        g.fillStyle = css(mix(c0, [255, 255, 255], 0.35 + 0.6 * flash));
        g.beginPath(); g.arc(x, y, (2.4 + 2.6 * flash) * k, 0, TAU); g.fill();
      } else if (it.shape === 'ring') {
        g.strokeStyle = css(c0); g.lineWidth = 1.6 * k;
        for (let r = 0; r < 2; r++) {
          const age = rel - r * 0.35;
          if (age <= 0 || age > 6) continue;
          g.globalAlpha = alpha * Math.pow(1 - age / 6, 1.6);
          const R = (6 + 34 * Math.pow(age, 0.6)) * k;
          g.beginPath(); if (g.ellipse) g.ellipse(x, y, R, R * 0.3, 0, 0, TAU); g.stroke();
        }
      } else if (it.shape === 'dash') {
        g.globalAlpha = A; g.strokeStyle = css(c0); g.lineWidth = (1.4 + 1.6 * flash) * k; g.lineCap = 'round';
        const w = (10 + 26 * o.vel + 10 * flash) * k * (0.85 + 0.15 * Math.sin(t * 1.7 + i));
        g.beginPath(); g.moveTo(x - w / 2, y); g.lineTo(x + w / 2, y); g.stroke();
      } else if (it.shape === 'thread') {
        const end = Math.min(t, o.t + Math.max(0.05, o.d)), xa = Math.max(this.left - 10, x), xb = this.landX(end, far);
        if (xb < this.left - 10 || xa > this.left + this.vis + 10) continue;
        g.globalAlpha = alpha * (t <= o.t + o.d ? 1 : life); g.strokeStyle = css(c0); g.lineWidth = (1.2 + 2.4 * o.vel) * k; g.lineCap = 'round';
        g.beginPath(); g.moveTo(xa, y); g.lineTo(Math.max(xa + 0.1, xb), y); g.stroke();
      } else if (it.shapePath) {
        g.save();
        g.translate(x, y);
        const lively = it.shape === 'bird' ? 1 + 0.5 * Math.sin(t * 9 + i) * Math.min(1, flash + 0.25) : 1;
        if (it.shape === 'leaf' || it.fall || it.rise) g.rotate(Math.sin(rel * 1.1 + i) * 0.6 * Math.min(1, rel));
        const kk = k * (1 + 0.35 * flash);
        g.scale(kk, kk * lively);
        g.globalAlpha = A;
        g.fillStyle = css(c0);
        g.fill(it.shapePath);
        g.restore();
      }
    }
  }

  weather(g, it, t, alpha) {
    const n = clamp(Math.round(it.pn == null ? 120 : it.pn), 1, 600), col = this.tones(it.fill || [['#ffffff']], it, t)[0], size = this.num(it, 'size', t, 1);
    const seed = it.seed % 9973;
    if (it.kind === 'stars') {
      const b = it.band || [0, 480];
      g.fillStyle = css(col);
      for (let i = 0; i < n; i++) {
        const u = rand(seed + i * 1.91), v = rand(seed + i * 3.37), w = rand(seed + i * 5.13);
        const x = u * FW, y = lerp(b[0], b[1] == null ? 480 : b[1], Math.pow(v, 1.25));
        g.globalAlpha = alpha * (0.25 + 0.75 * w * w) * (0.72 + 0.28 * Math.sin(t * (0.6 + 1.6 * u) + i)) * (1 - 0.7 * v);
        g.beginPath(); g.arc(x, y, (0.6 + 1.5 * w * w * w) * size, 0, TAU); g.fill();
      }
      return;
    }
    const rain = it.kind === 'rain', wind = it.drift ? it.drift[0] : rain ? -60 : -12;
    g.strokeStyle = css(col); g.fillStyle = css(col); g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const u = rand(seed + i * 1.91), v = rand(seed + i * 3.37), w = rand(seed + i * 5.13);
      const v0 = rain ? 700 + 500 * w : 26 + 50 * w, fall = (v * (FH + 80) + t * v0) % (FH + 80), y = fall - 40;
      let x = u * (FW + 200) + wind * (fall / v0) + (rain ? 0 : 14 * Math.sin(t * (0.4 + w) + i));
      x = ((x % (FW + 100)) + FW + 100) % (FW + 100) - 50;
      g.globalAlpha = alpha * (rain ? 0.12 + 0.3 * w : 0.35 + 0.6 * w);
      if (rain) { const l = (12 + 22 * w) * size; g.lineWidth = 1 + w; g.beginPath(); g.moveTo(x, y); g.lineTo(x - (wind / v0) * l, y - l); g.stroke(); }
      else { g.beginPath(); g.arc(x, y, (1 + 2.6 * w * w) * size, 0, TAU); g.fill(); }
    }
  }

  mist(g, it, t, alpha) {
    const col = this.tones(it.fill || [['#ffffff']], it, t)[0], y = it.py + this.num(it, 'y', t, 0), h = it.ph;
    const gr = g.createLinearGradient(0, y - h / 2, 0, y + h / 2);
    gr.addColorStop(0, css(col, 0)); gr.addColorStop(0.5, css(col, 0.75)); gr.addColorStop(1, css(col, 0));
    g.fillStyle = gr;
    g.fillRect(0, y - h / 2, FW, h);
  }

  water(cv, g, it, t, alpha, W, H) {
    const y = it.py + this.num(it, 'y', t, 0), depth = FH - y;
    if (depth <= 0) return;
    if (it.fill && it.fill !== 'none') { g.fillStyle = this.paint(g, this.tones(it.fill, it, t), y, FH); g.fillRect(0, y, FW, depth + 200); }
    if (it.mirror > 0) {
      // Everything already drawn above the line, upside down below it, broken by small waves.
      const s = this.s, yp = this.oy + y * s, strips = Math.round(clamp((H - yp) / (3 * s), 1, 110)), hh = (H - yp) / strips, over = 14 * s;
      // One small copy of what is above the water; reading the canvas once per strip would be very slow.
      const cw = Math.max(2, Math.round(W / 2)), ch = Math.max(2, Math.round(yp / 2));
      if (!this.copy) this.copy = document.createElement('canvas');
      if (this.copy.width !== cw || this.copy.height !== ch) { this.copy.width = cw; this.copy.height = ch; }
      const cg = this.copy.getContext('2d');
      cg.clearRect(0, 0, cw, ch);
      if (yp > 1) cg.drawImage(cv, 0, 0, W, yp, 0, 0, cw, ch);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = alpha * clamp(it.mirror, 0, 1);
      for (let i = 0; i < strips && hh > 0.2 && yp > 1; i++) {
        const dy = yp + i * hh, sy = yp - (i + 1) * hh;
        if (sy < 0) break;
        const p = i / strips, wob = (Math.sin(i * 2.1 - t * 2.2) + 0.6 * Math.sin(i * 0.77 + t * 1.3)) * (0.8 + 9 * p) * s;
        g.save(); g.translate(0, dy + hh); g.scale(1, -1);
        g.drawImage(this.copy, 0, (sy / yp) * ch, cw, (hh / yp) * ch, wob - over, 0, W + 2 * over, hh + 0.6);
        g.restore();
      }
      g.setTransform(s, 0, 0, s, this.ox, this.oy);
    }
    const col = (this.tones(it.stroke, it, t) || [[255, 255, 255]])[0], n = it.many == null ? 90 : it.many, seed = it.seed % 9973;
    g.strokeStyle = css(col); g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const u = rand(seed + i * 1.91), v = rand(seed + i * 3.37), w = rand(seed + i * 5.13);
      const p = Math.pow(v, 1.4), yy = y + 4 + p * (depth - 6), len = (14 + 70 * w) * (0.4 + 1.3 * p);
      const x = (((u * (FW + 300) - t * (6 + 22 * p)) % (FW + 300)) + FW + 300) % (FW + 300) - 150;
      g.globalAlpha = alpha * (0.05 + 0.2 * w) * (0.5 + 0.5 * Math.sin(t * (0.5 + u) + i));
      g.lineWidth = 0.8 + 1.4 * p;
      g.beginPath(); g.moveTo(x - len / 2, yy); g.lineTo(x + len / 2, yy); g.stroke();
    }
  }
}

root.MelodyPicture = { Painter, measure };
if (typeof module !== 'undefined' && module.exports) module.exports = root.MelodyPicture;
})(typeof globalThis !== 'undefined' ? globalThis : this);
