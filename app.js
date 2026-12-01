// Trip Trap Träd — dra ut plankor ur Kottens torn.
// Balans i stället för tur: tyngdpunkten avgör om tornet står kvar. Inget kan förloras —
// faller tornet skrattar Kotten och reser det igen.
'use strict';

const cv = document.getElementById('c');
const ctx = cv.getContext('2d');
const live = document.getElementById('sr');

const COL = {
  sky1: '#bfe4f2', sky2: '#dff2e2',
  sun: '#ffe28a',
  hill1: '#8fc9a4', hill2: '#6fae8a',
  tree: '#3b7a52', tree2: '#2f6644',
  ground: '#7fb069', ground2: '#69a057', soil: '#8a6a44', soil2: '#755736',
  wood: ['#dda969', '#cf9455', '#e5b97c', '#c68a4c'],
  woodEdge: '#8a5a2c', woodLine: 'rgba(110,70,30,.35)', woodTop: 'rgba(255,240,210,.55)',
  paint: ['#7bcbb6', '#ef8064', '#ffd98a', '#8fb8e8'],
  ink: '#3a2a1a', cream: '#fdf6e6', star: '#f7c948', starDark: '#dfa616',
  leaf: '#4f8c4a', basket: '#c99a5e', basket2: '#a87c46', basketEdge: '#7d5a2f',
  bird: '#4f7fd0', bird2: '#3a63a8', beak: '#f0a04b'
};

const LAYERS = 6, COLS = 3, GOAL = 6;
const PAD = 3;

let W = 0, H = 0, DPR = 1;
const L = { cx: 0, ground: 0, bw: 90, bh: 50, kx: 0, ks: 140, bx: 0, by: 0, bwid: 0 };
const bg = { trees: [], tufts: [], mush: [], rocks: [] };

const G = {
  layers: [],
  basket: 0,
  stars: 0,
  tilt: 0,
  tiltT: 0,
  drag: null,
  flyers: [],
  falling: [],
  confetti: [],
  anim: null,          // {kind:'fall'|'build'|'win', t, dur}
  check: 0,            // sekunder kvar innan stabiliteten prövas
  hint: null,          // {l,c}
  hintT: 0,
  idle: 0,
  msg: '',
  msgT: 0,
  moodT: 0,
  wave: 0,
  t: 0,
  last: 0,
  pulls: 0
};

/* Skolappars kodsnutt: rapportera omgångar */
function skolStart() { try { window.skolappar?.event('round_start'); } catch (e) {} }
function skolKlar(pct) { try { window.skolappar?.event('round_done', Math.max(0, Math.min(100, Math.round(pct)))); } catch (e) {} }
function skolNiva(n) { try { window.skolappar?.event('level', Math.max(1, Math.min(50, Math.round(n)))); } catch (e) {} }

/* ---------------- små hjälpmedel ---------------- */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
function rr(x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function hash(n) { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

/* ---------------- ljud ---------------- */
let actx = null;
function audio() {
  if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { actx = null; } }
  if (actx && actx.state === 'suspended') actx.resume();
  return actx;
}
function tone(freq, dur, type, vol, delay, slideTo) {
  const a = audio(); if (!a) return;
  const t0 = a.currentTime + (delay || 0);
  const o = a.createOscillator(), g = a.createGain();
  o.type = type || 'sine';
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol || 0.06, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(a.destination);
  o.start(t0); o.stop(t0 + dur + 0.03);
}
const sfx = {
  pull: () => { tone(300, 0.10, 'triangle', 0.05, 0, 420); },
  snap: () => { tone(200, 0.08, 'sine', 0.04); },
  wood: () => { tone(160, 0.13, 'square', 0.035, 0, 120); tone(240, 0.08, 'triangle', 0.03, 0.02); },
  fall: () => {
    [300, 240, 190, 150, 120].forEach((f, i) => tone(f, 0.22, 'sawtooth', 0.035, i * 0.07, f * 0.7));
    tone(90, 0.5, 'sine', 0.05, 0.1);
  },
  build: () => { [392, 494, 587, 784].forEach((f, i) => tone(f, 0.13, 'triangle', 0.04, i * 0.09)); },
  star: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.18, 'sine', 0.05, i * 0.08)); },
  oops: () => { tone(320, 0.16, 'sine', 0.04); tone(260, 0.18, 'sine', 0.035, 0.14); }
};

let voice = null, speechOn = true;
function say(text) {
  /* rösten är en inspelad mp3-fil (Shipholm TTS) – saknas den är appen tyst */
  if (!text) return;
  if (window.__rost && window.__rost(text)) return;
}

