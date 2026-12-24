/* Ateliê — criado por Daniel Loquetti. Mesa digitalizadora para S Pen: pressão, mistura de tintas, camadas. */
(() => {
'use strict';
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const DPR = () => Math.min(devicePixelRatio || 1, 3);
const mkC = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/* ---------- cores ---------- */
const hex2rgb = h => { h = (h || '#000').replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join(''); const n = parseInt(h, 16) || 0; return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const rgb2hex = c => '#' + c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
const hsv2rgb = (h, s, v) => { const f = n => { const k = (n + h / 60) % 6; return (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))) * 255; }; return [f(5), f(3), f(1)]; };
const rgb2hsv = ([r, g, b]) => { r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0; if (d) h = (mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60; if (h < 0) h += 360; return [h, mx ? d / mx : 0, mx]; };
// mistura de tintas (Kubelka-Munk): azul + amarelo = verde, como tinta de verdade
const LIN = new Float32Array(256); for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }
const gam = c => 255 * (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055);
const KS = R => { R = R < .02 ? .02 : R; return (1 - R) * (1 - R) / (2 * R); };
const KR = k => 1 + k - Math.sqrt(k * k + 2 * k);
function mixKM(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b;
  const la = [LIN[a[0] | 0], LIN[a[1] | 0], LIN[a[2] | 0]], lb = [LIN[b[0] | 0], LIN[b[1] | 0], LIN[b[2] | 0]];
  const m = [0, 1, 2].map(i => KR(KS(la[i]) * (1 - t) + KS(lb[i]) * t)), l = [0, 1, 2].map(i => la[i] * (1 - t) + lb[i] * t);
  const Y = c => .2126 * c[0] + .7152 * c[1] + .0722 * c[2], ym = Y(m), yt = ym * .35 + Y(l) * .65, k = ym > 1e-5 ? yt / ym : 1;
  return m.map(v => gam(Math.min(1, v * k)));
}

/* ---------- ajustes salvos ---------- */
const ST = Object.assign({ tool: 'paint', b: { paint: 'nanquim', smudge: 'macio', erase: 'duro' }, sz: {}, op: {}, col: '#2b2440', recents: [], mine: [], stab: .3, curve: 1, fingerDraw: true, penSeen: false, penBtn: 'erase', sym: 'off', tol: 30, fillAll: true, right: false, shape: 'line', shapeFill: false }, (() => { try { return JSON.parse(localStorage.getItem('atelie-set') || '{}'); } catch (e) { return {}; } })());
const saveST = () => { try { localStorage.setItem('atelie-set', JSON.stringify(ST)); } catch (e) {} };

/* ---------- pincéis ---------- */
const BR = [
  { id: 'hb', n: 'Lápis HB', cat: 'Esboço', tip: 'grain', h: .9, size: 4, minS: .5, pop: 1, flow: .85, sp: .12 },
  { id: '6b', n: 'Lápis 6B', cat: 'Esboço', tip: 'grain', h: .55, size: 12, minS: .4, pop: 1, flow: .7, sp: .1 },
  { id: 'carvao', n: 'Carvão', cat: 'Esboço', tip: 'chalk', size: 20, minS: .45, pop: 1, flow: .75, sp: .1, rot: 1 },
  { id: 'nanquim', n: 'Nanquim', cat: 'Tinta', tip: 'round', h: 1, size: 8, minS: .12, flow: 1, sp: .05 },
  { id: 'gel', n: 'Caneta gel', cat: 'Tinta', tip: 'round', h: 1, size: 5, minS: .85, flow: 1, sp: .05 },
  { id: 'cali', n: 'Caligrafia', cat: 'Tinta', tip: 'round', h: 1, size: 20, minS: .3, flow: 1, sp: .03, asp: .22, ang: -.8 },
  { id: 'marc', n: 'Marcador', cat: 'Tinta', tip: 'round', h: .95, size: 26, minS: .9, flow: 1, sp: .04, asp: .45, ang: .5, op: .6 },
  { id: 'guache', n: 'Pincel redondo', cat: 'Pintura', tip: 'round', h: .7, size: 22, minS: .3, pop: 1, flow: .9, sp: .05 },
  { id: 'oleo', n: 'Tinta a óleo', cat: 'Pintura', tip: 'bristle', size: 30, minS: .5, flow: .95, sp: .05, kind: 'mix', mix: .62 },
  { id: 'aqua', n: 'Aquarela', cat: 'Pintura', tip: 'round', h: .12, size: 50, minS: .5, flow: .13, sp: .08, kind: 'wet', mix: .25, jit: .3 },
  { id: 'giz', n: 'Giz pastel', cat: 'Pintura', tip: 'chalk', size: 24, minS: .6, pop: 1, flow: .8, sp: .12, rot: 1 },
  { id: 'aero', n: 'Aerógrafo', cat: 'Efeitos', tip: 'round', h: 0, size: 90, minS: .6, pop: 1, flow: .06, sp: .05 },
  { id: 'spray', n: 'Spray', cat: 'Efeitos', tip: 'round', h: 1, size: 50, minS: .7, flow: 1, sp: .3, spray: 14 },
  { id: 'neon', n: 'Neon', cat: 'Efeitos', tip: 'round', h: 0, size: 36, minS: .6, flow: .3, sp: .06, glow: 1 },
  { id: 'estrela', n: 'Brilhos', cat: 'Efeitos', tip: 'star', size: 30, minS: .5, flow: .9, sp: 1.6, jit: .7, rot: 1 },
  { id: 'duro', n: 'Redondo duro', cat: 'Básico', tip: 'round', h: .97, size: 24, minS: 1, flow: 1, sp: .05 },
  { id: 'macio', n: 'Redondo macio', cat: 'Básico', tip: 'round', h: .1, size: 50, minS: 1, pop: 1, flow: .45, sp: .06 },
  { id: 'lapiscor', n: 'Lápis de cor', cat: 'Esboço', tip: 'grain', h: .75, size: 9, minS: .55, pop: 1, flow: .7, sp: .12 },
  { id: 'brushpen', n: 'Caneta pincel', cat: 'Tinta', tip: 'round', h: 1, size: 16, minS: .05, flow: 1, sp: .03 },
  { id: 'mtexto', n: 'Marca-texto', cat: 'Tinta', tip: 'round', h: .9, size: 30, minS: 1, flow: 1, sp: .04, asp: .3, ang: -.3, op: .4 },
  { id: 'seco', n: 'Pincel seco', cat: 'Pintura', tip: 'bristle', size: 34, minS: .5, pop: 1, flow: .55, sp: .06 },
  { id: 'nuvem', n: 'Nuvem', cat: 'Efeitos', tip: 'round', h: 0, size: 120, minS: .7, flow: .1, sp: .12, jit: .7 },
  { id: 'pontos', n: 'Pontilhismo', cat: 'Efeitos', tip: 'round', h: .95, size: 12, minS: .5, flow: .95, sp: 1.6, jit: .9 },
  { id: 'grama', n: 'Grama', cat: 'Efeitos', tip: 'blade', size: 44, minS: .5, flow: .9, sp: .35, jit: .4, rotJ: .35 }
];
const BRI = Object.fromEntries(BR.map(b => [b.id, b]));
const toolKey = () => ['paint', 'smudge', 'erase'].includes(ST.tool) ? ST.tool : 'paint';
const curB = () => BRI[ST.b[toolKey()]] || BRI.nanquim;
const tkOf = t => ['paint', 'smudge', 'erase'].includes(t) ? t : 'paint';
const getSize = () => ST.sz[toolKey() + ':' + curB().id] ?? curB().size;
const getOp = () => ST.op[toolKey() + ':' + curB().id] ?? (toolKey() === 'smudge' ? .7 : curB().op || 1);

/* pontas (formato do pincel) */
const TIPS = new Map();
function makeTip(t, h, v) {
  const S = 160, c = mkC(S, S), x = c.getContext('2d'), r = S / 2;
  if (t === 'bristle') { for (let i = 0; i < 55; i++) { const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r * .82, rr = r * (.08 + Math.random() * .12); x.globalAlpha = .35 + Math.random() * .6; x.fillStyle = '#fff'; x.beginPath(); x.arc(r + Math.cos(a) * d, r + Math.sin(a) * d, rr, 0, 7); x.fill(); } return c; }
  if (t === 'blade') { x.fillStyle = '#fff'; for (let i = 0; i < 6; i++) { const bx = r + (Math.random() - .5) * r * 1.1, tx = bx + (Math.random() - .5) * r * .9, ty = Math.random() * r * .7, w = 3 + Math.random() * 5; x.globalAlpha = .6 + Math.random() * .4; x.beginPath(); x.moveTo(bx - w, S); x.quadraticCurveTo(bx, r, tx, ty); x.quadraticCurveTo(bx + w * .4, r, bx + w, S); x.fill(); } return c; }
  if (t === 'star') { x.fillStyle = '#fff'; x.translate(r, r); x.beginPath(); for (let i = 0; i < 8; i++) { const rr = i % 2 ? r * .16 : r * .95, a = i * Math.PI / 4; x.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } x.fill(); const g = x.createRadialGradient(0, 0, 0, 0, 0, r * .45); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-r, -r, S, S); return c; }
  if (h >= .97) { x.fillStyle = '#fff'; x.beginPath(); x.arc(r, r, r - 1, 0, 7); x.fill(); }
  else { const g = x.createRadialGradient(r, r, 0, r, r, r); g.addColorStop(0, '#fff'); g.addColorStop(clamp(h, .01, .99), 'rgba(255,255,255,1)'); if (h < .5) g.addColorStop(Math.min(.99, h + (1 - h) * .5), 'rgba(255,255,255,.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, S, S); }
  if (t === 'grain' || t === 'chalk') {
    const d = x.getImageData(0, 0, S, S), a = d.data, k = t === 'chalk' ? .55 : .62;
    for (let i = 3; i < a.length; i += 4) { const n = Math.random(); a[i] = n < k ? a[i] * (t === 'chalk' ? .9 : 1) : a[i] * n * .25; }
    if (t === 'chalk') { const cx = x; cx.putImageData(d, 0, 0); cx.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 26; i++) { cx.globalAlpha = .5 + Math.random() * .5; cx.beginPath(); cx.arc(Math.random() * S, Math.random() * S, 3 + Math.random() * 12, 0, 7); cx.fill(); } return c; }
    x.putImageData(d, 0, 0);
  }
  return c;
}
let tipK = '';
const tipOf = b => { const n = b.tip === 'grain' || b.tip === 'chalk' || b.tip === 'bristle' ? 4 : 1, v = (Math.random() * n) | 0, k = b.id + v; if (!TIPS.has(k)) TIPS.set(k, makeTip(b.tip, b.h ?? .5, v)); tipK = k; return TIPS.get(k); };
const tintC = mkC(160, 160), tintX = tintC.getContext('2d');
const TINT = new Map();
function tinted(b, hex, dyn) {
  const m = tipOf(b);
  if (dyn) { tintX.globalCompositeOperation = 'copy'; tintX.drawImage(m, 0, 0); tintX.globalCompositeOperation = 'source-in'; tintX.fillStyle = hex; tintX.fillRect(0, 0, 160, 160); tintX.globalCompositeOperation = 'source-over'; return tintC; }
  const k = tipK + hex;
  let c = TINT.get(k); if (!c) { c = mkC(160, 160); const x = c.getContext('2d'); x.drawImage(m, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = hex; x.fillRect(0, 0, 160, 160); TINT.set(k, c); if (TINT.size > 120) TINT.delete(TINT.keys().next().value); }
  return c;
}
const pcurve = p => Math.pow(clamp(p, 0, 1), ST.curve);
function placeDab(ctx, b, x, y, p, hex, dyn, angBase, bb) {
  const pc = pcurve(p); let size = Sk ? Sk.size : getSize(); size *= b.minS != null ? b.minS + (1 - b.minS) * pc : 1;
  let a = b.flow * (b.pop ? .12 + .88 * pc : 1);
  if (b.jit) { size *= 1 + (Math.random() - .5) * b.jit; x += (Math.random() - .5) * size * b.jit * .6; y += (Math.random() - .5) * size * b.jit * .6; }
  const ang = b.rot ? Math.random() * 6.283 : b.rotJ ? (Math.random() - .5) * 2 * b.rotJ : b.ang || 0;
  for (const [sx, sy, flip] of symPts(x, y)) {
    if (b.spray) { const r = size / 2; for (let i = 0; i < b.spray; i++) { const t = Math.random() * 6.283, d = Math.sqrt(Math.random()) * r; drawTip(ctx, b, sx + Math.cos(t) * d, sy + Math.sin(t) * d, Math.max(1, size * .05 * (.5 + Math.random())), a * (.4 + Math.random() * .6), hex, dyn, 0); } }
    else drawTip(ctx, b, sx, sy, size, a, hex, dyn, flip ? -ang : ang);
    if (b.glow) drawTip(ctx, BRI.duro, sx, sy, size * .22, .9 * a / b.flow, '#ffffff', false, 0);
    if (bb) { const r = size * (b.spray ? .55 : .5) * (b.asp ? 1.1 : 1) + 3; if (sx - r < bb[0]) bb[0] = sx - r; if (sy - r < bb[1]) bb[1] = sy - r; if (sx + r > bb[2]) bb[2] = sx + r; if (sy + r > bb[3]) bb[3] = sy + r; }
  }
  return size;
}
function drawTip(ctx, b, x, y, size, a, hex, dyn, ang) {
  const r = size / 2; if (r < .25 || a <= 0) return; const tip = tinted(b, hex, dyn), asp = b.asp || 1;
  ctx.globalAlpha = clamp(a, 0, 1);
  if (ang) { ctx.translate(x, y); ctx.rotate(ang); ctx.drawImage(tip, -r, -r * asp, 2 * r, 2 * r * asp); ctx.setTransform(1, 0, 0, 1, 0, 0); }
  else ctx.drawImage(tip, x - r, y - r * asp, 2 * r, 2 * r * asp);
}

/* ---------- documento ---------- */
let D = null, Sk = null, view = { x: 0, y: 0, s: 1, r: 0 };
let sc, scx, tmp, tmpx, bc, bcx;
const cv = $('#cv'), cx = cv.getContext('2d');
const curL = () => D.layers[D.cur];
function newLayer(name) { const c = mkC(D.w, D.h); return { id: uid(), name: name || 'Camada ' + (D.layers.length + 1), c, x: c.getContext('2d'), op: 1, blend: 'source-over', vis: true, lock: false, dirty: true }; }
const maxLayers = () => clamp(Math.floor(170e6 / (D.w * D.h * 4)) - 3, 3, 24);
function symPts(x, y) {
  const W = D.w, H = D.h, m = ST.sym;
  if (m === 'v') return [[x, y], [W - x, y, 1]];
  if (m === 'q') return [[x, y], [W - x, y, 1], [x, H - y, 1], [W - x, H - y]];
  if (m === 'm6' || m === 'm8') { const n = m === 'm6' ? 6 : 8, o = []; for (let k = 0; k < n; k++) { const a = k * 2 * Math.PI / n, dx = x - W / 2, dy = y - H / 2; o.push([W / 2 + dx * Math.cos(a) - dy * Math.sin(a), H / 2 + dx * Math.sin(a) + dy * Math.cos(a)]); } return o; }
  return [[x, y]];
}

/* ---------- desfazer ---------- */
let UN = [], RE = [], unBytes = 0;
function pushUndo(e) { e.bytes = e.bytes || 0; UN.push(e); unBytes += e.bytes; RE.forEach(x => unBytes -= x.bytes || 0); RE = []; while (UN.length > 60 || (unBytes > 260e6 && UN.length > 1)) unBytes -= UN.shift().bytes || 0; undoUI(); }
function snapBefore(L) { bcx.globalCompositeOperation = 'copy'; bcx.globalAlpha = 1; bcx.drawImage(L.c, 0, 0); bcx.globalCompositeOperation = 'source-over'; }
function endPx(L, bb) {
  const x = clamp(Math.floor(bb[0]), 0, D.w), y = clamp(Math.floor(bb[1]), 0, D.h), w = clamp(Math.ceil(bb[2]), 0, D.w) - x, h = clamp(Math.ceil(bb[3]), 0, D.h) - y;
  L.dirty = true; L.thumbOld = true; touchDoc(); if (w <= 0 || h <= 0) return;
  const b = bcx.getImageData(x, y, w, h), a = L.x.getImageData(x, y, w, h);
  pushUndo({ L, x, y, b, a, bytes: w * h * 8 });
}
function applyPx(e, img) { e.L.x.putImageData(img, e.x, e.y); e.L.dirty = true; }
function undo() { const e = UN.pop(); if (!e) { toast('Nada para desfazer'); return; } RE.push(e); e.u ? e.u() : applyPx(e, e.b); after(); toast('↶ Desfeito'); }
function redo() { const e = RE.pop(); if (!e) { toast('Nada para refazer'); return; } UN.push(e); e.r ? e.r() : applyPx(e, e.a); after(); toast('↷ Refeito'); }
const after = () => { D.cur = clamp(D.cur, 0, D.layers.length - 1); touchDoc(); undoUI(); req(); if (pnlKind === 'lay') layersPanel(); };
function undoUI() { $('#bUndo').disabled = !UN.length; $('#bRedo').disabled = !RE.length; }

/* ---------- desenho na tela ---------- */
let need = false;
const req = () => { if (!need) { need = true; requestAnimationFrame(render); } };
let checker = null;
function render() {
  need = false; if (!D) return;
  const W = innerWidth, H = innerHeight, dpr = DPR();
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
  cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over'; cx.filter = 'none';
  cx.fillStyle = '#24232a'; cx.fillRect(0, 0, W, H);
  cx.translate(view.x, view.y); cx.rotate(view.r); cx.scale(view.s, view.s);
  cx.shadowColor = 'rgba(0,0,0,.5)'; cx.shadowBlur = 28 * view.s; cx.shadowOffsetY = 6 * view.s;
  if (!checker) { const c = mkC(32, 32), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 32, 32); x.fillStyle = '#e3e1e8'; x.fillRect(0, 0, 16, 16); x.fillRect(16, 16, 16, 16); checker = cx.createPattern(c, 'repeat'); }
  cx.fillStyle = D.bg && D.bgOn !== false ? D.bg : checker; cx.fillRect(0, 0, D.w, D.h); cx.shadowColor = 'transparent';
  cx.imageSmoothingEnabled = view.s < 2.5; cx.imageSmoothingQuality = 'high';
  D.layers.forEach((L, i) => {
    if (!L.vis) return; let src = L.c;
    if (Sk && Sk.mode === 'build' && (i === D.cur || eraseAllOn(Sk))) { tmpx.globalCompositeOperation = 'copy'; tmpx.globalAlpha = 1; tmpx.drawImage(L.c, 0, 0); commitStroke(tmpx, L); src = tmp; }
    cx.globalAlpha = L.op; cx.globalCompositeOperation = L.blend;
    if (i === D.cur && ADJ) cx.filter = ADJ.f;
    if (i === D.cur && TF) { cx.save(); tfApply(cx, TF); cx.drawImage(src, 0, 0); cx.restore(); }
    else cx.drawImage(src, 0, 0);
    cx.filter = 'none';
  });
  cx.globalAlpha = 1; cx.globalCompositeOperation = 'source-over';
  const lw = 1.5 / view.s;
  if (TF && TF.box) { cx.save(); tfApply(cx, TF); const [x0, y0, x1, y1] = TF.box; cx.setLineDash([8 / view.s / TF.s, 6 / view.s / TF.s]); cx.lineWidth = lw * 1.3 / TF.s; cx.strokeStyle = '#c084fc'; cx.strokeRect(x0, y0, x1 - x0, y1 - y0); cx.restore(); }
  drawGuides();
  if (ST.sym !== 'off') { cx.strokeStyle = 'rgba(192,132,252,.55)'; cx.lineWidth = lw; cx.setLineDash([10 / view.s, 8 / view.s]); cx.beginPath();
    if (ST.sym === 'v' || ST.sym === 'q') { cx.moveTo(D.w / 2, 0); cx.lineTo(D.w / 2, D.h); } if (ST.sym === 'q') { cx.moveTo(0, D.h / 2); cx.lineTo(D.w, D.h / 2); }
    if (ST.sym[0] === 'm') { const n = ST.sym === 'm6' ? 6 : 8, R = Math.hypot(D.w, D.h) / 2; for (let k = 0; k < n; k++) { const a = k * Math.PI * 2 / n - Math.PI / 2; cx.moveTo(D.w / 2, D.h / 2); cx.lineTo(D.w / 2 + Math.cos(a) * R, D.h / 2 + Math.sin(a) * R); } }
    cx.stroke(); cx.setLineDash([]); }
  if (Sk && Sk.kind === 'lasso' && Sk.path.length > 1) { cx.beginPath(); Sk.path.forEach(([x, y], i) => i ? cx.lineTo(x, y) : cx.moveTo(x, y)); cx.closePath(); cx.fillStyle = 'rgba(192,132,252,.15)'; cx.fill(); cx.lineWidth = 2 / view.s; cx.setLineDash([7 / view.s, 5 / view.s]); cx.strokeStyle = '#7c3aed'; cx.stroke(); cx.strokeStyle = '#fff'; cx.lineDashOffset = 7 / view.s; cx.stroke(); cx.setLineDash([]); cx.lineDashOffset = 0; }
  if (pick) { cx.setTransform(dpr, 0, 0, dpr, 0, 0); const { sx, sy, col } = pick; cx.lineWidth = 12; cx.strokeStyle = col; cx.beginPath(); cx.arc(sx, sy - 70, 36, 0, 7); cx.stroke(); cx.lineWidth = 2; cx.strokeStyle = '#fff'; cx.beginPath(); cx.arc(sx, sy - 70, 42, 0, 7); cx.stroke(); cx.beginPath(); cx.arc(sx, sy - 70, 30, 0, 7); cx.stroke(); }
}
function commitStroke(ctx, L) {
  ctx.globalAlpha = Sk.op; ctx.globalCompositeOperation = Sk.tool === 'erase' ? 'destination-out' : L.lock ? 'source-atop' : 'source-over';
  ctx.drawImage(sc, 0, 0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function fitView() { const W = innerWidth, H = innerHeight, top = 60, bot = ($('#dock').offsetHeight || 120) + 12; const s = Math.min((W - 70) / D.w, (H - top - bot - 12) / D.h); view = { s, r: 0, x: (W - D.w * s) / 2 + 18, y: top + (H - top - bot - D.h * s) / 2 }; req(); }
function toDoc(sx, sy) { const dx = sx - view.x, dy = sy - view.y, c = Math.cos(-view.r), s = Math.sin(-view.r); return [(dx * c - dy * s) / view.s, (dx * s + dy * c) / view.s]; }
addEventListener('resize', () => req());

/* ---------- traço ---------- */
function beginStroke(e, tool, x, y, p) {
  const L = curL(); if (!L.vis && !(tool === 'erase' && ST.eraseAll !== false)) { toast('Essa camada está escondida 👁️'); return false; }
  const b = BRI[ST.b[tkOf(tool)]] || BRI.nanquim, kind = tool === 'smudge' ? 'smudge' : tool === 'paint' ? (b.kind || 'build') : ['shape', 'grad', 'lasso'].includes(tool) ? tool : 'build';
  let clip = null; if (D.rul && D.rul.on && !['shape', 'grad', 'lasso'].includes(kind)) { clip = rulSide(x, y); [x, y] = clampSide(clip, x, y); }
  snapBefore(L);
  Sk = { t0: e.timeStamp, tool, b, pid: e.pointerId, ptype: e.pointerType, mode: kind === 'lasso' ? 'lasso' : ['build', 'shape', 'grad'].includes(kind) ? 'build' : 'direct', kind, path: [[x, y]], x, y, p, lx: x, ly: y, lp: p, acc: 0, sx: x, sy: y, t: e.timeStamp, vp: .7,
    op: getOpFor(tool, b), size: getSizeFor(tool, b), hex: ST.col, carga: hex2rgb(ST.col), bb: [1e9, 1e9, -1e9, -1e9], n: 0, x0: x, y0: y };
  if (clip) Sk.clip = clip;
  if (Sk.mode === 'build') { scx.setTransform(1, 0, 0, 1, 0, 0); scx.globalAlpha = 1; scx.globalCompositeOperation = 'source-over'; scx.clearRect(0, 0, D.w, D.h); }
  if (kind === 'smudge') { const r = Math.ceil(Sk.size / 2) + 2, d = 2 * r; Sk.ss = mkC(d, d); Sk.ssx = Sk.ss.getContext('2d'); Sk.sm = mkC(d, d); Sk.smx = Sk.sm.getContext('2d'); Sk.sr = r; Sk.ssx.drawImage(L.c, x - r, y - r, d, d, 0, 0, d, d); }
  if (!['shape', 'grad', 'lasso'].includes(kind)) dabAt(x, y, p);
  return true;
}
const getSizeFor = (tool, b) => ST.sz[tkOf(tool) + ':' + b.id] ?? b.size;
const getOpFor = (tool, b) => ST.op[tkOf(tool) + ':' + b.id] ?? (tool === 'smudge' ? .7 : b.op || 1);
function sample(L, x, y) { const ix = clamp(x | 0, 1, D.w - 2), iy = clamp(y | 0, 1, D.h - 2); const d = L.x.getImageData(ix - 1, iy - 1, 3, 3).data; let r = 0, g = 0, bl = 0, a = 0; for (let i = 0; i < 36; i += 4) { const w = d[i + 3]; r += d[i] * w; g += d[i + 1] * w; bl += d[i + 2] * w; a += w; } return a < 120 ? null : [r / a, g / a, bl / a, a / 9 / 255]; }
function dabAt(x, y, p) { const k = Sk; if (!k.clip) return dabAt0(x, y, p); const c = k.kind === 'build' ? scx : curL().x; c.save(); clipHalf(c, k.clip); dabAt0(x, y, p); c.restore(); }
function dabAt0(x, y, p) {
  const k = Sk, b = k.b, L = curL(); k.n++;
  if (k.kind === 'build') { placeDab(scx, b, x, y, p, k.hex, false, 0, k.bb); return; }
  const ctx = L.x; ctx.globalCompositeOperation = L.lock ? 'source-atop' : 'source-over';
  if (k.kind === 'mix' || k.kind === 'wet') {
    if (k.n % 2 === 1) { const s = sample(L, x, y); if (s) k.carga = mixKM(k.carga, s, b.mix * s[3]); k.carga = mixKM(k.carga, hex2rgb(k.hex), k.kind === 'wet' ? .1 : .06); }
    const sv = b.flow; b.flow = sv * k.op; placeDab(ctx, b, x, y, p, rgb2hex(k.carga), true, 0, k.bb); b.flow = sv;
  } else if (k.kind === 'smudge') {
    const r = k.sr, d = 2 * r, pc = pcurve(p);
    k.smx.globalCompositeOperation = 'copy'; k.smx.globalAlpha = 1; k.smx.drawImage(k.ss, 0, 0); k.smx.globalCompositeOperation = 'destination-in'; k.smx.drawImage(tipOf(b), 0, 0, d, d); k.smx.globalCompositeOperation = 'source-over';
    for (const [sx, sy] of symPts(x, y)) { ctx.globalAlpha = k.op * (.3 + .7 * pc); ctx.drawImage(k.sm, sx - r, sy - r); const bb = k.bb; bb[0] = Math.min(bb[0], sx - r); bb[1] = Math.min(bb[1], sy - r); bb[2] = Math.max(bb[2], sx + r); bb[3] = Math.max(bb[3], sy + r); }
    k.ssx.globalAlpha = .22; k.ssx.drawImage(L.c, x - r, y - r, d, d, 0, 0, d, d); k.ssx.globalAlpha = 1;
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
}
function strokeTo(x, y, p, t) {
  const k = Sk; if (k.kind === 'shape') { k.x = x; k.y = y; drawShape(); return; }
  if (k.kind === 'grad') { k.x = x; k.y = y; drawGrad(); return; }
  if (k.straight) { k.ex = x; k.ey = y; redrawStraight(); return; }
  if (k.kind === 'lasso') { const l = k.path[k.path.length - 1]; if (Math.hypot(x - l[0], y - l[1]) * view.s > 3) k.path.push([x, y]); req(); return; }
  k.rx = x; k.ry = y; const s = ST.stab; k.sx += (x - k.sx) * (1 - s * .92); k.sy += (y - k.sy) * (1 - s * .92); x = k.sx; y = k.sy;
  const dx = x - k.lx, dy = y - k.ly, dist = Math.hypot(dx, dy); if (dist < .01) return;
  const b = k.b, step = Math.max(.35, k.size * (b.minS != null ? b.minS + (1 - b.minS) * pcurve(Math.min(p, k.lp)) : 1) * b.sp);
  let need = step - k.acc;
  while (need <= dist) { const f = need / dist; dabAt(k.lx + dx * f, k.ly + dy * f, k.lp + (p - k.lp) * f); need += step; }
  k.acc = dist - (need - step); k.lx = x; k.ly = y; k.lp = p;
}
function drawShape() {
  const k = Sk; scx.setTransform(1, 0, 0, 1, 0, 0); scx.clearRect(0, 0, D.w, D.h); scx.globalAlpha = 1;
  scx.strokeStyle = scx.fillStyle = k.hex; scx.lineWidth = Math.max(1, k.size * .6); scx.lineCap = scx.lineJoin = 'round';
  let { x0, y0, x, y } = k; [x0, y0] = snapGrid(x0, y0);
  if (ST.shape === 'line') { [x, y] = snapAngle(x0, y0, x, y); if (gridSize()) { if (Math.abs(y - y0) < .5) x = snapGrid(x, y)[0]; else if (Math.abs(x - x0) < .5) y = snapGrid(x, y)[1]; else if (ST.snapAng === false) [x, y] = snapGrid(x, y); } } else [x, y] = snapGrid(x, y);
  hud(null, ST.shape === 'line' ? `${degOf(x0, y0, x, y)}° · ${Math.round(Math.hypot(x - x0, y - y0))} px` : `${Math.round(Math.abs(x - x0))} × ${Math.round(Math.abs(y - y0))}`); scx.beginPath();
  for (const [[ax, ay], [bx, by]] of symPts(x0, y0).map((a, i) => [a, symPts(x, y)[i]])) {
    if (ST.shape === 'line') { scx.moveTo(ax, ay); scx.lineTo(bx, by); }
    else if (ST.shape === 'rect') { scx.rect(Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)); }
    else { scx.moveTo(Math.max(ax, bx), (ay + by) / 2); scx.ellipse((ax + bx) / 2, (ay + by) / 2, Math.abs(bx - ax) / 2, Math.abs(by - ay) / 2, 0, 0, 7); }
  }
  ST.shapeFill && ST.shape !== 'line' ? scx.fill() : scx.stroke();
  const pts = symPts(x0, y0).concat(symPts(x, y)), m = k.size + 4; k.bb = [Math.min(...pts.map(q => q[0])) - m, Math.min(...pts.map(q => q[1])) - m, Math.max(...pts.map(q => q[0])) + m, Math.max(...pts.map(q => q[1])) + m];
  req();
}
function endStroke(cancel) {
  const k = Sk; if (!k) return; const L = curL(); clearTimeout(k.holdT);
  if (cancel) { L.x.globalCompositeOperation = 'copy'; L.x.drawImage(bc, 0, 0); L.x.globalCompositeOperation = 'source-over'; Sk = null; req(); return; }
  if (k.kind === 'lasso') { Sk = null; finishLasso(k); req(); return; }
  if (!['shape', 'grad'].includes(k.kind) && !k.straight && k.rx != null) for (let i = 0; i < 8 && Math.hypot(k.rx - k.lx, k.ry - k.ly) > .8; i++) strokeTo(k.rx, k.ry, k.lp);
  if (eraseAllOn(k)) { Sk = k; const ls = D.layers.filter(z => z.vis), x = clamp(Math.floor(k.bb[0]), 0, D.w), y = clamp(Math.floor(k.bb[1]), 0, D.h), w = clamp(Math.ceil(k.bb[2]), 0, D.w) - x, h = clamp(Math.ceil(k.bb[3]), 0, D.h) - y;
    Sk = null; if (w <= 0 || h <= 0) { req(); return; }
    const ent = ls.map(Lz => { const b = Lz.x.getImageData(x, y, w, h); Sk = k; commitStroke(Lz.x, Lz); Sk = null; Lz.dirty = true; return { Lz, b, a: Lz.x.getImageData(x, y, w, h) }; });
    pushUndo({ u: () => ent.forEach(e => { e.Lz.x.putImageData(e.b, x, y); e.Lz.dirty = true; }), r: () => ent.forEach(e => { e.Lz.x.putImageData(e.a, x, y); e.Lz.dirty = true; }), bytes: w * h * 8 * ent.length }); touchDoc(); req(); return; }
  if (k.mode === 'build') commitStroke(L.x, L);
  Sk = null; endPx(L, k.bb); if (k.tool === 'paint' || k.tool === 'shape') addRecent(k.hex); req();
}

/* ---------- balde e conta-gotas ---------- */
function composite(ctx, withBg) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'copy'; ctx.globalAlpha = 1; if (withBg && D.bg && D.bgOn !== false) { ctx.fillStyle = D.bg; ctx.fillRect(0, 0, D.w, D.h); ctx.globalCompositeOperation = 'source-over'; } else ctx.clearRect(0, 0, D.w, D.h); ctx.globalCompositeOperation = 'source-over'; for (const L of D.layers) if (L.vis) { ctx.globalAlpha = L.op; ctx.globalCompositeOperation = L.blend; ctx.drawImage(L.c, 0, 0); } ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
function fillAt(px, py) {
  px |= 0; py |= 0; if (px < 0 || py < 0 || px >= D.w || py >= D.h) return; const L = curL(); if (!L.vis) { toast('Essa camada está escondida 👁️'); return; }
  const W = D.w, H = D.h;
  if (ST.fillAll) composite(tmpx, false); else { tmpx.globalCompositeOperation = 'copy'; tmpx.drawImage(L.c, 0, 0); tmpx.globalCompositeOperation = 'source-over'; }
  const img = tmpx.getImageData(0, 0, W, H), d = img.data, i0 = (py * W + px) * 4, t = [d[i0], d[i0 + 1], d[i0 + 2], d[i0 + 3]], tol = ST.tol * 2.55;
  const same = i => Math.abs(d[i] - t[0]) <= tol && Math.abs(d[i + 1] - t[1]) <= tol && Math.abs(d[i + 2] - t[2]) <= tol && Math.abs(d[i + 3] - t[3]) <= tol;
  const M = new Uint8Array(W * H), st = [px, py]; let x0 = px, x1 = px, y0 = py, y1 = py, cnt = 0;
  while (st.length) { let y = st.pop(), x = st.pop(); let l = x; while (l >= 0 && !M[y * W + l] && same((y * W + l) * 4)) l--; l++; let r = x; while (r < W && !M[y * W + r] && same((y * W + r) * 4)) r++; r--;
    if (l > r) continue; for (let i = l; i <= r; i++) M[y * W + i] = 1; cnt += r - l + 1; if (l < x0) x0 = l; if (r > x1) x1 = r; if (y < y0) y0 = y; if (y > y1) y1 = y;
    for (const ny of [y - 1, y + 1]) { if (ny < 0 || ny >= H) continue; let i = l; while (i <= r) { while (i <= r && (M[ny * W + i] || !same((ny * W + i) * 4))) i++; if (i > r) break; st.push(i, ny); while (i <= r && !M[ny * W + i] && same((ny * W + i) * 4)) i++; } } }
  if (cnt > W * H * .995 && t[3] > 0 && ST.fillAll) { /* tela inteira, tudo bem */ }
  // engorda 2px para não ficar borda branca entre a linha e a cor
  for (let pass = 0; pass < 2; pass++) { x0 = Math.max(0, x0 - 1); y0 = Math.max(0, y0 - 1); x1 = Math.min(W - 1, x1 + 1); y1 = Math.min(H - 1, y1 + 1); const N = M.slice(); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (M[i]) continue; if ((x > 0 && M[i - 1]) || (x < W - 1 && M[i + 1]) || (y > 0 && M[i - W]) || (y < H - 1 && M[i + W])) N[i] = 1; } M.set(N); }
  const [r, g, b] = hex2rgb(ST.col), w = x1 - x0 + 1, h = y1 - y0 + 1, out = new ImageData(w, h), o = out.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (M[(y + y0) * W + x + x0]) { const j = (y * w + x) * 4; o[j] = r; o[j + 1] = g; o[j + 2] = b; o[j + 3] = 255; }
  snapBefore(L); tmpx.clearRect(0, 0, W, H); tmpx.putImageData(out, x0, y0);
  L.x.globalCompositeOperation = L.lock ? 'source-atop' : 'source-over'; L.x.drawImage(tmp, 0, 0); L.x.globalCompositeOperation = 'source-over';
  endPx(L, [x0, y0, x1 + 1, y1 + 1]); addRecent(ST.col); req();
}
let pick = null;
function pickAt(sx, sy) { const [x, y] = toDoc(sx, sy); if (x < 0 || y < 0 || x >= D.w || y >= D.h) return; composite(tmpx, true); const d = tmpx.getImageData(x | 0, y | 0, 1, 1).data; const col = d[3] < 10 ? (D.bg || '#ffffff') : rgb2hex([d[0], d[1], d[2]]); pick = { sx, sy, col }; setColor(col, true); req(); }

/* ---------- toque, caneta e gestos ---------- */
const P = new Map(), TT = new Map(); let G = null, panOne = null, tapInfo = null, pickMode = false, spaceDown = false;
const pt = e => ({ x: e.clientX, y: e.clientY });
function gStart() {
  const ps = [...P.values()]; if (TF) { tfGestureStart(ps); return; }
  if (ps.length >= 2) { const [a, b] = ps, c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; G = { c, d: Math.hypot(b.x - a.x, b.y - a.y) || 1, a: Math.atan2(b.y - a.y, b.x - a.x), v: { ...view }, dc: toDoc(c.x, c.y) }; }
  else if (ps.length === 1) G = { one: ps[0], v: { ...view } };
}
function gMove() {
  if (TF) { tfGestureMove([...P.values()]); return; }
  const ps = [...P.values()]; if (!G) return;
  if (G.one && ps.length === 1) { view.x = G.v.x + ps[0].x - G.one.x; view.y = G.v.y + ps[0].y - G.one.y; req(); return; }
  if (ps.length < 2 || G.one) return; const [a, b] = ps, c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const s = clamp(G.v.s * Math.hypot(b.x - a.x, b.y - a.y) / G.d, .03, 40); let r = G.v.r + Math.atan2(b.y - a.y, b.x - a.x) - G.a;
  const q = Math.PI / 2, rs = Math.round(r / q) * q; if (Math.abs(r - rs) < .07) r = rs;
  const [dx, dy] = [G.dc[0] * s, G.dc[1] * s]; view = { s, r, x: c.x - (dx * Math.cos(r) - dy * Math.sin(r)), y: c.y - (dx * Math.sin(r) + dy * Math.cos(r)) }; zoomHud(); req();
}
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('pointerdown', e => {
  if (!D) return; e.preventDefault(); if (pnlKind) { closePnl(); return; }
  try { cv.setPointerCapture(e.pointerId); } catch (x) {}
  if (e.pointerType === 'pen' && !ST.penSeen) { ST.penSeen = true; ST.fingerDraw = false; saveST(); toast('✍️ Caneta detectada! Agora o dedo só move e dá zoom'); }
  const p0 = pt(e);
  if (e.pointerType === 'touch') {
    TT.set(e.pointerId, p0);
    if (!tapInfo || TT.size === 1) tapInfo = { t: e.timeStamp, max: TT.size, moved: false, start: new Map([[e.pointerId, p0]]) }; else { tapInfo.max = Math.max(tapInfo.max, TT.size); tapInfo.start.set(e.pointerId, p0); }
    if (rulDrag && TT.size === 2) { const ps = [...TT.values()]; rulDrag.rot = { a0: Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x), ra: RUL().a }; return; }
    if (TT.size === 1 && !TF && !ADJ && nearRuler(p0.x, p0.y)) { rulDrag = { id: e.pointerId, d0: toDoc(p0.x, p0.y), x0: RUL().x, y0: RUL().y }; return; }
    if (TT.size >= 2) { if (Sk && Sk.ptype === 'touch') { if (Sk.pick) Sk = null; else endStroke(e.timeStamp - Sk.t0 < 450); } pick = null; P.clear(); TT.forEach((v, k) => P.set(k, v)); gStart(); return; }
    if (TF || ADJ || !ST.fingerDraw) { P.set(e.pointerId, p0); gStart(); return; }
  }
  if (e.pointerType === 'mouse' && (e.button === 1 || spaceDown)) { P.set(e.pointerId, p0); gStart(); return; }
  if (TF) { P.set(e.pointerId, p0); gStart(); return; }
  if (ADJ) return;
  let tool = ST.tool;
  if (e.pointerType === 'pen' && (e.buttons & 2 || e.button === 2 || e.button === 5 || e.buttons & 32)) { if (ST.penBtn === 'pick') tool = 'pick'; else if (ST.penBtn === 'erase') tool = 'erase'; }
  if (pickMode) tool = 'pick';
  const [x, y] = toDoc(p0.x, p0.y), pr = e.pointerType === 'pen' ? (e.pressure || .5) : .7;
  if (tool === 'pick') { Sk = { pick: true, pid: e.pointerId, ptype: e.pointerType }; pickAt(p0.x, p0.y); return; }
  if (tool === 'fill') { fillAt(x, y); return; }
  if (tool === 'text') { if (x >= 0 && y >= 0 && x < D.w && y < D.h) textDialog(x, y); return; }
  if (beginStroke(e, tool, x, y, pr)) req();
}, { passive: false });
cv.addEventListener('pointermove', e => {
  if (!D) return;
  if (TT.has(e.pointerId)) TT.set(e.pointerId, pt(e));
  if (rulDrag && TT.has(e.pointerId)) { const R = RUL();
    if (rulDrag.rot && TT.size >= 2) { const ps = [...TT.values()]; let a = rulDrag.rot.ra + Math.atan2(ps[1].y - ps[0].y, ps[1].x - ps[0].x) - rulDrag.rot.a0; const st = Math.PI / 12, sa = Math.round(a / st) * st; if (Math.abs(a - sa) < .06) a = sa; R.a = a; hud(null, `📏 ${degOf(0, 0, Math.cos(a), Math.sin(a)) % 180}°`); }
    else if (e.pointerId === rulDrag.id) { const d = toDoc(e.clientX, e.clientY); R.x = rulDrag.x0 + d[0] - rulDrag.d0[0]; R.y = rulDrag.y0 + d[1] - rulDrag.d0[1]; }
    req(); return; }
  if (P.has(e.pointerId)) { const p = pt(e); P.set(e.pointerId, p); if (tapInfo) { const s = tapInfo.start.get(e.pointerId); if (s && Math.hypot(p.x - s.x, p.y - s.y) > 12) tapInfo.moved = true; } gMove(); return; }
  if (!Sk || Sk.pid !== e.pointerId) return;
  if (Sk.pick) { pickAt(e.clientX, e.clientY); return; }
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of (evs.length ? evs : [e])) {
    let [x, y] = toDoc(ev.clientX, ev.clientY), pr; if (Sk.clip) [x, y] = clampSide(Sk.clip, x, y);
    if (ev.pointerType === 'pen') pr = ev.pressure || .5;
    else { const dt = Math.max(1, ev.timeStamp - Sk.t), v = Math.hypot(x - Sk.x, y - Sk.y) * view.s / dt; Sk.vp = Sk.vp * .8 + clamp(1.1 - v * .35, .3, 1) * .2; pr = Sk.vp; Sk.t = ev.timeStamp; Sk.x = x; Sk.y = y; }
    strokeTo(x, y, pr);
  }
  holdCheck(e.clientX, e.clientY);
  req();
});
function pUp(e) {
  if (rulDrag && TT.has(e.pointerId)) { TT.delete(e.pointerId); if (!TT.size) { rulDrag = null; tapInfo = null; } else if (e.pointerId === rulDrag.id) rulDrag = null; else rulDrag.rot = null; return; }
  if (TT.has(e.pointerId)) { TT.delete(e.pointerId); if (!TT.size) { if (tapInfo && !tapInfo.moved && tapInfo.max >= 2 && e.timeStamp - tapInfo.t < 350 && !TF) { if (tapInfo.max === 2) undo(); else redo(); } tapInfo = null; } }
  if (P.has(e.pointerId)) {
    P.delete(e.pointerId);
    if (!P.size) { G = null; if (TF) TF.g = null; }
    else gStart();
    return;
  }
  if (!Sk || Sk.pid !== e.pointerId) return;
  if (Sk.pick) { Sk = null; pick = null; if (pickMode) { pickMode = false; $('#bPick').classList.remove('on'); dockMark(); } addRecent(ST.col); req(); return; }
  endStroke(e.type === 'pointercancel' && Sk.n < 3);
}
cv.addEventListener('pointerup', pUp); cv.addEventListener('pointercancel', pUp);
cv.addEventListener('wheel', e => { if (!D) return; e.preventDefault(); const f = Math.exp(-e.deltaY * .0015), [dx, dy] = toDoc(e.clientX, e.clientY); view.s = clamp(view.s * f, .03, 40); const c = Math.cos(view.r), s = Math.sin(view.r); view.x = e.clientX - (dx * c - dy * s) * view.s; view.y = e.clientY - (dx * s + dy * c) * view.s; zoomHud(); req(); }, { passive: false });
addEventListener('keydown', e => {
  if (!D || $('#ed').hidden || e.target.matches('input,select,textarea')) return;
  const k = e.key.toLowerCase();
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if ((e.ctrlKey || e.metaKey) && k === 'y') { e.preventDefault(); redo(); return; }
  if (k === ' ') { spaceDown = true; return; }
  const map = { b: 'paint', e: 'erase', s: 'smudge', g: 'fill' }; if (map[k]) setTool(map[k]);
  if (k === '[' || k === ']') { const key = toolKey() + ':' + curB().id; ST.sz[key] = clamp(getSize() * (k === ']' ? 1.15 : 1 / 1.15), 1, 500); saveST(); railUI(); }
});
addEventListener('keyup', e => { if (e.key === ' ') spaceDown = false; });