/* ---------------- tornet ---------------- */
function newTower() {
  G.layers = [];
  for (let l = 0; l < LAYERS; l++) {
    const row = [];
    for (let c = 0; c < COLS; c++) {
      row.push({
        alive: true,
        wood: Math.floor(hash(l * 7 + c * 13 + G.pulls * 3) * COL.wood.length),
        paint: hash(l * 3 + c * 5 + G.pulls) > 0.62 ? Math.floor(hash(l + c * 9 + G.pulls * 2) * COL.paint.length) : -1
      });
    }
    G.layers.push(row);
  }
  G.tilt = 0; G.tiltT = 0; G.drag = null; G.hint = null; G.hintT = 0; G.idle = 0; G.check = 0;
}

function blockRect(l, c) {
  const w = L.bw - PAD * 2, h = L.bh - 3;
  return { x: L.cx + (c - 1) * L.bw - w / 2, y: L.ground - (l + 1) * L.bh + 1.5, w, h };
}

// Tyngdpunkten ovanför varje nivå måste ligga över nivåns plankor. Annars rasar tornet.
function stability() {
  let total = 0;
  for (let l = 0; l < LAYERS; l++) for (let c = 0; c < COLS; c++) if (G.layers[l][c].alive) total++;
  if (!total) return { ok: false, margin: -L.bw, level: 0, lean: 0, com: 0 };
  let worst = { ok: true, margin: L.bw, level: -1, lean: 0 };
  for (let lv = 0; lv < LAYERS; lv++) {
    // lasten ovanför nivån: nivån själv bär, den behöver ingen bärare
    let cnt = 0, sum = 0;
    for (let l = lv + 1; l < LAYERS; l++) {
      for (let c = 0; c < COLS; c++) if (G.layers[l][c].alive) { cnt++; sum += (c - 1) * L.bw; }
    }
    if (!cnt) continue;
    const com = sum / cnt;
    const alives = [];
    for (let c = 0; c < COLS; c++) if (G.layers[lv][c].alive) alives.push(c);
    if (!alives.length) return { ok: false, margin: -L.bw, level: lv, lean: 0, com };

    let inside = false, best = 1e9, dir = 1;
    for (const c of alives) {
      const a = (c - 1) * L.bw - L.bw / 2, b = (c - 1) * L.bw + L.bw / 2;
      if (com >= a && com <= b) { inside = true; }
      if (com < a && a - com < best) { best = a - com; dir = 1; }
      if (com > b && com - b < best) { best = com - b; dir = -1; }
    }
    const tol = L.bw * 0.16;
    const margin = inside ? L.bw * 0.5 : -best;
    const lo = (alives[0] - 1) * L.bw - L.bw / 2;
    const hi = (alives[alives.length - 1] - 1) * L.bw + L.bw / 2;
    const lean = (com - (lo + hi) / 2) / L.bw;
    if (margin < worst.margin) worst = { ok: margin >= -tol, margin, level: lv, lean, dir, com };
    if (margin < -tol) return { ok: false, margin, level: lv, lean, dir, com };
  }
  return worst;
}

function tryRemove(l, c, dx) {
  if (!G.layers[l] || !G.layers[l][c] || !G.layers[l][c].alive) return;
  const blk = G.layers[l][c];
  blk.alive = false;
  G.pulls++;
  const r = blockRect(l, c);
  G.flyers.push({
    x: r.x + dx, y: r.y, w: r.w, h: r.h, wood: blk.wood, paint: blk.paint,
    sx: r.x + dx, sy: r.y, t: 0, dur: 0.42, rot: dx * 0.0012, spin: dx * 0.0016
  });
  sfx.wood();
  G.check = 0.42;
  G.hint = null; G.idle = 0;
  const st = stability();
  G.tiltT = clamp(st.lean * 0.5, -0.14, 0.14);
}

function collapse() {
  if (G.anim) return;
  G.anim = { kind: 'fall', t: 0, dur: 2.15 };
  G.falling = [];
  for (let l = 0; l < LAYERS; l++) {
    for (let c = 0; c < COLS; c++) {
      if (!G.layers[l][c].alive) continue;
      const r = blockRect(l, c);
      G.layers[l][c].alive = false;
      G.falling.push({
        x: r.x, y: r.y, w: r.w, h: r.h, wood: G.layers[l][c].wood, paint: G.layers[l][c].paint,
        vx: (c - 1) * 130 + (Math.random() - 0.5) * 180 + (l - 2.5) * -24,
        vy: -120 - Math.random() * 210,
        rot: 0, vr: (Math.random() - 0.5) * 7
      });
    }
  }
  G.drag = null; G.check = 0;
  G.tiltT = 0; G.tilt = 0;
  G.wave = 1;
  G.msg = 'Oj!'; G.msgT = 1.6;
  sfx.fall();
  say('Oj! Där föll tornet. Vi bygger om det!');
}

function rebuild() {
  newTower();
  G.anim = { kind: 'build', t: 0, dur: 0.9 };
  sfx.build();
}