/* ---------- barra lateral (tamanho / opacidade) ---------- */
const SZ_MAX = 500, sz2v = s => Math.pow((s - 1) / (SZ_MAX - 1), 1 / 2.4), v2sz = v => 1 + (SZ_MAX - 1) * Math.pow(v, 2.4);
function railUI() { const s = $('#sSize'), o = $('#sOp'), vs = sz2v(getSize()), vo = getOp(); s.style.setProperty('--v', vs); s.firstChild.style.height = vs * 100 + '%'; o.style.setProperty('--v', vo); o.firstChild.style.height = vo * 100 + '%'; }
let hudT = null;
function hud(size, text) { const h = $('#hud'), c = $('#hudC'); if (size != null) { const d = Math.max(4, size * view.s); c.style.width = c.style.height = d + 'px'; c.style.display = 'block'; } else c.style.display = 'none'; $('#hudT').textContent = text; h.classList.add('on'); clearTimeout(hudT); hudT = setTimeout(() => h.classList.remove('on'), 700); }
const zoomHud = () => hud(null, Math.round(view.s * 100) + '%' + (view.r ? ' · ' + Math.round(((view.r * 180 / Math.PI) % 360 + 360) % 360) + '°' : ''));
function vslider(el, set) {
  const upd = e => { const r = el.getBoundingClientRect(); set(clamp(1 - (e.clientY - r.top) / r.height, 0, 1)); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); upd(e); });
  el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) upd(e); });
}
vslider($('#sSize'), v => { const s = Math.round(v2sz(v) * 10) / 10; ST.sz[toolKey() + ':' + curB().id] = s; saveST(); railUI(); hud(s, `${s < 10 ? s.toFixed(1).replace('.', ',') : Math.round(s)} px`); });
vslider($('#sOp'), v => { const o = Math.max(.02, v); ST.op[toolKey() + ':' + curB().id] = o; saveST(); railUI(); hud(null, (ST.tool === 'smudge' ? 'Força ' : 'Opacidade ') + Math.round(o * 100) + '%'); });
$('#bUndo').onclick = undo; $('#bRedo').onclick = redo;
$('#bPick').onclick = () => { pickMode = !pickMode; $('#bPick').classList.toggle('on', pickMode); if (pickMode) toast('Toque no desenho para pegar a cor'); dockMark(); };