function winStar() {
  G.anim = { kind: 'win', t: 0, dur: 2.4 };
  G.stars++;
  skolKlar(G.basket / GOAL * 100);
  try { localStorage.setItem('triptrap-stjarnor', String(G.stars)); } catch (e) { }
  G.wave = 1;
  G.msg = 'En stjärna!'; G.msgT = 2.0;
  sfx.star();
  say('Bra jobbat! En stjärna!');
  for (let i = 0; i < 46; i++) {
    G.confetti.push({
      x: L.cx + (Math.random() - 0.5) * L.bw * 4,
      y: L.ground - L.bh * LAYERS * 0.9,
      vx: (Math.random() - 0.5) * 320, vy: -180 - Math.random() * 320,
      r: 3 + Math.random() * 5, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10,
      col: ['#f7c948', '#ef8064', '#7bcbb6', '#8fb8e8', '#fff6e6'][i % 5]
    });
  }
}

/* ---------------- layout ---------------- */
function layout() {
  W = window.innerWidth; H = window.innerHeight;
  DPR = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px'; cv.style.height = H + 'px';
  const portrait = H >= W;

  // plankorna är högre i porträtt: då fyller tornet höjden utan att bli bredare än skärmen
  const ratio = portrait ? 0.74 : 0.56;
  const bwW = (W * (portrait ? 0.50 : 0.36)) / COLS;
  const bwH = (H * 0.52) / LAYERS / ratio;
  L.bw = Math.min(bwW, bwH);
  L.bh = L.bw * ratio;
  L.cx = portrait ? W * 0.50 : W * 0.55;
  L.ground = H * 0.80;

  L.ks = Math.min(W * (portrait ? 0.24 : 0.26), H * 0.30);
  L.kx = portrait ? W * 0.14 : W * 0.15;
  L.bwid = Math.min(L.bw * 1.55, H * 0.15);
  L.by = L.ground;
  const towerR = L.cx + L.bw * 1.5, towerL = L.cx - L.bw * 1.5;
  const availR = W - 10 - towerR, availL = towerL - 10;
  if (availR > L.bwid * 0.8) {
    L.bwid = Math.min(L.bwid, availR - 12);
    L.bx = towerR + 12 + L.bwid / 2;
  } else if (availL > L.bwid * 0.8) {
    L.bwid = Math.min(L.bwid, availL - 12);
    L.bx = towerL - 12 - L.bwid / 2;
  } else {
    L.bwid = Math.min(L.bw * 1.2, W * 0.22);
    L.bx = W - L.bwid / 2 - 8;
  }

  bg.trees = [];
  for (let i = 0; i < 11; i++) {
    bg.trees.push({ x: hash(i * 3.3) * W, s: 0.55 + hash(i * 7.1) * 0.75, d: hash(i * 5.7) });
  }
  bg.tufts = [];
  for (let i = 0; i < 30; i++) {
    bg.tufts.push({ x: hash(i * 2.7 + 1) * W, y: L.ground + 4 + hash(i * 4.3) * (H - L.ground) * 0.9, s: 0.6 + hash(i) * 0.9 });
  }
  bg.mush = [
    { x: W * 0.06, y: L.ground + (H - L.ground) * 0.22 },
    { x: W * 0.93, y: L.ground + (H - L.ground) * 0.34 },
    { x: W * 0.72, y: L.ground + (H - L.ground) * 0.62 }
  ];
  G.tilt = G.tiltT = 0;
}

/* ---------------- ritning ---------------- */
function drawBg() {
  const g = ctx.createLinearGradient(0, 0, 0, L.ground);
  g.addColorStop(0, COL.sky1); g.addColorStop(1, COL.sky2);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, L.ground + 2);

  // sol
  ctx.fillStyle = COL.sun;
  ctx.globalAlpha = 0.85;
  ctx.beginPath(); ctx.arc(W * 0.84, H * 0.13, Math.min(W, H) * 0.055, 0, 7); ctx.fill();
  ctx.globalAlpha = 1;

  // kullar
  ctx.fillStyle = COL.hill1;
  ctx.beginPath();
  ctx.moveTo(0, L.ground);
  for (let x = 0; x <= W; x += 12) {
    ctx.lineTo(x, L.ground - H * 0.10 - Math.sin(x / W * 2.6 + 0.7) * H * 0.045);
  }
  ctx.lineTo(W, L.ground); ctx.closePath(); ctx.fill();

  // träd
  for (const t of bg.trees) {
    const th = H * 0.22 * t.s, tw = th * 0.62;
    const baseY = L.ground - H * 0.045;
    ctx.fillStyle = t.d > 0.5 ? COL.tree : COL.tree2;
    for (let k = 0; k < 3; k++) {
      const yy = baseY - th * (0.16 + k * 0.26), ww = tw * (0.95 - k * 0.2);
      ctx.beginPath();
      ctx.moveTo(t.x, yy - th * 0.42);
      ctx.lineTo(t.x + ww / 2, yy + th * 0.06);
      ctx.lineTo(t.x - ww / 2, yy + th * 0.06);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(t.x - tw * 0.05, baseY - th * 0.06, tw * 0.1, th * 0.14);
  }

  // mark
  const gg = ctx.createLinearGradient(0, L.ground, 0, H);
  gg.addColorStop(0, COL.ground); gg.addColorStop(1, COL.ground2);
  ctx.fillStyle = gg; ctx.fillRect(0, L.ground, W, H - L.ground);
  ctx.fillStyle = COL.soil;
  ctx.fillRect(0, L.ground - 5, W, 5);
  ctx.fillStyle = COL.soil2;
  ctx.fillRect(0, L.ground, W, 4);

  // gräs
  ctx.strokeStyle = '#5f9350'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (const t of bg.tufts) {
    ctx.beginPath();
    ctx.moveTo(t.x, t.y); ctx.lineTo(t.x - 4 * t.s, t.y - 9 * t.s);
    ctx.moveTo(t.x, t.y); ctx.lineTo(t.x + 4 * t.s, t.y - 10 * t.s);
    ctx.stroke();
  }
  // svampar
  for (const m of bg.mush) {
    const s = Math.min(W, H) * 0.018;
    ctx.fillStyle = '#fdf6e6';
    ctx.fillRect(m.x - s * 0.16, m.y - s * 0.55, s * 0.32, s * 0.55);
    ctx.fillStyle = '#e06a5e';
    ctx.beginPath(); ctx.ellipse(m.x, m.y - s * 0.55, s * 0.55, s * 0.42, 0, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#ffe9df';
    ctx.beginPath(); ctx.arc(m.x - s * 0.18, m.y - s * 0.68, s * 0.1, 0, 7); ctx.fill();
  }
}

function drawBlock(x, y, w, h, wood, paint, alpha) {
  ctx.globalAlpha = alpha === undefined ? 1 : alpha;
  // skugga
  ctx.fillStyle = 'rgba(60,40,20,.18)';
  rr(x + 2, y + h - 4, w, 6, 3); ctx.fill();
  // kropp
  ctx.fillStyle = COL.wood[wood % COL.wood.length];
  rr(x, y, w, h, Math.min(7, h * 0.28)); ctx.fill();
  // ovankant
  ctx.fillStyle = COL.woodTop;
  rr(x + 3, y + 2, w - 6, h * 0.24, 3); ctx.fill();
  // underkant
  ctx.fillStyle = 'rgba(120,80,40,.28)';
  rr(x + 3, y + h - h * 0.16 - 2, w - 6, h * 0.14, 3); ctx.fill();
  // ådror
  ctx.strokeStyle = COL.woodLine; ctx.lineWidth = Math.max(1, h * 0.035);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.16, y + h * 0.55);
  ctx.bezierCurveTo(x + w * 0.36, y + h * 0.42, x + w * 0.6, y + h * 0.68, x + w * 0.84, y + h * 0.5);
  ctx.stroke();
  // färgklick
  if (paint >= 0) {
    ctx.fillStyle = COL.paint[paint % COL.paint.length];
    ctx.beginPath();
    ctx.arc(x + w - h * 0.32, y + h * 0.5, Math.max(3, h * 0.13), 0, 7);
    ctx.fill();
  }
  // kant
  ctx.strokeStyle = 'rgba(120,80,40,.5)'; ctx.lineWidth = 1.5;
  rr(x, y, w, h, Math.min(7, h * 0.28)); ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawTower() {
  // skugga under tornet
  ctx.fillStyle = 'rgba(40,60,30,.18)';
  ctx.beginPath(); ctx.ellipse(L.cx, L.ground + 4, L.bw * 1.8, L.bh * 0.22, 0, 0, 7); ctx.fill();

  // stubbe/torv under tornet — tydligt att det är mark, inte en planka till
  ctx.fillStyle = 'rgba(40,60,30,.16)';
  ctx.beginPath(); ctx.ellipse(L.cx, L.ground + 6, L.bw * 2.1, L.bh * 0.16, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#6b4a2a';
  ctx.beginPath();
  ctx.ellipse(L.cx, L.ground + 2, L.bw * 2.0, L.bh * 0.20, 0, 0, 7);
  ctx.fill();
  ctx.fillStyle = '#7d5a34';
  ctx.beginPath();
  ctx.ellipse(L.cx, L.ground - 1, L.bw * 2.0, L.bh * 0.15, 0, 0, 7);
  ctx.fill();
  // mossa
  ctx.fillStyle = '#5f9350';
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.ellipse(L.cx + i * L.bw * 0.8, L.ground - L.bh * 0.16, L.bw * 0.22, L.bh * 0.06, 0, 0, 7);
    ctx.fill();
  }

  const reveal = G.anim && G.anim.kind === 'build'
    ? Math.floor(clamp(G.anim.t / G.anim.dur, 0, 1) * (LAYERS * COLS)) : LAYERS * COLS;

  ctx.save();
  ctx.translate(L.cx, L.ground);
  ctx.rotate(G.tilt);
  ctx.translate(-L.cx, -L.ground);

  for (let l = 0; l < LAYERS; l++) {
    for (let c = 0; c < COLS; c++) {
      const b = G.layers[l][c];
      if (!b.alive) continue;
      if (l * COLS + c >= reveal) continue;
      const r = blockRect(l, c);
      let dx = 0, rot = 0;
      if (G.drag && G.drag.l === l && G.drag.c === c) { dx = G.drag.dx; rot = dx * 0.0009; }
      ctx.save();
      ctx.translate(r.x + r.w / 2 + dx, r.y + r.h / 2);
      ctx.rotate(rot);
      drawBlock(-r.w / 2, -r.h / 2, r.w, r.h, b.wood, b.paint);
      if (G.hint && G.hint.l === l && G.hint.c === c) {
        const pulse = 0.5 + 0.5 * Math.sin(G.t * 6);
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.45 + 0.5 * pulse) + ')';
        ctx.lineWidth = 4 + pulse * 2;
        rr(-r.w / 2, -r.h / 2, r.w, r.h, Math.min(7, r.h * 0.28)); ctx.stroke();
      }
      ctx.restore();
    }
  }
  ctx.restore();
}