/* ---------- ferramentas e painéis ---------- */
const eraseAllOn = k => k && k.tool === 'erase' && ST.eraseAll !== false;
function setTool(t) { if (TF || ADJ) return; const was = ST.tool; if (t === 'erase' && was !== 'erase') { for (const key in ST.op) if (key.startsWith('erase:')) delete ST.op[key]; }
  ST.tool = t; saveST(); toolUI(); railUI(); if (was === t && BT.includes(t)) brushPanel(); else if (was === t && t === 'fill') fillPanel(); else if (pnlKind === 'brush' && BT.includes(t)) brushPanel(); else closePnl(); if (t === 'fill' && was !== t) toast('🪣 Balde: toque numa área para pintar'); }
function toolUI() { dockTop(); $('#bCol').style.setProperty('--c', ST.col); $('#ed').classList.toggle('right', !!ST.right); modeBar(); }
let pnlKind = null;
function openPnl(kind, html, bind, left) { const o = $('#pnl'), p = o.cloneNode(false); o.replaceWith(p); pnlKind = kind; p.className = left ? 'left' : ''; p.innerHTML = html; p.hidden = false; bind && bind(p); }
function closePnl() { if (pnlKind === 'col') saveMixPad(); pnlKind = null; const p = $('#pnl'); p.hidden = true; p.innerHTML = ''; dockMark(); }
function previewStroke(c, b, tool, cap = 26) {
  const dpr = DPR(), w = c.clientWidth || 220, h = c.clientHeight || 40; c.width = w * dpr; c.height = h * dpr; const x = c.getContext('2d'); x.scale(dpr, dpr);
  const save = Sk; Sk = { size: Math.min(b.size, cap) * (b.id === 'aero' || b.id === 'macio' ? 1 : 1), op: 1 }; const col = tool === 'erase' ? '#8b8496' : tool === 'smudge' ? '#7c3aed' : '#2b2440';
  if (tool === 'smudge') { x.fillStyle = '#f472b6'; x.fillRect(w * .1, 0, w * .25, h); x.fillStyle = '#60a5fa'; x.fillRect(w * .55, 0, w * .25, h); }
  const sym = ST.sym; ST.sym = 'off'; const Dw = D; if (!D) D = { w: 1, h: 1 };
  for (let i = 0; i <= 120; i++) { if (b.sp > 1 && i % 12) continue; const t = i / 120, px = 14 + t * (w - 28), py = h / 2 + Math.sin(t * Math.PI * 2) * h * .22, p = Math.sin(t * Math.PI) * .9 + .1; placeDab(x, b, px, py, p, col, false); }
  D = Dw; ST.sym = sym; Sk = save; x.globalAlpha = 1;
}
function brushPanel() {
  const tool = ST.tool === 'shape' || ST.tool === 'fill' ? 'paint' : ST.tool, cats = [...new Set(BR.map(b => b.cat))];
  const title = { paint: '🖌️ Pincéis', smudge: '👆 Borrar com…', erase: '🧽 Borracha com…' }[tool];
  openPnl('brush', `<div class="ph"><h3>${title}</h3></div>${cats.map(c => `<div class="cat">${c}</div><div class="brl">${BR.filter(b => b.cat === c).map(b => `<button class="br ${ST.b[tool] === b.id ? 'on' : ''}" data-b="${b.id}"><span>${b.n}${b.kind === 'mix' ? ' 🎨' : ''}</span><canvas></canvas></button>`).join('')}</div>`).join('')}
    <div class="sep" style="margin-top:14px"></div>
    <div class="row2">Estabilizar<input type="range" id="rStab" min="0" max="0.95" step="0.05" value="${ST.stab}"><b id="vStab" style="width:38px;text-align:right">${Math.round(ST.stab * 100)}%</b></div>
    ${tool === 'erase' ? `<span class="lbl">A borracha apaga</span><div class="seg" id="eAll"><button data-ea="1" aria-pressed="${ST.eraseAll !== false}">Tudo que aparece</button><button data-ea="0" aria-pressed="${ST.eraseAll === false}">Só a camada escolhida</button></div>` : ''}
    <p class="mixtip">${tool === 'paint' ? '🎨 Tinta a óleo e Aquarela misturam com a cor que já está no desenho, como tinta de verdade.' : tool === 'smudge' ? 'Arraste por cima das cores para espalhar e misturar. A opacidade da barra lateral é a força.' : 'A borracha usa o formato do pincel escolhido.'} Estabilizar deixa as linhas mais lisas.</p>`, p => {
    p.querySelectorAll('.br').forEach(bt => previewStroke(bt.querySelector('canvas'), BRI[bt.dataset.b], tool));
    p.addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (!b) return; ST.b[tool] = b.dataset.b; saveST(); p.querySelectorAll('.br').forEach(x => x.classList.toggle('on', x === b)); railUI(); });
    const ea = p.querySelector('#eAll'); if (ea) ea.onclick = e => { const b = e.target.closest('[data-ea]'); if (!b) return; ST.eraseAll = b.dataset.ea === '1'; saveST(); ea.querySelectorAll('button').forEach(z => z.setAttribute('aria-pressed', z === b)); };
    p.querySelector('#rStab').oninput = e => { ST.stab = +e.target.value; p.querySelector('#vStab').textContent = Math.round(ST.stab * 100) + '%'; saveST(); };
  });
}
function fillPanel() {
  openPnl('fill', `<div class="ph"><h3>🪣 Balde</h3></div><div class="row2">Tolerância<input type="range" id="rTol" min="0" max="100" value="${ST.tol}"><b id="vTol" style="width:34px;text-align:right">${ST.tol}</b></div>
    <span class="lbl">Olhar as linhas de</span><div class="seg"><button data-fa="1" aria-pressed="${ST.fillAll}">Todas as camadas</button><button data-fa="0" aria-pressed="${!ST.fillAll}">Só esta camada</button></div>
    <p class="mixtip">Dica: faça o contorno numa camada e pinte com o balde numa camada embaixo, com “Todas as camadas”.</p>`, p => {
    p.querySelector('#rTol').oninput = e => { ST.tol = +e.target.value; p.querySelector('#vTol').textContent = ST.tol; saveST(); };
    p.addEventListener('click', e => { const b = e.target.closest('[data-fa]'); if (!b) return; ST.fillAll = b.dataset.fa === '1'; saveST(); p.querySelectorAll('[data-fa]').forEach(x => x.setAttribute('aria-pressed', x === b)); });
  });
}