function drawBird() {
  // fågeln sitter på toppen och flaxar när tornet lutar
  let topY = L.ground - LAYERS * L.bh;
  const hUp = L.ground - topY;
  let bx = L.cx + Math.sin(G.tilt) * hUp;
  let by = L.ground - Math.cos(G.tilt) * hUp;
  let rot = G.tilt;
  if (G.anim && G.anim.kind === 'fall') {
    const t = clamp(G.anim.t / 0.7, 0, 1);
    by = lerp(topY, H * 0.16, t) + Math.sin(G.anim.t * 9) * 6;
    bx = L.cx + Math.sin(G.anim.t * 5) * W * 0.06;
    rot = Math.sin(G.anim.t * 8) * 0.25;
  } else if (G.anim && G.anim.kind === 'build') {
    const t = clamp(G.anim.t / G.anim.dur, 0, 1);
    by = lerp(H * 0.16, topY, t);
  }
  const s = Math.min(L.bw * 0.42, L.bh * 0.72);
  ctx.save();
  ctx.translate(bx, by - s * 0.5);
  ctx.rotate(rot * 0.8 + Math.sin(G.t * 2) * 0.04);
  // kropp
  ctx.fillStyle = COL.bird;
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.62, s * 0.5, 0, 0, 7); ctx.fill();
  // mage
  ctx.fillStyle = '#cfe0ff';
  ctx.beginPath(); ctx.ellipse(s * 0.05, s * 0.12, s * 0.34, s * 0.26, 0, 0, 7); ctx.fill();
  // vinge
  const flap = 0.4 + 0.6 * Math.abs(Math.sin(G.t * 7)) * (0.35 + Math.abs(G.tilt) * 6);
  ctx.fillStyle = COL.bird2;
  ctx.beginPath();
  ctx.moveTo(-s * 0.1, -s * 0.05);
  ctx.quadraticCurveTo(-s * 0.75, -s * 0.2 - flap * s * 0.5, -s * 0.72, s * 0.18);
  ctx.quadraticCurveTo(-s * 0.3, s * 0.22, -s * 0.05, s * 0.02);
  ctx.closePath(); ctx.fill();
  // huvud + öga + näbb
  ctx.fillStyle = COL.bird;
  ctx.beginPath(); ctx.arc(s * 0.45, -s * 0.32, s * 0.3, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(s * 0.54, -s * 0.38, s * 0.1, 0, 7); ctx.fill();
  ctx.fillStyle = COL.ink;
  ctx.beginPath(); ctx.arc(s * 0.57, -s * 0.38, s * 0.05, 0, 7); ctx.fill();
  ctx.fillStyle = COL.beak;
  ctx.beginPath();
  ctx.moveTo(s * 0.72, -s * 0.3); ctx.lineTo(s * 0.95, -s * 0.22); ctx.lineTo(s * 0.72, -s * 0.15);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

function drawBasket() {
  const w = L.bwid, h = w * 0.62, x = L.bx - w / 2, y = L.by - h;
  // pinnar i korgen: två varv om tre, så att sex plankor syns som sex
  const n = G.basket;
  for (let i = 0; i < n; i++) {
    const col = i % 3, row = Math.floor(i / 3);
    const px = x + w * (0.22 + col * 0.29) + row * w * 0.03;
    const py = y - w * 0.04 - row * w * 0.12;
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate((hash(i * 3.1) - 0.5) * 0.55);
    drawBlock(-w * 0.10, -w * 0.32, w * 0.2, w * 0.36, i % COL.wood.length, -1);
    ctx.restore();
  }
  // korg
  ctx.fillStyle = COL.basket;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w * 0.84, y + h);
  ctx.lineTo(x + w * 0.16, y + h);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = COL.basket2; ctx.lineWidth = Math.max(2, w * 0.035);
  for (let i = 1; i < 4; i++) {
    const yy = y + (h * i) / 4;
    ctx.beginPath(); ctx.moveTo(x + w * 0.04 + i * 1.5, yy); ctx.lineTo(x + w * 0.96 - i * 1.5, yy); ctx.stroke();
  }
  ctx.strokeStyle = COL.basketEdge; ctx.lineWidth = Math.max(3, w * 0.05);
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y); ctx.stroke();
  // antal
  const fs = Math.round(w * 0.30);
  ctx.font = 'bold ' + fs + 'px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.beginPath(); ctx.arc(L.bx, y + h * 0.58, fs * 0.78, 0, 7); ctx.fill();
  ctx.fillStyle = COL.ink;
  ctx.fillText(n + '/' + GOAL, L.bx, y + h * 0.58);
  ctx.textBaseline = 'alphabetic';
}