/* ---------- cor ---------- */
const PALS = {
  'Básica': ['#000000', '#ffffff', '#6b7280', '#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7', '#ec4899', '#7c2d12', '#0e7490', '#1e3a8a', '#065f46', '#b91c1c', '#fde68a', '#bfdbfe', '#fbcfe8'],
  'Pele': ['#ffe0c4', '#f8d0b0', '#f1c27d', '#e0ac69', '#c68642', '#a0663f', '#8d5524', '#6b3e26', '#4a2a1a', '#f4b6a6', '#e8998d', '#d47f6f', '#ffd6e0', '#3b2219', '#ffcda8', '#ecb38f', '#b5734d', '#2d1810'],
  'Pastel': ['#fecaca', '#fed7aa', '#fef08a', '#bbf7d0', '#a5f3fc', '#bfdbfe', '#ddd6fe', '#fbcfe8', '#f5f5f4', '#fda4af', '#fdba74', '#fde047', '#86efac', '#67e8f9', '#93c5fd', '#c4b5fd', '#f9a8d4', '#e7e5e4'],
  'Natureza': ['#14532d', '#166534', '#4d7c0f', '#84cc16', '#a3e635', '#78350f', '#92400e', '#b45309', '#d6d3d1', '#0c4a6e', '#0369a1', '#38bdf8', '#7dd3fc', '#fef3c7', '#fbbf24', '#57534e', '#44403c', '#1c1917'],
  'Noite e neon': ['#0f172a', '#1e1b4b', '#312e81', '#4c1d95', '#581c87', '#831843', '#f0abfc', '#e879f9', '#22d3ee', '#2dd4bf', '#a3e635', '#facc15', '#fb7185', '#f472b6', '#818cf8', '#ffffff', '#64748b', '#020617']
};
let HSV = rgb2hsv(hex2rgb(ST.col)), prevCol = ST.col;
function setColor(hex, fromPick) { ST.col = hex; if (!fromPick || pnlKind === 'col') HSV = rgb2hsv(hex2rgb(hex)); saveST(); $('#bCol').style.setProperty('--c', hex); if (pnlKind === 'col') colUI(); const dc = document.querySelector('#dCols .dcur'); if (dc) dc.style.setProperty('--c', hex); }
function addRecent(hex) { const n = ST.recents[0] !== hex; ST.recents = [hex, ...ST.recents.filter(c => c !== hex)].slice(0, 18); saveST(); if (n && D && !$('#ed').hidden) dockTop(); }
let colTab = 'disco';
function colorPanel() {
  prevCol = ST.col; HSV = rgb2hsv(hex2rgb(ST.col));
  openPnl('col', `<div class="ph"><h3>Cor</h3></div>
    <div class="seg" id="ctab"><button data-ct="disco" aria-pressed="${colTab === 'disco'}">🎯 Escolher</button><button data-ct="pal" aria-pressed="${colTab === 'pal'}">🎨 Paletas</button><button data-ct="mix" aria-pressed="${colTab === 'mix'}">🖌️ Misturar</button></div>
    <div id="cbody" style="margin-top:12px"></div>
    <div class="cnow"><div class="sw2"><span id="cPrev" style="background:${prevCol}" title="Cor anterior"></span><span id="cCur"></span></div><input id="cHex" maxlength="7" spellcheck="false"><button id="cSave">＋ Salvar</button></div>`, p => {
    p.querySelector('#ctab').onclick = e => { const b = e.target.closest('[data-ct]'); if (!b) return; if (colTab === 'mix') saveMixPad(); colTab = b.dataset.ct; p.querySelectorAll('[data-ct]').forEach(x => x.setAttribute('aria-pressed', x === b)); colBody(); };
    p.querySelector('#cPrev').onclick = () => setColor(prevCol);
    p.querySelector('#cHex').onchange = e => { let v = e.target.value.trim(); if (!v.startsWith('#')) v = '#' + v; if (/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v)) setColor(rgb2hex(hex2rgb(v))); else colUI(); };
    p.querySelector('#cSave').onclick = () => { if (!ST.mine.includes(ST.col)) { ST.mine = [ST.col, ...ST.mine].slice(0, 36); saveST(); } toast('Cor salva em “Minhas cores”'); if (colTab === 'pal') colBody(); };
    colBody();
  });
}
function colUI() {
  const p = $('#pnl'); if (pnlKind !== 'col') return; p.querySelector('#cCur').style.background = ST.col; const h = p.querySelector('#cHex'); if (document.activeElement !== h) h.value = ST.col.toUpperCase();
  const sv = p.querySelector('.sv'); if (sv) { drawSV(); const i = sv.querySelector('i'); i.style.left = HSV[1] * 100 + '%'; i.style.top = (1 - HSV[2]) * 100 + '%'; i.style.background = ST.col; const hi = p.querySelector('.hue i'); hi.style.left = HSV[0] / 360 * 100 + '%'; hi.style.background = rgb2hex(hsv2rgb(HSV[0], 1, 1)); }
  p.querySelectorAll('.pal [data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === ST.col));
}
let svHue = -1;
function drawSV() {
  const c = $('#pnl .sv canvas'); if (!c) return; if (svHue === HSV[0] && c.width) return; svHue = HSV[0];
  const w = c.width = 300, h = c.height = 190, x = c.getContext('2d'); x.fillStyle = rgb2hex(hsv2rgb(HSV[0], 1, 1)); x.fillRect(0, 0, w, h);
  let g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, '#fff'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h);
  g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, w, h);
}
function colBody() {
  const ob = $('#cbody'), b = ob.cloneNode(false); ob.replaceWith(b); svHue = -1;
  if (colTab === 'disco') {
    b.innerHTML = `<div class="sv"><canvas></canvas><i></i></div><div class="hue"><canvas></canvas><i></i></div>${ST.recents.length ? `<span class="lbl">Usadas agora há pouco</span><div class="pal">${ST.recents.slice(0, 9).map(c => `<button data-c="${c}" style="--c:${c}"></button>`).join('')}</div>` : ''}`;
    const hc = b.querySelector('.hue canvas'); hc.width = 300; hc.height = 26; const hx = hc.getContext('2d'), g = hx.createLinearGradient(0, 0, 300, 0); for (let i = 0; i <= 6; i++) g.addColorStop(i / 6, rgb2hex(hsv2rgb(i * 60 % 360, 1, 1))); hx.fillStyle = g; hx.fillRect(0, 0, 300, 26);
    const drag = (el, f) => { const u = e => { const r = el.getBoundingClientRect(); f(clamp((e.clientX - r.left) / r.width, 0, 1), clamp((e.clientY - r.top) / r.height, 0, 1)); ST.col = rgb2hex(hsv2rgb(...HSV)); $('#bCol').style.setProperty('--c', ST.col); colUI(); }; el.addEventListener('pointerdown', e => { e.preventDefault(); el.setPointerCapture(e.pointerId); u(e); }); el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) u(e); }); el.addEventListener('pointerup', () => { saveST(); }); };
    drag(b.querySelector('.sv'), (x, y) => { HSV[1] = x; HSV[2] = 1 - y; }); drag(b.querySelector('.hue'), x => { HSV[0] = Math.min(359.9, x * 360); });
  } else if (colTab === 'pal') {
    b.innerHTML = `<span class="lbl" style="margin-top:0">Minhas cores</span><div class="pal">${ST.mine.map(c => `<button data-c="${c}" data-mine style="--c:${c}"></button>`).join('')}<button class="add" data-add aria-label="Salvar cor atual">＋</button></div>${ST.mine.length ? '<p class="mixtip">Segure uma das suas cores para apagar.</p>' : ''}
      ${ST.recents.length ? `<span class="lbl">Recentes</span><div class="pal">${ST.recents.map(c => `<button data-c="${c}" style="--c:${c}"></button>`).join('')}</div>` : ''}
      ${Object.entries(PALS).map(([n, cs]) => `<span class="lbl">${n}</span><div class="pal">${cs.map(c => `<button data-c="${c}" style="--c:${c}"></button>`).join('')}</div>`).join('')}`;
    let lp = null;
    b.addEventListener('pointerdown', e => { const m = e.target.closest('[data-mine]'); if (!m) return; lp = setTimeout(() => { ST.mine = ST.mine.filter(c => c !== m.dataset.c); saveST(); lp = 'done'; colBody(); toast('Cor apagada'); }, 600); });
    b.addEventListener('pointerup', () => { if (lp !== 'done') clearTimeout(lp); });
    b.addEventListener('click', e => { if (lp === 'done') { lp = null; return; } if (e.target.closest('[data-add]')) { $('#cSave').click(); return; } const c = e.target.closest('[data-c]'); if (c) setColor(c.dataset.c); });
  } else mixBody(b);
  b.addEventListener('click', e => { const c = e.target.closest('.pal [data-c]'); if (c && colTab === 'disco') setColor(c.dataset.c); });
  colUI();
}
/* mesa de mistura: pinte manchas e misture como tinta de verdade */
let padImg = null, padMode = 'mix';
function mixBody(b) {
  b.innerHTML = `<div class="seg" id="pm"><button data-pm="mix" aria-pressed="${padMode === 'mix'}">🖌️ Pintar e misturar</button><button data-pm="pick" aria-pressed="${padMode === 'pick'}">💧 Pegar cor</button></div>
    <div class="mixwrap" style="margin-top:10px"><canvas id="pad"></canvas></div><div class="chips"><button class="chip" id="pClr">🧽 Limpar mesa</button><button class="chip" id="pWh">⚪ Pincel branco</button></div>
    <p class="mixtip">Escolha uma cor, pinte uma mancha. Troque a cor e pinte por cima: elas se misturam igual tinta (azul + amarelo = verde). Depois toque em “Pegar cor” e toque na mistura.</p>`;
  const c = b.querySelector('#pad'), dpr = Math.min(2, DPR()), w = Math.round(c.clientWidth * dpr), h = Math.round(210 * dpr); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true });
  if (padImg && padImg.width === w && padImg.height === h) x.putImageData(padImg, 0, 0);
  else { x.fillStyle = '#fbfaf7'; x.fillRect(0, 0, w, h); const saved = localStorage.getItem('atelie-pad'); if (saved) { const im = new Image(); im.onload = () => { x.drawImage(im, 0, 0, w, h); padImg = x.getImageData(0, 0, w, h); }; im.src = saved; } }
  padImg = x.getImageData(0, 0, w, h);
  b.querySelector('#pm').onclick = e => { const t = e.target.closest('[data-pm]'); if (!t) return; padMode = t.dataset.pm; b.querySelectorAll('[data-pm]').forEach(z => z.setAttribute('aria-pressed', z === t)); };
  b.querySelector('#pClr').onclick = () => { x.fillStyle = '#fbfaf7'; x.fillRect(0, 0, w, h); padImg = x.getImageData(0, 0, w, h); };
  b.querySelector('#pWh').onclick = () => setColor('#ffffff');
  let carry = null, last = null; const R = 16 * dpr;
  const dabPad = (px, py) => {
    const d = padImg.data, x0 = Math.max(0, px - R | 0), y0 = Math.max(0, py - R | 0), x1 = Math.min(w - 1, px + R | 0), y1 = Math.min(h - 1, py + R | 0);
    let ur = 0, ug = 0, ub = 0, un = 0; for (let yy = Math.max(0, py - 3 | 0); yy <= Math.min(h - 1, py + 3 | 0); yy++) for (let xx = Math.max(0, px - 3 | 0); xx <= Math.min(w - 1, px + 3 | 0); xx++) { const i = (yy * w + xx) * 4; ur += d[i]; ug += d[i + 1]; ub += d[i + 2]; un++; }
    const under = [ur / un, ug / un, ub / un], blank = under[0] > 245 && under[1] > 244 && under[2] > 240; if (!blank) carry = mixKM(carry, under, .1);
    for (let yy = y0; yy <= y1; yy++) for (let xx = x0; xx <= x1; xx++) { const dd = Math.hypot(xx - px, yy - py) / R; if (dd > 1) continue; const f = Math.pow(1 - dd, 1.2) * .7, i = (yy * w + xx) * 4; const m = mixKM([d[i], d[i + 1], d[i + 2]], carry, f); d[i] = m[0]; d[i + 1] = m[1]; d[i + 2] = m[2]; }
    x.putImageData(padImg, 0, 0, x0, y0, x1 - x0 + 1, y1 - y0 + 1);
  };
  const pos = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * w / r.width, (e.clientY - r.top) * h / r.height]; };
  const pk = e => { const [px, py] = pos(e), i = ((py | 0) * w + (px | 0)) * 4, d = padImg.data; setColor(rgb2hex([d[i], d[i + 1], d[i + 2]])); };
  c.addEventListener('pointerdown', e => { e.preventDefault(); c.setPointerCapture(e.pointerId); if (padMode === 'pick') { pk(e); return; } carry = hex2rgb(ST.col); last = pos(e); dabPad(...last); });
  c.addEventListener('pointermove', e => { if (!c.hasPointerCapture(e.pointerId)) return; if (padMode === 'pick') { pk(e); return; } const p = pos(e), dist = Math.hypot(p[0] - last[0], p[1] - last[1]), st = R * .3; for (let t = st; t <= dist; t += st) dabPad(last[0] + (p[0] - last[0]) * t / dist, last[1] + (p[1] - last[1]) * t / dist); if (dist >= st) last = p; });
  c.addEventListener('pointerup', () => { if (padMode === 'pick') { addRecent(ST.col); padMode = 'mix'; b.querySelectorAll('[data-pm]').forEach(z => z.setAttribute('aria-pressed', z.dataset.pm === 'mix')); toast('Cor pega! ✓'); } });
}
function saveMixPad() { const c = document.querySelector('#pad'); if (!c) return; try { localStorage.setItem('atelie-pad', c.toDataURL('image/jpeg', .85)); } catch (e) {} }
$('#bCol').onclick = () => pnlKind === 'col' ? closePnl() : colorPanel();