function drawKotten() {
  const bob = Math.sin(G.t * 2.2) * 3;
  const wave = G.wave > 0 ? Math.sin(G.t * 12) * 0.5 + 0.5 : 0.18 + 0.18 * Math.sin(G.t * 1.6);
  // skugga
  ctx.fillStyle = 'rgba(40,60,30,.16)';
  ctx.beginPath(); ctx.ellipse(L.kx, L.ground + 6, L.ks * 0.42, L.ks * 0.09, 0, 0, 7); ctx.fill();
  if (window.KOTTEN) KOTTEN.drawAtFeet(ctx, L.kx, L.ground + 4 + bob, L.ks, { wave: wave });
}

function drawBubble() {
  if (G.msgT <= 0 || !G.msg) return;
  const a = clamp(G.msgT * 1.6, 0, 1);
  const fs = Math.round(Math.min(W, H) * 0.042);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.font = 'bold ' + fs + 'px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const tw = ctx.measureText(G.msg).width;
  const bw = tw + fs * 1.3, bh = fs * 1.75;
  let bx = L.kx, by = L.ground - L.ks * 0.95 - bh * 0.6;
  bx = clamp(bx, bw / 2 + 6, W - bw / 2 - 6);
  by = clamp(by, bh / 2 + 6, H - bh);
  ctx.fillStyle = 'rgba(253,246,230,.96)';
  rr(bx - bw / 2, by - bh / 2, bw, bh, bh * 0.45); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(bx - fs * 0.22, by + bh / 2 - 2);
  ctx.lineTo(bx + fs * 0.28, by + bh / 2 - 2);
  ctx.lineTo(bx + fs * 0.02, by + bh / 2 + fs * 0.42);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = COL.ink;
  ctx.fillText(G.msg, bx, by + 1);
  ctx.restore();
  ctx.textBaseline = 'alphabetic';
}

function drawHud() {
  // stjärnor
  const fs = Math.round(Math.min(W, H) * 0.055);
  const pad = fs * 0.7;
  const pillW = fs * 3.2, pillH = fs * 1.9;
  const px = W - pillW - pad, py = pad;
  ctx.fillStyle = 'rgba(253,246,230,.88)';
  rr(px, py, pillW, pillH, pillH / 2); ctx.fill();
  drawStar(px + pillH * 0.52, py + pillH / 2, fs * 0.44, COL.star, COL.starDark);
  ctx.font = 'bold ' + Math.round(fs * 1.15) + 'px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillStyle = COL.ink;
  ctx.fillText(String(G.stars), px + pillH * 1.0, py + pillH / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

function drawStar(cx, cy, r, fill, edge) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + i * Math.PI / 5;
    const rr2 = i % 2 ? r * 0.45 : r;
    ctx.lineTo(cx + Math.cos(ang) * rr2, cy + Math.sin(ang) * rr2);
  }
  ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = edge; ctx.lineWidth = Math.max(1.5, r * 0.12); ctx.stroke();
}

function drawHintText() {
  if (G.anim || G.drag) return;
  if (G.pulls > 0 && G.hintT > 0) return;
  if (G.pulls > 2) return;
  const a = clamp(1.1 - G.pulls * 0.4, 0, 1);
  ctx.save();
  ctx.globalAlpha = a * (0.6 + 0.4 * Math.sin(G.t * 2.2));
  ctx.font = 'bold ' + Math.round(Math.min(W, H) * 0.037) + 'px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = COL.ink;
  ctx.fillText('Dra ut en planka', L.cx, L.ground + (H - L.ground) * 0.55);
  ctx.restore();
}