/* ---------- camadas ---------- */
let layOpen = null;
const BLENDS = [['source-over', 'Normal'], ['multiply', 'Multiplicar (sombra)'], ['screen', 'Clarear (luz)'], ['overlay', 'Sobrepor'], ['soft-light', 'Luz suave'], ['lighter', 'Brilho (somar)'], ['color', 'Cor'], ['difference', 'Diferença']];
function layersPanel() {
  const ls = D.layers.map((L, i) => ({ L, i })).reverse();
  openPnl('lay', `<div class="ph"><h3>Camadas <small style="color:var(--ink3);font-size:13px">${D.layers.length}/${maxLayers()}</small></h3><div style="display:flex;gap:14px"><button data-la="photo">📷 Foto</button><button data-la="add">＋ Nova</button></div></div>
    <div class="lays">${ls.map(({ L, i }) => `<button class="lay ${i === D.cur ? 'on' : ''} ${L.vis ? '' : 'hid'}" data-li="${i}"><span class="lt"><canvas data-th="${i}"></canvas></span><span class="ln"><b>${esc(L.name)}</b><small>${BLENDS.find(b => b[0] === L.blend)[1].split(' ')[0]} · ${Math.round(L.op * 100)}%${L.lock ? ' · 🔒 alfa' : ''}</small></span><span class="eye" data-eye="${i}">${L.vis ? '👁️' : '🚫'}</span><span class="eye" data-lo="${i}">⋯</span></button>${layOpen === i ? layOpts(L, i) : ''}`).join('')}</div>
    <div class="bgrow">Fundo<span style="flex:1"></span><input type="color" id="bgC" value="${D.bg || '#ffffff'}"><span class="eye" id="bgV" style="width:38px;text-align:center;font-size:17px">${D.bg && D.bgOn !== false ? '👁️' : '🚫'}</span></div>
    <p class="mixtip">Toque para escolher a camada. Dois dedos tocando na tela = desfazer, três = refazer.</p>`, p => {
    p.querySelectorAll('canvas[data-th]').forEach(c => { const L = D.layers[+c.dataset.th], k = Math.min(46 / D.w, 46 / D.h); c.width = Math.max(1, Math.round(D.w * k * 2)); c.height = Math.max(1, Math.round(D.h * k * 2)); c.style.width = c.width / 2 + 'px'; const x = c.getContext('2d'); x.drawImage(L.c, 0, 0, c.width, c.height); });
    p.addEventListener('click', e => {
      const t = e.target; let el;
      if ((el = t.closest('[data-eye]'))) { const L = D.layers[+el.dataset.eye]; L.vis = !L.vis; touchDoc(); req(); layersPanel(); return; }
      if ((el = t.closest('[data-lo]'))) { const i = +el.dataset.lo; layOpen = layOpen === i ? null : i; D.cur = i; layersPanel(); return; }
      if ((el = t.closest('[data-la]'))) { layAct(el.dataset.la); return; }
      if ((el = t.closest('[data-li]'))) { D.cur = +el.dataset.li; if (layOpen != null) layOpen = D.cur; layersPanel(); return; }
    });
    p.addEventListener('input', e => { const L = curL(); if (e.target.id === 'lOp') { L.op = +e.target.value / 100; p.querySelector('#lOpV').textContent = e.target.value + '%'; touchDoc(); req(); } if (e.target.id === 'bgC') { D.bg = e.target.value; D.bgOn = true; touchDoc(); req(); } });
    p.addEventListener('change', e => { if (e.target.id === 'lBl') { curL().blend = e.target.value; touchDoc(); req(); layersPanel(); } if (e.target.id === 'lOp') layersPanel(); });
    p.querySelector('#bgV').onclick = () => { D.bgOn = !(D.bg && D.bgOn !== false); if (D.bgOn && !D.bg) D.bg = '#ffffff'; touchDoc(); req(); layersPanel(); };
  });
}
const layOpts = (L, i) => `<div class="lopt"><div class="row2" style="margin:0">Opacidade<input type="range" id="lOp" min="0" max="100" value="${Math.round(L.op * 100)}"><b id="lOpV" style="width:40px;text-align:right">${Math.round(L.op * 100)}%</b></div>
  <select id="lBl" style="margin-top:8px">${BLENDS.map(([k, n]) => `<option value="${k}" ${L.blend === k ? 'selected' : ''}>Modo: ${n}</option>`).join('')}</select>
  <div class="chips"><button class="chip" data-la="lock" aria-pressed="${L.lock}">🔒 Travar transparência</button><button class="chip" data-la="dup">📑 Duplicar</button>${i > 0 ? '<button class="chip" data-la="merge">⬇️ Juntar com a de baixo</button>' : ''}${i < D.layers.length - 1 ? '<button class="chip" data-la="up">⬆ Subir</button>' : ''}${i > 0 ? '<button class="chip" data-la="down">⬇ Descer</button>' : ''}<button class="chip" data-la="fillL">🪣 Pintar toda</button><button class="chip" data-la="flipH">↔ Espelhar</button><button class="chip" data-la="flipV">↕ Virar</button><button class="chip" data-la="tf">✥ Mover/girar</button><button class="chip" data-la="adj">🎛️ Ajustar cores</button><button class="chip" data-la="ren">✏️ Renomear</button><button class="chip" data-la="clear">🧽 Limpar</button>${D.layers.length > 1 ? '<button class="chip red" data-la="del">🗑️ Apagar</button>' : ''}</div></div>`;
function fullPx(L, fn) { snapBefore(L); fn(); endPx(L, [0, 0, D.w, D.h]); req(); }
function layAct(a) {
  const L = curL(), i = D.cur;
  const addAt = (nl, at) => { D.layers.splice(at, 0, nl); D.cur = at; pushUndo({ u: () => { D.layers.splice(D.layers.indexOf(nl), 1); }, r: () => { D.layers.splice(at, 0, nl); D.cur = at; nl.dirty = true; }, bytes: D.w * D.h * 4 }); };
  if ((a === 'add' || a === 'dup' || a === 'photo') && D.layers.length >= maxLayers()) { toast(`Máximo de ${maxLayers()} camadas neste tamanho. Junte algumas.`); return; }
  if (a === 'add') { addAt(newLayer(), i + 1); layOpen = null; }
  else if (a === 'photo') { importPhoto(); return; }
  else if (a === 'dup') { const n = newLayer(L.name + ' cópia'); n.x.drawImage(L.c, 0, 0); n.op = L.op; n.blend = L.blend; addAt(n, i + 1); layOpen = i + 1; }
  else if (a === 'del') { const at = i; D.layers.splice(at, 1); D.cur = Math.max(0, at - 1); layOpen = null; pushUndo({ u: () => { D.layers.splice(at, 0, L); D.cur = at; L.dirty = true; }, r: () => { D.layers.splice(D.layers.indexOf(L), 1); }, bytes: D.w * D.h * 4 }); toast('Camada apagada (dá para desfazer ↶)'); }
  else if (a === 'merge') { const B = D.layers[i - 1]; snapBefore(B); B.x.globalAlpha = L.op; B.x.globalCompositeOperation = L.blend; B.x.drawImage(L.c, 0, 0); B.x.globalAlpha = 1; B.x.globalCompositeOperation = 'source-over'; const before = bcx.getImageData(0, 0, D.w, D.h), afterI = B.x.getImageData(0, 0, D.w, D.h); D.layers.splice(i, 1); D.cur = i - 1; B.dirty = true; layOpen = null;
    pushUndo({ u: () => { B.x.putImageData(before, 0, 0); B.dirty = true; D.layers.splice(D.layers.indexOf(B) + 1, 0, L); L.dirty = true; }, r: () => { B.x.putImageData(afterI, 0, 0); B.dirty = true; D.layers.splice(D.layers.indexOf(L), 1); }, bytes: D.w * D.h * 8 }); }
  else if (a === 'up' || a === 'down') { const j = a === 'up' ? i + 1 : i - 1; const sw = () => { const t = D.layers[i]; D.layers[i] = D.layers[j]; D.layers[j] = t; }; sw(); D.cur = j; layOpen = j; pushUndo({ u: sw, r: sw }); }
  else if (a === 'lock') { L.lock = !L.lock; toast(L.lock ? '🔒 Agora só pinta onde já tem desenho' : 'Transparência destravada'); }
  else if (a === 'clear') fullPx(L, () => L.x.clearRect(0, 0, D.w, D.h));
  else if (a === 'fillL') fullPx(L, () => { L.x.globalCompositeOperation = L.lock ? 'source-atop' : 'source-over'; L.x.fillStyle = ST.col; L.x.fillRect(0, 0, D.w, D.h); L.x.globalCompositeOperation = 'source-over'; });
  else if (a === 'flipH' || a === 'flipV') fullPx(L, () => { tmpx.globalCompositeOperation = 'copy'; tmpx.drawImage(L.c, 0, 0); tmpx.globalCompositeOperation = 'source-over'; L.x.clearRect(0, 0, D.w, D.h); L.x.save(); if (a === 'flipH') { L.x.translate(D.w, 0); L.x.scale(-1, 1); } else { L.x.translate(0, D.h); L.x.scale(1, -1); } L.x.drawImage(tmp, 0, 0); L.x.restore(); });
  else if (a === 'tf') { closePnl(); startTF(); return; }
  else if (a === 'adj') { closePnl(); startADJ(); return; }
  else if (a === 'ren') { renameLayer(L); return; }
  touchDoc(); req(); layersPanel();
}
function renameLayer(L) { sheet(`<h3>Nome da camada</h3><input class="fld" id="rn" maxlength="30" value="${esc(L.name)}"><div class="brow"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="rok">Salvar</button></div>`, (sh, close) => { const i = sh.querySelector('#rn'); setTimeout(() => i.select(), 200); sh.querySelector('#rok').onclick = () => { L.name = i.value.trim() || L.name; touchDoc(); close(); layersPanel(); }; }); }
$('#bLay').onclick = () => pnlKind === 'lay' ? closePnl() : (layOpen = null, layersPanel());
function importPhoto() {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
  inp.onchange = async () => { const f = inp.files[0]; if (!f) return; try { const bm = await createImageBitmap(f); const n = newLayer('Foto'); const k = Math.min(D.w / bm.width, D.h / bm.height, 1) * .9, w = bm.width * k, h = bm.height * k; n.x.imageSmoothingQuality = 'high'; n.x.drawImage(bm, (D.w - w) / 2, (D.h - h) / 2, w, h);
    const at = D.cur + 1; D.layers.splice(at, 0, n); D.cur = at; pushUndo({ u: () => D.layers.splice(D.layers.indexOf(n), 1), r: () => { D.layers.splice(at, 0, n); D.cur = at; }, bytes: D.w * D.h * 4 }); n.op = 1; touchDoc(); closePnl(); req(); startTF(); toast('📷 Arraste e use 2 dedos para ajustar a foto'); } catch (e) { toast('Não consegui abrir essa imagem'); } };
  inp.click();
}