function update(dt) {
  G.t += dt;
  G.wave = Math.max(0, G.wave - dt * 0.8);
  G.msgT = Math.max(0, G.msgT - dt);

  if (G.check > 0) {
    G.check -= dt;
    if (G.check <= 0) {
      const st = stability();
      if (!st.ok) collapse();
      else { G.tiltT = clamp(st.lean * 0.5, -0.14, 0.14); }
    }
  }
  G.tilt = lerp(G.tilt, G.tiltT, Math.min(1, dt * 5));

  // plankor som flyger till korgen
  for (let i = G.flyers.length - 1; i >= 0; i--) {
    const f = G.flyers[i];
    f.t += dt;
    const p = clamp(f.t / f.dur, 0, 1);
    const e = 1 - Math.pow(1 - p, 3);
    const tx = L.bx - L.bwid * 0.15, ty = L.by - L.bwid * 0.5;
    f.x = lerp(f.sx, tx, e);
    f.y = lerp(f.sy, ty, e) - Math.sin(p * Math.PI) * L.bh * 1.9;
    if (p >= 1) {
      G.flyers.splice(i, 1);
      G.basket++;
      sfx.snap();
      if (G.basket >= GOAL && !G.anim) winStar();
      else if (G.basket >= GOAL && G.anim && G.anim.kind === 'fall') { /* tas om hand efter ombygget */ }
    }
  }

  // fallande plankor
  if (G.anim && G.anim.kind === 'fall') {
    G.anim.t += dt;
    for (const b of G.falling) {
      b.vy += 1500 * dt;
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.rot += b.vr * dt;
      const floor = H * 0.86 + Math.random() * 2;
      if (b.y + b.h > floor) {
        b.y = floor - b.h;
        b.vy *= -0.32; b.vx *= 0.72; b.vr *= 0.6;
        if (Math.abs(b.vy) < 40) { b.vy = 0; b.vx *= 0.9; b.vr *= 0.8; }
      }
    }
    if (G.anim.t > G.anim.dur) {
      G.falling = [];
      G.anim = null;
      G.basket = Math.min(GOAL, G.basket + 1);
      G.msg = 'En planka till!'; G.msgT = 1.5;
      if (G.basket >= GOAL) winStar(); else rebuild();
    }
  } else if (G.anim && G.anim.kind === 'build') {
    G.anim.t += dt;
    if (G.anim.t > G.anim.dur) { G.anim = null; G.msg = 'Så ja!'; G.msgT = 1.4; }
  } else if (G.anim && G.anim.kind === 'win') {
    G.anim.t += dt;
    if (G.anim.t > G.anim.dur) {
      G.anim = null;
      G.basket = 0;
      skolStart();
      rebuild();
    }
  }

  // konfetti
  for (const c of G.confetti) {
    c.vy += 520 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt;
  }
  G.confetti = G.confetti.filter(c => c.y < H + 40);

  // pekhjälp om barnet tvekar
  if (!G.anim && !G.drag) {
    G.idle += dt;
    if (G.idle > 7 && !G.hint) {
      const safe = safeBlocks();
      if (safe.length) {
        G.hint = safe[Math.floor(Math.random() * Math.min(safe.length, 4))];
        G.hintT = 3.2;
        G.wave = 1;
        G.msg = 'Ta den där!'; G.msgT = 2.2;
        say('Ta den där!');
      }
      G.idle = 0;
    }
  }
  if (G.hintT > 0) { G.hintT -= dt; if (G.hintT <= 0) G.hint = null; }
}

function safeBlocks() {
  const out = [];
  const saved = G.layers.map(row => row.map(b => b.alive));
  const w = L.bw * 0.04;
  for (let l = 0; l < LAYERS; l++) {
    for (let c = 0; c < COLS; c++) {
      if (!G.layers[l][c].alive) continue;
      G.layers[l][c].alive = false;
      const st = stability();
      G.layers[l][c].alive = true;
      if (st.ok) out.push({ l, c, margin: st.margin - l * w });
    }
  }
  for (let i = 0; i < LAYERS; i++) for (let j = 0; j < COLS; j++) G.layers[i][j].alive = saved[i][j];
  out.sort((a, b) => b.margin - a.margin);
  return out;
}

function draw() {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  drawBg();

  // plankor på väg till korgen ritas bakom tornet
  for (const f of G.flyers) {
    ctx.save();
    ctx.translate(f.x + f.w / 2, f.y + f.h / 2);
    ctx.rotate(f.rot + f.t * 3);
    drawBlock(-f.w / 2, -f.h / 2, f.w, f.h, f.wood, f.paint, 0.98);
    ctx.restore();
  }

  drawKotten();
  drawTower();
  drawBird();

  for (const b of G.falling) {
    ctx.save();
    ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
    ctx.rotate(b.rot);
    drawBlock(-b.w / 2, -b.h / 2, b.w, b.h, b.wood, b.paint);
    ctx.restore();
  }

  drawBasket();

  for (const c of G.confetti) {
    ctx.save();
    ctx.translate(c.x, c.y); ctx.rotate(c.rot);
    ctx.fillStyle = c.col;
    ctx.fillRect(-c.r / 2, -c.r / 2, c.r, c.r * 1.6);
    ctx.restore();
  }

  drawHud();
  drawBubble();
}

/* ---------------- inmatning ---------------- */
function pt(e) {
  const r = cv.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function toLocal(p) {
  const a = -G.tilt, dx = p.x - L.cx, dy = p.y - L.ground;
  return {
    x: L.cx + dx * Math.cos(a) - dy * Math.sin(a),
    y: L.ground + dx * Math.sin(a) + dy * Math.cos(a)
  };
}
function blockAt(p) {
  const q = toLocal(p);
  for (let l = LAYERS - 1; l >= 0; l--) {
    for (let c = 0; c < COLS; c++) {
      if (!G.layers[l][c].alive) continue;
      const r = blockRect(l, c);
      if (q.x >= r.x && q.x <= r.x + r.w && q.y >= r.y && q.y <= r.y + r.h) return { l, c };
    }
  }
  return null;
}

cv.addEventListener('pointerdown', (e) => {
  audio();
  if (G.anim) return;
  const p = pt(e);
  const hit = blockAt(p);
  if (hit) {
    G.drag = { l: hit.l, c: hit.c, dx: 0, startX: p.x, moved: false };
    G.idle = 0;
    sfx.pull();
    try { cv.setPointerCapture(e.pointerId); } catch (err) { }
  }
}, { passive: true });

cv.addEventListener('pointermove', (e) => {
  if (!G.drag) return;
  const p = pt(e);
  const dx = p.x - G.drag.startX;
  G.drag.dx = clamp(dx, -L.bw * 2.2, L.bw * 2.2);
  if (Math.abs(dx) > 6) G.drag.moved = true;
}, { passive: true });

function endDrag(e) {
  if (!G.drag) return;
  const d = G.drag; G.drag = null;
  if (Math.abs(d.dx) > L.bw * 0.30) tryRemove(d.l, d.c, d.dx);
  else if (Math.abs(d.dx) < L.bw * 0.08) {
    // ett litet tryck räcker också: plankan glider ut åt sidan. Ingen ska fastna på att dra.
    tryRemove(d.l, d.c, (d.c === 2 ? -1 : 1) * L.bw * 0.55);
  } else sfx.snap();
}
cv.addEventListener('pointerup', endDrag, { passive: true });
cv.addEventListener('pointercancel', endDrag, { passive: true });

/* ---------------- start ---------------- */
window.addEventListener('resize', () => { layout(); });
window.addEventListener('orientationchange', () => { setTimeout(layout, 120); });

const stored = (() => { try { return parseInt(localStorage.getItem('triptrap-stjarnor') || '0', 10) || 0; } catch (e) { return 0; } })();
G.stars = stored;
layout();
newTower();
/* kotten.js laddas med defer – rapportera först när den finns i sidan */
if (document.readyState === 'complete') skolStart();
else window.addEventListener('load', function () { skolStart(); });
G.msg = 'Dra ut en planka!'; G.msgT = 2.6;
setTimeout(() => { if (!G.pulls) say('Dra ut en planka!'); }, 700);

function frame(ts) {
  const now = ts / 1000;
  let dt = G.last ? now - G.last : 0;
  G.last = now;
  dt = Math.min(0.05, Math.max(0, dt));
  try { update(dt); draw(); } catch (err) { (window.__errs = window.__errs || []).push(String(err)); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => { });
}

/* ---------------- testkrok ---------------- */
window.__tt = {
  state: () => ({
    basket: G.basket, stars: G.stars, pulls: G.pulls, anim: G.anim && G.anim.kind,
    tilt: +G.tilt.toFixed(4), hint: G.hint, msg: G.msg, bw: L.bw, bh: L.bh,
    alive: G.layers.map(r => r.map(b => b.alive ? 1 : 0)),
    ok: stability().ok, errs: window.__errs || []
  }),
  geom: () => ({ cx: L.cx, ground: L.ground, bw: L.bw, bh: L.bh, bx: L.bx, by: L.by, w: W, h: H }),
  safe: () => safeBlocks(),
  pick: (l, c) => { const r = blockRect(l, c); return { x: r.x + r.w / 2, y: r.y + r.h / 2 }; },
  remove: (l, c) => tryRemove(l, c, L.bw * 0.6),
  drag: (l, c, dx) => {
    const r = blockRect(l, c);
    const p = { x: r.x + r.w / 2, y: r.y + r.h / 2 };
    cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: p.x, clientY: p.y, pointerId: 1, bubbles: true }));
    cv.dispatchEvent(new PointerEvent('pointermove', { clientX: p.x + dx, clientY: p.y, pointerId: 1, bubbles: true }));
    cv.dispatchEvent(new PointerEvent('pointerup', { clientX: p.x + dx, clientY: p.y, pointerId: 1, bubbles: true }));
    return !!G.drag;
  },
  rebuild: () => { G.anim = null; G.falling = []; G.basket = 0; newTower(); },
  step: (ms) => { const n = Math.round(ms / 16); for (let i = 0; i < n; i++) update(0.016); },
  layout: () => layout()
};