/* ---------- mover/girar camada ---------- */
let TF = null;
function tfApply(ctx, t) { const kx = D.w / 2, ky = D.h / 2; ctx.translate(kx + t.x, ky + t.y); ctx.rotate(t.r); ctx.scale(t.s * t.fx, t.s * t.fy); ctx.translate(-kx, -ky); }
function contentBox(L) { const d = L.x.getImageData(0, 0, D.w, D.h).data; let x0 = D.w, y0 = D.h, x1 = -1, y1 = -1; for (let y = 0; y < D.h; y += 2) for (let x = 0; x < D.w; x += 2) if (d[(y * D.w + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } return x1 < 0 ? null : [x0 - 2, y0 - 2, x1 + 3, y1 + 3]; }
function startTF() { const L = curL(); TF = { x: 0, y: 0, s: 1, r: 0, fx: 1, fy: 1, box: contentBox(L) }; if (!TF.box) { TF = null; toast('Essa camada está vazia'); return; } closePnl(); modeBar(); req(); }
const tfInv = (t, p) => { const kx = D.w / 2, ky = D.h / 2; let x = p[0] - kx - t.x, y = p[1] - ky - t.y; const c = Math.cos(-t.r), s = Math.sin(-t.r); [x, y] = [x * c - y * s, x * s + y * c]; return [x / (t.s * t.fx) + kx, y / (t.s * t.fy) + ky]; };
function tfGestureStart(ps) { if (!ps.length) { TF.g = null; return; } const dp = ps.map(p => toDoc(p.x, p.y)); TF.g = { t0: { ...TF, g: null }, dp }; if (dp.length >= 2) { const [a, b] = dp, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; Object.assign(TF.g, { c, d: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, a: Math.atan2(b[1] - a[1], b[0] - a[0]), q: tfInv(TF, c) }); } }
function tfGestureMove(ps) {
  const g = TF.g; if (!g) return; const dp = ps.map(p => toDoc(p.x, p.y)), t0 = g.t0;
  if (dp.length === 1 || g.d == null) { TF.x = t0.x + dp[0][0] - g.dp[0][0]; TF.y = t0.y + dp[0][1] - g.dp[0][1]; req(); return; }
  const [a, b] = dp, c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; TF.s = clamp(t0.s * Math.hypot(b[0] - a[0], b[1] - a[1]) / g.d, .02, 30); TF.r = t0.r + Math.atan2(b[1] - a[1], b[0] - a[0]) - g.a;
  const kx = D.w / 2, ky = D.h / 2; let qx = (g.q[0] - kx) * TF.s * TF.fx, qy = (g.q[1] - ky) * TF.s * TF.fy; const cs = Math.cos(TF.r), sn = Math.sin(TF.r); TF.x = c[0] - kx - (qx * cs - qy * sn); TF.y = c[1] - ky - (qx * sn + qy * cs); req();
}
function endTF(ok) {
  const L = curL(), t = TF; TF = null;
  if (ok) fullPx(L, () => { tmpx.globalCompositeOperation = 'copy'; tmpx.drawImage(L.c, 0, 0); tmpx.globalCompositeOperation = 'source-over'; L.x.clearRect(0, 0, D.w, D.h); L.x.save(); L.x.imageSmoothingQuality = 'high'; tfApply(L.x, t); L.x.drawImage(tmp, 0, 0); L.x.restore(); });
  P.clear(); modeBar(); req();
}
/* ---------- ajustar cores ---------- */
let ADJ = null;
function startADJ() { ADJ = { h: 0, s: 100, b: 100, c: 100, bl: 0, f: 'none' }; modeBar(); req(); }
const adjF = a => `hue-rotate(${a.h}deg) saturate(${a.s}%) brightness(${a.b}%) contrast(${a.c}%)${a.bl ? ` blur(${a.bl}px)` : ''}`;
function endADJ(ok) { const L = curL(), a = ADJ; ADJ = null; if (ok && a.f !== 'none') fullPx(L, () => { tmpx.globalCompositeOperation = 'copy'; tmpx.filter = a.f; tmpx.drawImage(L.c, 0, 0); tmpx.filter = 'none'; tmpx.globalCompositeOperation = 'source-over'; L.x.globalCompositeOperation = 'copy'; L.x.drawImage(tmp, 0, 0); L.x.globalCompositeOperation = 'source-over'; }); modeBar(); req(); }
function modeBar() {
  const m = $('#modebar'); let h = '';
  if (TF) h = `<span class="mt">✥ Mover/girar</span><button data-m="fh">↔</button><button data-m="fv">↕</button><button data-m="r90">⟳ 90°</button><button data-m="fit">⤢ Encaixar</button><button data-m="no">Cancelar</button><button class="ok" data-m="ok">Aplicar ✓</button>`;
  else if (ADJ) h = `<div class="adj">${[['h', 'Matiz', -180, 180], ['s', 'Saturação', 0, 250], ['b', 'Brilho', 0, 250], ['c', 'Contraste', 0, 250], ['bl', 'Desfoque', 0, 30]].map(([k, n, a, b]) => `<span>${n}</span><input type="range" data-adj="${k}" min="${a}" max="${b}" value="${ADJ[k]}">`).join('')}</div><button data-m="ano">Cancelar</button><button class="ok" data-m="aok">Aplicar ✓</button>`;
  else if (ST.tool === 'shape') h = `<span class="mt">Formas</span>${[['line', '╱ Linha'], ['rect', '▭ Retângulo'], ['ell', '◯ Círculo']].map(([k, n]) => `<button data-sh="${k}" aria-pressed="${ST.shape === k}">${n}</button>`).join('')}<button data-m="sfill" aria-pressed="${ST.shapeFill}">◼ Cheia</button><button data-m="sang" aria-pressed="${ST.snapAng !== false}">∠ Ângulo certo</button><button data-m="sgrid" aria-pressed="${!!ST.grid}">▦ Grade</button><button data-m="sx">✕</button>`;
  else if (ST.tool === 'grad') h = `<span class="mt">🌈</span>${[['lin', '▬ Reto'], ['radial', '◉ Redondo']].map(([k, n]) => `<button data-gt="${k}" aria-pressed="${(ST.gradType || 'lin') === k}">${n}</button>`).join('')}<span class="mt">até</span>${[['clear', 'Transparente'], ['white', 'Branco'], ['black', 'Preto'], ['col2', 'Cor anterior']].map(([k, n]) => `<button data-ge="${k}" aria-pressed="${(ST.gradEnd || 'clear') === k}">${n}</button>`).join('')}<button data-m="sx">✕</button>`;
  else if (ST.tool === 'lasso') h = `<span class="mt">✂️ Contorne a parte</span><button data-lc="0" aria-pressed="${!ST.lassoCopy}">Recortar</button><button data-lc="1" aria-pressed="${!!ST.lassoCopy}">Copiar</button><button data-m="sx">✕</button>`;
  else if (ST.tool === 'text') h = `<span class="mt">🔤 Toque onde quer o texto</span><button data-m="sx">✕</button>`;
  else if (D && D.rul && D.rul.on) h = `<span class="mt">📏 Régua</span>${[[0, '— Deitada'], [90, '| Em pé'], [45, '／ 45°'], [135, '＼ 135°']].map(([d, n]) => `<button data-ra="${d}">${n}</button>`).join('')}<button data-ra="r">↻ 15°</button><button data-ra="c">⊙ Centro</button><button data-m="rx">✕ Tirar</button>`;
  m.innerHTML = h; m.hidden = !h; m.classList.toggle('adjm', !!ADJ); dockMark();
}
$('#modebar').addEventListener('click', e => {
  const s = e.target.closest('[data-sh]'); if (s) { ST.shape = s.dataset.sh; saveST(); modeBar(); return; }
  const ra = e.target.closest('[data-ra]'); if (ra) { const R = RUL(), v = ra.dataset.ra; if (v === 'r') R.a += Math.PI / 12; else if (v === 'c') { const [a, b] = toDoc(innerWidth / 2, innerHeight / 2 - 40); R.x = a; R.y = b; } else R.a = -(+v) * Math.PI / 180; req(); return; }
  const gx = e.target.closest('[data-gt],[data-ge],[data-lc]'); if (gx) { if (gx.dataset.gt) ST.gradType = gx.dataset.gt; if (gx.dataset.ge) ST.gradEnd = gx.dataset.ge; if (gx.dataset.lc) ST.lassoCopy = gx.dataset.lc === '1'; saveST(); modeBar(); return; }
  const b = e.target.closest('[data-m]'); if (!b) return; const m = b.dataset.m;
  if (m === 'fh') { TF.fx *= -1; req(); } if (m === 'fv') { TF.fy *= -1; req(); } if (m === 'r90') { TF.r += Math.PI / 2; req(); }
  if (m === 'fit') { const [x0, y0, x1, y1] = TF.box, s = Math.min(D.w / (x1 - x0), D.h / (y1 - y0)); TF.s = s; TF.r = 0; TF.x = -((x0 + x1) / 2 - D.w / 2) * s * TF.fx; TF.y = -((y0 + y1) / 2 - D.h / 2) * s * TF.fy; req(); }
  if (m === 'ok' || m === 'no') endTF(m === 'ok'); if (m === 'aok' || m === 'ano') endADJ(m === 'aok');
  if (m === 'sfill') { ST.shapeFill = !ST.shapeFill; saveST(); modeBar(); } if (m === 'sang') { ST.snapAng = ST.snapAng === false; saveST(); modeBar(); toast(ST.snapAng !== false ? '∠ Linhas grudam em 0°, 15°, 30°, 45°, 90°…' : 'Ângulo livre'); } if (m === 'sgrid') gridPanel(); if (m === 'rx') toggleRuler(); if (m === 'sx') { ST.tool = 'paint'; saveST(); toolUI(); railUI(); }
});
$('#modebar').addEventListener('input', e => { const k = e.target.dataset.adj; if (!k || !ADJ) return; ADJ[k] = +e.target.value; ADJ.f = adjF(ADJ); req(); });

/* ---------- menu ---------- */
function menuPanel() {
  const sy = [['off', 'Sem'], ['v', '↔ Espelho'], ['q', '✚ 4 lados'], ['m6', '❋ Mandala 6'], ['m8', '✺ Mandala 8']];
  openPnl('menu', `<div class="ph"><h3>${esc(D.name)}</h3><button data-mn="ren">Renomear</button></div>
    <span class="lbl" style="margin-top:4px">Simetria</span><div class="chips" style="margin-top:0">${sy.map(([k, n]) => `<button class="chip" data-sy="${k}" aria-pressed="${ST.sym === k}">${n}</button>`).join('')}</div>
    <div class="sep" style="margin:12px 4px 6px"></div>
    <button class="mi" data-mn="shape"><span class="i">📐</span><span>Formas<small>Linha reta, retângulo e círculo</small></span></button>
    <button class="mi" data-mn="tf"><span class="i">✥</span><span>Mover, girar e redimensionar<small>A camada escolhida</small></span></button>
    <button class="mi" data-mn="adj"><span class="i">🎛️</span><span>Ajustar cores<small>Matiz, brilho, contraste, desfoque</small></span></button>
    <button class="mi" data-mn="photo"><span class="i">📷</span><span>Importar foto<small>Para copiar por cima ou usar de base</small></span></button>
    <div class="sep"></div>
    <button class="mi" data-mn="png"><span class="i">🖼️</span><span>Salvar como imagem (PNG)<small>Vai para a galeria ou compartilha</small></span></button>
    <button class="mi" data-mn="pngT"><span class="i">🔳</span><span>PNG sem fundo<small>Transparente, bom para figurinhas</small></span></button>
    <button class="mi" data-mn="jpg"><span class="i">📸</span><span>Salvar como JPG<small>Arquivo menor</small></span></button>
    <div class="sep"></div>
    <button class="mi" data-mn="fit"><span class="i">🔍</span><span>Centralizar o desenho</span></button>
    <button class="mi" data-mn="bare"><span class="i">🫥</span><span>Esconder botões<small>Toque no ◉ para voltar</small></span></button>
    <button class="mi" data-mn="fs"><span class="i">⛶</span><span>Tela cheia</span></button>
    <div class="sep"></div>
    <span class="lbl">Caneta e dedo</span>
    <div class="row2" style="margin-top:0">Dedo desenha?<span style="flex:1"></span><div class="seg" style="width:150px"><button data-fd="1" aria-pressed="${ST.fingerDraw}">Sim</button><button data-fd="0" aria-pressed="${!ST.fingerDraw}">Não</button></div></div>
    <div class="row2">Botão da S Pen<span style="flex:1"></span><select id="pb" style="height:36px;border-radius:10px;background:var(--pn2);border:0;padding:0 8px;font-weight:600"><option value="erase" ${ST.penBtn === 'erase' ? 'selected' : ''}>Borracha</option><option value="pick" ${ST.penBtn === 'pick' ? 'selected' : ''}>Conta-gotas</option><option value="none" ${ST.penBtn === 'none' ? 'selected' : ''}>Nada</option></select></div>
    <div class="row2">Pressão<span style="flex:1"></span><div class="seg" style="width:210px">${[[.6, 'Leve'], [1, 'Normal'], [1.7, 'Firme']].map(([v, n]) => `<button data-cv="${v}" aria-pressed="${ST.curve === v}">${n}</button>`).join('')}</div></div>
    <div class="row2">Barra lateral<span style="flex:1"></span><div class="seg" style="width:180px"><button data-rt="0" aria-pressed="${!ST.right}">Esquerda</button><button data-rt="1" aria-pressed="${!!ST.right}">Direita</button></div></div>
    <p class="mixtip">✌️ 2 dedos: zoom e girar · toque com 2 dedos = desfazer · 3 dedos = refazer.<br>Criado por Daniel Loquetti.</p>`, p => {
    p.addEventListener('click', e => {
      let b;
      if ((b = e.target.closest('[data-sy]'))) { ST.sym = b.dataset.sy; saveST(); p.querySelectorAll('[data-sy]').forEach(x => x.setAttribute('aria-pressed', x === b)); req(); return; }
      if ((b = e.target.closest('[data-fd]'))) { ST.fingerDraw = b.dataset.fd === '1'; saveST(); p.querySelectorAll('[data-fd]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
      if ((b = e.target.closest('[data-cv]'))) { ST.curve = +b.dataset.cv; saveST(); p.querySelectorAll('[data-cv]').forEach(x => x.setAttribute('aria-pressed', x === b)); return; }
      if ((b = e.target.closest('[data-rt]'))) { ST.right = b.dataset.rt === '1'; saveST(); p.querySelectorAll('[data-rt]').forEach(x => x.setAttribute('aria-pressed', x === b)); toolUI(); return; }
      if (!(b = e.target.closest('[data-mn]'))) return; const m = b.dataset.mn; closePnl();
      if (m === 'shape') { ST.tool = 'shape'; saveST(); toolUI(); railUI(); toast('📐 Arraste na tela para desenhar a forma'); }
      if (m === 'tf') startTF(); if (m === 'adj') startADJ(); if (m === 'photo') { if (D.layers.length >= maxLayers()) toast('Máximo de camadas'); else importPhoto(); }
      if (m === 'png' || m === 'pngT' || m === 'jpg') exportImg(m);
      if (m === 'fit') fitView(); if (m === 'bare') { $('#ed').classList.add('bare'); $('#bShow').hidden = false; }
      if (m === 'fs') { const d = document.documentElement; (document.fullscreenElement ? document.exitFullscreen() : d.requestFullscreen && d.requestFullscreen()).catch?.(() => {}); }
      if (m === 'ren') renameDoc();
    });
    p.querySelector('#pb').onchange = e => { ST.penBtn = e.target.value; saveST(); };
  }, true);
}
$('#bMenu').onclick = () => pnlKind === 'menu' ? closePnl() : menuPanel();
$('#bShow').onclick = () => { $('#ed').classList.remove('bare'); $('#bShow').hidden = true; };
function renameDoc() { sheet(`<h3>Nome do desenho</h3><input class="fld" id="rn" maxlength="40" value="${esc(D.name)}"><div class="brow"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="rok">Salvar</button></div>`, (sh, close) => { const i = sh.querySelector('#rn'); setTimeout(() => i.select(), 200); sh.querySelector('#rok').onclick = () => { D.name = i.value.trim() || D.name; touchDoc(); close(); }; }); }
async function exportImg(m) {
  const c = mkC(D.w, D.h), x = c.getContext('2d'); if (m === 'jpg') { x.fillStyle = D.bg || '#ffffff'; x.fillRect(0, 0, D.w, D.h); }
  else if (m === 'png' && D.bg && D.bgOn !== false) { x.fillStyle = D.bg; x.fillRect(0, 0, D.w, D.h); }
  for (const L of D.layers) if (L.vis) { x.globalAlpha = L.op; x.globalCompositeOperation = L.blend; x.drawImage(L.c, 0, 0); }
  const type = m === 'jpg' ? 'image/jpeg' : 'image/png', blob = await new Promise(r => c.toBlob(r, type, .92)), name = (D.name || 'desenho').replace(/[\\/:*?"<>|]/g, '-') + (m === 'jpg' ? '.jpg' : '.png');
  const file = new File([blob], name, { type });
  try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: D.name }); return; } } catch (e) { if (e && e.name === 'AbortError') return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 800); toast('Imagem salva ⬇️');
}

/* ---------- novas ferramentas: degradê, recortar, texto ---------- */
function drawGrad() {
  const k = Sk, [r, g, b] = hex2rgb(k.hex); scx.setTransform(1, 0, 0, 1, 0, 0); scx.globalAlpha = 1; scx.clearRect(0, 0, D.w, D.h);
  const dist = Math.hypot(k.x - k.x0, k.y - k.y0); if (dist < 2) return;
  const gr = ST.gradType === 'radial' ? scx.createRadialGradient(k.x0, k.y0, 0, k.x0, k.y0, dist) : scx.createLinearGradient(k.x0, k.y0, k.x, k.y);
  const end = ST.gradEnd === 'white' ? '#ffffff' : ST.gradEnd === 'black' ? '#000000' : ST.gradEnd === 'col2' ? (ST.recents.find(c => c !== k.hex) || '#ffffff') : `rgba(${r},${g},${b},0)`;
  gr.addColorStop(0, k.hex); gr.addColorStop(1, end); scx.fillStyle = gr; scx.fillRect(0, 0, D.w, D.h); k.bb = [0, 0, D.w, D.h]; req();
}
function finishLasso(k) {
  const pth = k.path; if (pth.length < 4) return; const L = curL();
  let area = 0; for (let i = 0; i < pth.length; i++) { const a = pth[i], b = pth[(i + 1) % pth.length]; area += a[0] * b[1] - b[0] * a[1]; } if (Math.abs(area) / 2 < 64) return;
  if (D.layers.length >= maxLayers()) { toast('Máximo de camadas: junte algumas antes de recortar'); return; }
  const clip = ctx => { ctx.beginPath(); pth.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.closePath(); ctx.clip(); };
  const nl = newLayer(ST.lassoCopy ? 'Cópia' : 'Recorte'); nl.op = L.op; nl.blend = L.blend;
  nl.x.save(); clip(nl.x); nl.x.drawImage(L.c, 0, 0); nl.x.restore();
  const before = ST.lassoCopy ? null : L.x.getImageData(0, 0, D.w, D.h);
  if (!ST.lassoCopy) { L.x.save(); clip(L.x); L.x.clearRect(0, 0, D.w, D.h); L.x.restore(); }
  const afterI = before && L.x.getImageData(0, 0, D.w, D.h), at = D.cur + 1;
  D.layers.splice(at, 0, nl); D.cur = at; L.dirty = true;
  pushUndo({ u: () => { if (before) { L.x.putImageData(before, 0, 0); L.dirty = true; } D.layers.splice(D.layers.indexOf(nl), 1); D.cur = Math.max(0, D.layers.indexOf(L)); },
    r: () => { if (afterI) { L.x.putImageData(afterI, 0, 0); L.dirty = true; } D.layers.splice(D.layers.indexOf(L) + 1, 0, nl); D.cur = D.layers.indexOf(nl); nl.dirty = true; }, bytes: D.w * D.h * (before ? 12 : 4) });
  touchDoc(); startTF(); if (TF) toast(ST.lassoCopy ? '📑 Copiado! Arraste para mover a cópia' : '✂️ Recortado! Arraste para mover · 2 dedos giram e aumentam');
  else { undo(); toast('Não tinha desenho dentro do recorte'); }
}
const FONTS = [['Outfit, sans-serif', 'Moderna'], ['Georgia, "Times New Roman", serif', 'Clássica'], ['"Comic Sans MS", "Comic Neue", "Chalkboard SE", cursive', 'Divertida'], ['Impact, "Arial Black", "Roboto Condensed", sans-serif', 'Impacto'], ['"Brush Script MT", "Segoe Script", "Dancing Script", cursive', 'Manuscrita'], ['"Courier New", ui-monospace, monospace', 'Máquina']];
function textDialog(x, y) {
  if (D.layers.length >= maxLayers()) { toast('Máximo de camadas: junte algumas antes'); return; }
  let font = ST.font || FONTS[0][0], size = ST.tsize || Math.round(D.w / 12), bold = ST.tbold ?? true, outline = !!ST.toutline;
  sheet(`<h3>🔤 Texto</h3><textarea class="fld" id="tx" rows="3" style="height:auto;padding:12px 14px;resize:none" placeholder="Escreva aqui…"></textarea>
    <span class="lbl">Letra</span><div class="chips" id="tf" style="margin-top:0">${FONTS.map(([f, n]) => `<button class="chip" data-f='${f}' aria-pressed="${f === font}" style="font-family:${f.replace(/"/g, "'")}">${n}</button>`).join('')}</div>
    <div class="row2">Tamanho<input type="range" id="ts" min="12" max="${Math.round(D.w / 2.5)}" value="${size}"><b id="tsv" style="width:46px;text-align:right">${size}</b></div>
    <div class="chips"><button class="chip" id="tb" aria-pressed="${bold}">𝐁 Negrito</button><button class="chip" id="to" aria-pressed="${outline}">◌ Contorno</button><span class="chip" style="gap:8px">Cor <i style="width:20px;height:20px;border-radius:50%;background:${ST.col};box-shadow:0 0 0 1.5px #fff"></i></span></div>
    <div id="tprev" style="margin-top:12px;min-height:50px;padding:10px;border-radius:14px;background:${D.bg || '#fff'};color:${ST.col};font-size:26px;overflow:hidden;white-space:pre-wrap;word-break:break-word"></div>
    <div class="brow"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="tok">Colocar ✓</button></div>`, (sh, close) => {
    const q = s => sh.querySelector(s), tx = q('#tx'); setTimeout(() => tx.focus(), 250);
    const prev = () => { const p = q('#tprev'); p.textContent = tx.value || 'Seu texto'; p.style.fontFamily = font.replace(/"/g, "'"); p.style.fontWeight = bold ? 800 : 500; p.style.webkitTextStroke = outline ? `1.5px ${contrastOf(ST.col)}` : ''; };
    tx.oninput = prev; prev();
    q('#tf').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; font = b.dataset.f; sh.querySelectorAll('#tf .chip').forEach(z => z.setAttribute('aria-pressed', z === b)); prev(); };
    q('#ts').oninput = e => { size = +e.target.value; q('#tsv').textContent = size; };
    q('#tb').onclick = () => { bold = !bold; q('#tb').setAttribute('aria-pressed', bold); prev(); };
    q('#to').onclick = () => { outline = !outline; q('#to').setAttribute('aria-pressed', outline); prev(); };
    q('#tok').onclick = () => {
      const t = tx.value.replace(/\s+$/, ''); if (!t) { toast('Escreva alguma coisa'); return; }
      Object.assign(ST, { font, tsize: size, tbold: bold, toutline: outline }); saveST(); close();
      const nl = newLayer('Texto'), c = nl.x; c.font = `${bold ? 800 : 500} ${size}px ${font}`; c.textBaseline = 'top'; c.lineJoin = 'round';
      t.split('\n').forEach((ln, i) => { const yy = y + i * size * 1.18; if (outline) { c.lineWidth = Math.max(2, size * .14); c.strokeStyle = contrastOf(ST.col); c.strokeText(ln, x, yy); } c.fillStyle = ST.col; c.fillText(ln, x, yy); });
      const at = D.cur + 1; D.layers.splice(at, 0, nl); D.cur = at;
      pushUndo({ u: () => { D.layers.splice(D.layers.indexOf(nl), 1); }, r: () => { D.layers.splice(at, 0, nl); D.cur = at; nl.dirty = true; }, bytes: D.w * D.h * 4 });
      touchDoc(); addRecent(ST.col); startTF(); toast('Arraste para posicionar · 2 dedos giram e aumentam');
    };
  });
}
const contrastOf = hex => { const [r, g, b] = hex2rgb(hex); return r * .299 + g * .587 + b * .114 > 150 ? '#000000' : '#ffffff'; };

/* ---------- barra de ferramentas de baixo ---------- */
const DOCK = [['paint', '🖌️', 'Pincel'], ['smudge', '👆', 'Borrar'], ['erase', '🧽', 'Borracha'], ['fill', '🪣', 'Balde'], ['pick', '💧', 'Pegar cor'], ['shape', '📐', 'Formas'], ['ruler', '📏', 'Régua'], ['grid', '▦', 'Grade'], ['text', '🔤', 'Texto'], ['grad', '🌈', 'Degradê'], ['lasso', '✂️', 'Recortar'], ['move', '✥', 'Mover'], ['sym', '❋', 'Simetria'], ['photo', '📷', 'Foto'], ['adj', '🎛️', 'Ajustar'], ['lay', '🗂️', 'Camadas']];
const BT = ['paint', 'smudge', 'erase'];
function dockTools() { $('#dTools').innerHTML = DOCK.map(([k, e, n]) => `<button class="dt" data-dt="${k}">${e}<small>${n}</small></button>`).join(''); dockMark(); }
function dockMark() { document.querySelectorAll('#dTools .dt').forEach(b => { const k = b.dataset.dt; b.classList.toggle('on', k === 'pick' ? pickMode : k === 'move' ? !!TF : k === 'adj' ? !!ADJ : k === 'sym' ? ST.sym !== 'off' : k === 'ruler' ? !!(D && D.rul && D.rul.on) : k === 'grid' ? !!ST.grid : k === 'lay' ? pnlKind === 'lay' : k === ST.tool && !pickMode); }); }
let dockBrFor = '';
function dockTop() {
  const tk = toolKey(), cols = [...new Set([...ST.recents, ...ST.mine])].slice(0, 12);
  const brs = dockBrFor === tk ? null : BR.map(b => `<button class="db" data-db="${b.id}"><canvas></canvas>${b.n}</button>`).join('');
  if (brs != null) { $('#dBrs').innerHTML = brs; dockBrFor = tk; $('#dBrs').querySelectorAll('.db').forEach(bt => previewStroke(bt.querySelector('canvas'), BRI[bt.dataset.db], tk, 13)); }
  $('#dBrs').querySelectorAll('.db').forEach(b => b.classList.toggle('on', b.dataset.db === ST.b[tk] && BT.includes(ST.tool)));
  $('#dCols').innerHTML = `<button class="dc dcur" data-dcol="open" style="--c:${ST.col}" aria-label="Escolher cor"></button>${cols.map(c => `<button class="dc ${c === ST.col ? 'on' : ''}" data-dcol="${c}" style="--c:${c}"></button>`).join('')}`;
}
$('#dock').addEventListener('click', e => {
  let b;
  if ((b = e.target.closest('[data-dcol]'))) { if (b.dataset.dcol === 'open') { pnlKind === 'col' ? closePnl() : colorPanel(); } else setColor(b.dataset.dcol); dockTop(); return; }
  if ((b = e.target.closest('[data-db]'))) { const tk = BT.includes(ST.tool) ? ST.tool : 'paint'; ST.b[tk] = b.dataset.db; saveST(); if (!BT.includes(ST.tool)) setTool('paint'); railUI(); dockTop(); if (pnlKind === 'brush') brushPanel(); return; }
  if (!(b = e.target.closest('[data-dt]'))) return; const k = b.dataset.dt;
  if (TF || ADJ) { if (k === 'move' || k === 'adj') return; toast('Primeiro toque em Aplicar ✓ ou Cancelar'); return; }
  if (k === 'pick') { $('#bPick').click(); dockMark(); return; }
  if (k === 'move') { closePnl(); startTF(); dockMark(); return; }
  if (k === 'adj') { closePnl(); startADJ(); dockMark(); return; }
  if (k === 'photo') { if (D.layers.length >= maxLayers()) toast('Máximo de camadas'); else importPhoto(); return; }
  if (k === 'lay') { $('#bLay').click(); dockMark(); return; }
  if (k === 'sym') { symPanel(); return; }
  if (k === 'ruler') { toggleRuler(); dockMark(); return; }
  if (k === 'grid') { gridPanel(); return; }
  if (pickMode) { pickMode = false; $('#bPick').classList.remove('on'); }
  setTool(k);
  const tips = { shape: '📐 Arraste na tela para fazer a forma', text: '🔤 Toque onde quer escrever', grad: '🌈 Arraste para fazer o degradê', lasso: '✂️ Contorne o que quer recortar' }; if (tips[k] && ST.tool === k) toast(tips[k]);
});
function symPanel() {
  const sy = [['off', 'Sem simetria'], ['v', '↔ Espelho'], ['q', '✚ 4 lados'], ['m6', '❋ Mandala 6'], ['m8', '✺ Mandala 8']];
  openPnl('sym', `<div class="ph"><h3>❋ Simetria</h3></div><div class="chips" style="margin-top:0">${sy.map(([k, n]) => `<button class="chip" data-sy="${k}" aria-pressed="${ST.sym === k}">${n}</button>`).join('')}</div><p class="mixtip">O que você desenha de um lado aparece espelhado do outro. Ótimo para rostos, mandalas e logotipos.</p>`, p => p.addEventListener('click', e => { const b = e.target.closest('[data-sy]'); if (!b) return; ST.sym = b.dataset.sy; saveST(); closePnl(); dockMark(); req(); toast(ST.sym === 'off' ? 'Simetria desligada' : 'Simetria ligada ❋'); }));
}

/* ---------- régua, grade e linhas retas ---------- */
const RUL = () => { if (!D.rul) D.rul = { on: false, x: D.w / 2, y: D.h / 2, a: 0 }; return D.rul; };
const gridSize = () => ST.grid ? Math.max(4, Math.round(Math.min(D.w, D.h) / ST.grid)) : 0;
const snapGrid = (x, y) => { const g = gridSize(); return g ? [Math.round(x / g) * g, Math.round(y / g) * g] : [x, y]; };
function snapAngle(x0, y0, x, y) {
  if (ST.snapAng === false) return [x, y]; const d = Math.hypot(x - x0, y - y0); if (d < 1) return [x, y];
  const st = Math.PI / 12, a = Math.round(Math.atan2(y - y0, x - x0) / st) * st; return [x0 + Math.cos(a) * d, y0 + Math.sin(a) * d];
}
const degOf = (x0, y0, x, y) => Math.round(((-Math.atan2(y - y0, x - x0) * 180 / Math.PI) % 360 + 360) % 360);
function rulDist(x, y) { const R = RUL(), ux = Math.cos(R.a), uy = Math.sin(R.a); return Math.abs((x - R.x) * -uy + (y - R.y) * ux); }
function rulProj(x, y) { const R = RUL(), ux = Math.cos(R.a), uy = Math.sin(R.a), t = (x - R.x) * ux + (y - R.y) * uy; return [R.x + ux * t, R.y + uy * t]; }
const nearRuler = (sx, sy) => { if (!D || !RUL().on) return false; const [x, y] = toDoc(sx, sy); return rulDist(x, y) * view.s < 34; };
function drawGuides() {
  const g = gridSize();
  if (g) { cx.save(); cx.beginPath(); cx.rect(0, 0, D.w, D.h); cx.clip(); cx.lineWidth = 1 / view.s; cx.beginPath(); for (let x = g; x < D.w; x += g) { cx.moveTo(x, 0); cx.lineTo(x, D.h); } for (let y = g; y < D.h; y += g) { cx.moveTo(0, y); cx.lineTo(D.w, y); } cx.strokeStyle = 'rgba(99,102,241,.28)'; cx.stroke();
    cx.beginPath(); cx.moveTo(D.w / 2, 0); cx.lineTo(D.w / 2, D.h); cx.moveTo(0, D.h / 2); cx.lineTo(D.w, D.h / 2); cx.strokeStyle = 'rgba(99,102,241,.5)'; cx.stroke(); cx.restore(); }
  const R = RUL(); if (!R.on) return;
  const hb = 34 / view.s, Lh = Math.hypot(D.w, D.h) * 2; cx.save(); cx.translate(R.x, R.y); cx.rotate(R.a);
  cx.fillStyle = 'rgba(167,139,250,.13)'; cx.fillRect(-Lh, -hb, Lh * 2, hb * 2); cx.lineWidth = 2.2 / view.s; cx.strokeStyle = '#7c3aed'; cx.strokeRect(-Lh, -hb, Lh * 2, hb * 2);
  const tk = Math.max(10, Math.round(25 / view.s / 10) * 10); cx.beginPath(); for (let t = -Math.floor(Lh / tk) * tk; t <= Lh; t += tk) { const big = Math.round(t / tk) % 5 === 0, l = (big ? 14 : 7) / view.s; cx.moveTo(t, -hb); cx.lineTo(t, -hb + l); cx.moveTo(t, hb); cx.lineTo(t, hb - l); } cx.stroke();
  cx.setLineDash([8 / view.s, 6 / view.s]); cx.strokeStyle = '#7c3aed'; cx.lineWidth = 1.6 / view.s; cx.beginPath(); cx.moveTo(-Lh, 0); cx.lineTo(Lh, 0); cx.stroke(); cx.setLineDash([]);
  cx.rotate(-R.a); cx.fillStyle = '#7c3aed'; cx.beginPath(); cx.arc(0, 0, 7 / view.s, 0, 7); cx.fill(); cx.restore();
}
// segurar a caneta parada no fim do risco = vira linha reta
function holdCheck(sx, sy) {
  const k = Sk; if (!k || k.mode !== 'build' || k.kind !== 'build' || k.straight) return;
  if (!k.hold || Math.hypot(sx - k.hold.x, sy - k.hold.y) > 5) { clearTimeout(k.holdT); k.hold = { x: sx, y: sy }; k.holdT = setTimeout(() => { if (Sk !== k) return; const [x, y] = [k.rx ?? k.x0, k.ry ?? k.y0]; if (Math.hypot(x - k.x0, y - k.y0) * view.s < 25) return; k.straight = true; k.ex = x; k.ey = y; redrawStraight(); try { navigator.vibrate && navigator.vibrate(15); } catch (e) {} hud(null, '📏 Linha reta! Mexa para ajustar'); }, 520); }
}
function redrawStraight() {
  const k = Sk; let [x, y] = snapAngle(k.x0, k.y0, k.ex, k.ey); scx.setTransform(1, 0, 0, 1, 0, 0); scx.globalAlpha = 1; scx.clearRect(0, 0, D.w, D.h); k.bb = [1e9, 1e9, -1e9, -1e9];
  const d = Math.hypot(x - k.x0, y - k.y0), p = Math.max(.5, k.lp), step = Math.max(.35, k.size * (k.b.minS != null ? k.b.minS + (1 - k.b.minS) * pcurve(p) : 1) * k.b.sp), n = Math.max(1, Math.ceil(d / step));
  if (k.clip) { scx.save(); clipHalf(scx, k.clip); }
  for (let i = 0; i <= n; i++) placeDab(scx, k.b, k.x0 + (x - k.x0) * i / n, k.y0 + (y - k.y0) * i / n, p, k.hex, false, 0, k.bb);
  if (k.clip) scx.restore();
  k.lx = x; k.ly = y; k.rx = x; k.ry = y; hud(null, `${degOf(k.x0, k.y0, x, y)}°`); req();
}
function gridPanel() {
  const opts = [[0, 'Sem grade'], [8, 'Grande'], [16, 'Média'], [32, 'Pequena'], [64, 'Bem pequena']];
  openPnl('grid', `<div class="ph"><h3>▦ Grade</h3></div><div class="chips" style="margin-top:0">${opts.map(([v, n]) => `<button class="chip" data-gr="${v}" aria-pressed="${(ST.grid || 0) === v}">${n}</button>`).join('')}</div>
    <p class="mixtip">Com a grade ligada, as <b>Formas</b> (linha, retângulo, círculo) grudam nos cruzamentos: as linhas ficam certinhas, uma embaixo da outra. A grade não aparece na imagem salva.</p>`, p => p.addEventListener('click', e => { const b = e.target.closest('[data-gr]'); if (!b) return; ST.grid = +b.dataset.gr; saveST(); closePnl(); req(); toast(ST.grid ? '▦ Grade ligada: as formas grudam nela' : 'Grade desligada'); }));
}
function toggleRuler() { const R = RUL(); R.on = !R.on; if (R.on) { const [cxd, cyd] = toDoc(innerWidth / 2, innerHeight / 2 - 40); R.x = clamp(cxd, 0, D.w); R.y = clamp(cyd, 0, D.h); if (BT.includes(ST.tool) === false) { ST.tool = 'paint'; saveST(); toolUI(); railUI(); } toast('📏 O pincel e a borracha param na borda da régua · arraste a régua com o dedo'); } modeBar(); req(); }
let rulDrag = null;
// régua de verdade: o traço fica do lado em que começou e para na borda
function rulSide(x, y) { const R = RUL(), nx = -Math.sin(R.a), ny = Math.cos(R.a), d = (x - R.x) * nx + (y - R.y) * ny, sg = d >= 0 ? 1 : -1, hb = 34 / view.s; return { ox: R.x + nx * sg * hb, oy: R.y + ny * sg * hb, nx: nx * sg, ny: ny * sg }; }
function clampSide(c, x, y) { const s = (x - c.ox) * c.nx + (y - c.oy) * c.ny; return s < 0 ? [x - c.nx * s, y - c.ny * s] : [x, y]; }
function clipHalf(ctx, c) { const L = 1e5, tx = -c.ny, ty = c.nx; ctx.beginPath(); ctx.moveTo(c.ox + tx * L, c.oy + ty * L); ctx.lineTo(c.ox - tx * L, c.oy - ty * L); ctx.lineTo(c.ox - tx * L + c.nx * L, c.oy - ty * L + c.ny * L); ctx.lineTo(c.ox + tx * L + c.nx * L, c.oy + ty * L + c.ny * L); ctx.closePath(); ctx.clip(); }

/* ---------- avisos e folhas ---------- */
let tT = null;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tT); tT = setTimeout(() => t.classList.remove('on'), 2300); }
function sheet(html, bind) { const ov = document.createElement('div'); ov.className = 'ov'; ov.innerHTML = `<div class="sheet"><div class="grab"></div>${html}</div>`; $('#sheets').appendChild(ov); const close = () => ov.remove(); ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-close]')) close(); }); bind && bind(ov.querySelector('.sheet'), close); return close; }
function confirmBox(t, msg, ok, fn) { sheet(`<h3>${t}</h3><p class="sub">${msg}</p><div class="brow"><button class="btn ghost" data-close>Cancelar</button><button class="btn red" data-ok>${ok}</button></div>`, (sh, close) => sh.querySelector('[data-ok]').onclick = () => { close(); fn(); }); }

/* ---------- guardar (IndexedDB) ---------- */
const db = { h: null,
  open() { return new Promise((ok, no) => { const r = indexedDB.open('atelie', 1); r.onupgradeneeded = () => { r.result.createObjectStore('meta'); r.result.createObjectStore('px'); }; r.onsuccess = () => ok(this.h = r.result); r.onerror = () => no(r.error); }); },
  req(st, mode, fn) { return new Promise((ok, no) => { const t = this.h.transaction(st, mode), q = fn(t.objectStore(st)); t.oncomplete = () => ok(q && q.result); t.onerror = () => no(t.error); }); },
  get(st, k) { return this.req(st, 'readonly', s => s.get(k)); }, put(st, k, v) { return this.req(st, 'readwrite', s => s.put(v, k)); }, del(st, k) { return this.req(st, 'readwrite', s => s.delete(k)); }, all(st) { return this.req(st, 'readonly', s => s.getAll()); }
};
let saveT = null, saving = Promise.resolve();
function touchDoc() { if (!D) return; D.updated = Date.now(); D.changed = true; clearTimeout(saveT); saveT = setTimeout(saveDoc, 1800); }
function thumbOf() { const k = Math.min(1, 420 / Math.max(D.w, D.h)), c = mkC(Math.max(1, Math.round(D.w * k)), Math.max(1, Math.round(D.h * k))), x = c.getContext('2d'); x.fillStyle = D.bg && D.bgOn !== false ? D.bg : '#ffffff'; x.fillRect(0, 0, c.width, c.height); x.scale(k, k); for (const L of D.layers) if (L.vis) { x.globalAlpha = L.op; x.globalCompositeOperation = L.blend; x.drawImage(L.c, 0, 0); } return c.toDataURL('image/jpeg', .8); }
function saveDoc() {
  clearTimeout(saveT); if (!D || !D.changed || !db.h) return saving; const doc = D; doc.changed = false;
  saving = saving.then(async () => {
    for (const L of doc.layers) if (L.dirty) { L.dirty = false; const b = await new Promise(r => L.c.toBlob(r, 'image/png')); await db.put('px', doc.id + ':' + L.id, b); }
    for (const id of doc.allIds || []) if (!doc.layers.some(L => L.id === id)) await db.del('px', doc.id + ':' + id).catch(() => {});
    await db.put('meta', doc.id, { id: doc.id, name: doc.name, w: doc.w, h: doc.h, bg: doc.bg, bgOn: doc.bgOn, created: doc.created, updated: doc.updated, thumb: thumbOf(), layers: doc.layers.map(L => ({ id: L.id, name: L.name, op: L.op, blend: L.blend, vis: L.vis, lock: L.lock })), all: doc.allIds = doc.layers.map(L => L.id) });
  }).catch(e => { toast('⚠️ Não consegui salvar: memória cheia?'); });
  return saving;
}
addEventListener('visibilitychange', () => { if (document.hidden) saveDoc(); });
addEventListener('pagehide', () => saveDoc());

/* ---------- abrir / criar ---------- */
function setupDoc(d) {
  D = d; sc = mkC(D.w, D.h); scx = sc.getContext('2d'); tmp = mkC(D.w, D.h); tmpx = tmp.getContext('2d', { willReadFrequently: true }); bc = mkC(D.w, D.h); bcx = bc.getContext('2d', { willReadFrequently: true });
  UN = []; RE = []; unBytes = 0; TF = null; ADJ = null; Sk = null; P.clear();
  $('#gal').hidden = true; $('#ed').hidden = false; closePnl(); dockBrFor = ''; dockTools(); toolUI(); railUI(); undoUI(); fitView(); history.pushState({ ed: 1 }, '');
}
async function openDoc(id) {
  const m = await db.get('meta', id); if (!m) return; toast('Abrindo…');
  const d = { id: m.id, name: m.name, w: m.w, h: m.h, bg: m.bg, bgOn: m.bgOn, created: m.created, updated: m.updated, cur: 0, layers: [], allIds: m.all || [] }; D = d;
  for (const l of m.layers) { const c = mkC(m.w, m.h), L = { id: l.id, name: l.name, c, x: c.getContext('2d'), op: l.op, blend: l.blend, vis: l.vis, lock: l.lock, dirty: false }; const b = await db.get('px', m.id + ':' + l.id); if (b) { try { const bm = await createImageBitmap(b); L.x.drawImage(bm, 0, 0); bm.close && bm.close(); } catch (e) {} } d.layers.push(L); }
  d.cur = d.layers.length - 1; d.removed = (m.all || []).filter(x => !d.layers.some(L => L.id === x)); setupDoc(d);
}
function newDoc(w, h, bg, name) {
  const d = { id: uid(), name: name || 'Desenho ' + new Date().toLocaleDateString('pt-BR'), w, h, bg, bgOn: !!bg, created: Date.now(), updated: Date.now(), cur: 0, layers: [], changed: true }; D = d;
  d.layers.push(newLayer('Camada 1')); setupDoc(d); saveDoc();
}
function newDialog() {
  const W = Math.round(Math.min(screen.width, screen.height) * Math.min(2, DPR())), H = Math.round(Math.max(screen.width, screen.height) * Math.min(2, DPR())), k = Math.min(1, 2400 / H);
  const SZ = [['tela', 'Tela do celular', Math.round(W * k), Math.round(H * k)], ['quad', 'Quadrado', 2048, 2048], ['a4', 'Folha A4', 1754, 2480], ['pais', 'Paisagem', 2560, 1440], ['post', 'Post (4:5)', 1600, 2000], ['peq', 'Pequeno', 1080, 1080]];
  const BGS = [['#ffffff', 'Branco'], ['#f5efe0', 'Papel'], ['#1a1a1f', 'Preto'], ['', 'Sem fundo']];
  let s = 'tela', bg = '#ffffff';
  sheet(`<h3>Nova tela</h3><p class="sub">Escolha o tamanho do desenho</p><div class="sizes">${SZ.map(([k, n, w, h]) => { const m = Math.max(w, h); return `<button data-s="${k}" aria-pressed="${k === s}"><i style="--w:${w / m};--h:${h / m}"></i><span><b>${n}</b><small>${w} × ${h}</small></span></button>`; }).join('')}</div>
    <span class="lbl">Fundo</span><div class="bgs">${BGS.map(([c, n]) => `<button data-bg="${c}" aria-pressed="${c === bg}"><i style="--c:${c || 'repeating-conic-gradient(#ccc 0 25%,#fff 0 50%) 0 0/10px 10px'}"></i>${n}</button>`).join('')}</div>
    <div class="brow"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="nok">Criar 🎨</button></div>`, (sh, close) => {
    sh.addEventListener('click', e => { let b; if ((b = e.target.closest('[data-s]'))) { s = b.dataset.s; sh.querySelectorAll('[data-s]').forEach(x => x.setAttribute('aria-pressed', x === b)); } if ((b = e.target.closest('[data-bg]'))) { bg = b.dataset.bg; sh.querySelectorAll('[data-bg]').forEach(x => x.setAttribute('aria-pressed', x === b)); } });
    sh.querySelector('#nok').onclick = () => { const z = SZ.find(x => x[0] === s); close(); newDoc(z[2], z[3], bg || null); };
  });
}
async function toGallery() { if (D) { await saveDoc(); } D = null; closePnl(); $('#ed').hidden = true; $('#gal').hidden = false; gallery(); }
$('#bGal').onclick = () => history.state && history.state.ed ? history.back() : toGallery();
addEventListener('popstate', () => { if (D) toGallery(); });
async function gallery() {
  const arts = (await db.all('meta').catch(() => [])).sort((a, b) => b.updated - a.updated), el = $('#arts');
  el.innerHTML = arts.length ? arts.map(a => `<div class="art" data-open="${a.id}"><img class="th" src="${a.thumb || ''}" alt=""><div class="in"><div><b>${esc(a.name)}</b><small>${new Date(a.updated).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short' })} · ${a.w}×${a.h}</small></div><button class="mo" data-mo="${a.id}" aria-label="Opções">⋯</button></div></div>`).join('')
    : `<div class="gempty"><b>🎨</b>Sua galeria está vazia.<br>Crie uma tela e comece a desenhar com a S Pen ou com o dedo.<br><button class="gbtn" data-new>＋ Criar minha primeira tela</button></div>`;
}
$('#arts').addEventListener('click', e => {
  if (e.target.closest('[data-new]')) { newDialog(); return; }
  const mo = e.target.closest('[data-mo]'); if (mo) { artMenu(mo.dataset.mo); return; }
  const o = e.target.closest('[data-open]'); if (o) openDoc(o.dataset.open);
});
async function artMenu(id) {
  const m = await db.get('meta', id); if (!m) return;
  sheet(`<h3>${esc(m.name)}</h3><p class="sub">${m.w} × ${m.h} · ${plural(m.layers.length, 'camada', 'camadas')}</p>
    <button class="mi" data-x="open"><span class="i">🖌️</span><span>Abrir</span></button><button class="mi" data-x="ren"><span class="i">✏️</span><span>Renomear</span></button><button class="mi" data-x="dup"><span class="i">📑</span><span>Duplicar</span></button><button class="mi" data-x="del" style="color:#fb7185"><span class="i">🗑️</span><span>Apagar</span></button>`, (sh, close) => sh.addEventListener('click', async e => {
    const b = e.target.closest('[data-x]'); if (!b) return; close(); const x = b.dataset.x;
    if (x === 'open') openDoc(id);
    if (x === 'ren') sheet(`<h3>Renomear</h3><input class="fld" id="rn" maxlength="40" value="${esc(m.name)}"><div class="brow"><button class="btn ghost" data-close>Cancelar</button><button class="btn" id="rok">Salvar</button></div>`, (s2, c2) => { s2.querySelector('#rok').onclick = async () => { m.name = s2.querySelector('#rn').value.trim() || m.name; await db.put('meta', id, m); c2(); gallery(); }; });
    if (x === 'dup') { const nid = uid(); for (const l of m.layers) { const bl = await db.get('px', id + ':' + l.id); if (bl) await db.put('px', nid + ':' + l.id, bl); } await db.put('meta', nid, Object.assign({}, m, { id: nid, name: m.name + ' (cópia)', updated: Date.now(), created: Date.now() })); gallery(); toast('Cópia criada'); }
    if (x === 'del') confirmBox('Apagar desenho?', `“${esc(m.name)}” será apagado para sempre.`, 'Apagar', async () => { for (const l of new Set([...(m.all || []), ...m.layers.map(z => z.id)])) await db.del('px', id + ':' + l).catch(() => {}); await db.del('meta', id); gallery(); toast('Apagado'); });
  }));
}
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
$('#gNew').onclick = newDialog;

db.open().then(gallery).catch(() => { $('#arts').innerHTML = '<div class="gempty"><b>⚠️</b>Não consegui abrir o armazenamento deste navegador.</div>'; });
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) {}
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
window.__atelie = { get view() { return view; }, get D() { return D; }, get UN() { return UN.length; }, mixKM, rgb2hex, hex2rgb, ST };
})();
