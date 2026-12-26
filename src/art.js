// Every painted surface is drawn here with Canvas 2D: no image files are used.
import * as THREE from 'three';
import { rng, lerp, clamp } from './geo.js';

export const PAL = {
  ivory: '#ecd3b2', ink: '#17151a', red: '#c9161c', sun: '#d3231f',
  pinks: ['#f4a7a2', '#ee7f80', '#e4575c', '#f7c3b8', '#d63f47'],
  caseFlower: ['#e4575f', '#ee7078', '#d8434d'],
  bark: '#4a2a25',
};

export function canvas(w, h) {
  const c = self.document ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
  c.width = Math.round(w); c.height = Math.round(h);
  return [c, c.getContext('2d')];
}

export function texture(c, { srgb = true, aniso = 8, repeat = false } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ── Botanical ────────────────────────────────────────────────────────────

export function blossom(ctx, x, y, r, rot = 0, color = '#e4575c', { heart = '#8d1219', stamen = '#ffd9a0', alpha = 1 } = {}) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot); ctx.globalAlpha *= alpha;
  for (let i = 0; i < 5; i++) {
    ctx.save();
    ctx.rotate((i / 5) * Math.PI * 2);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.08);
    ctx.bezierCurveTo(-r * 0.52, -r * 0.3, -r * 0.5, -r * 0.92, -r * 0.13, -r);
    ctx.lineTo(0, -r * 0.86);
    ctx.lineTo(r * 0.13, -r);
    ctx.bezierCurveTo(r * 0.5, -r * 0.92, r * 0.52, -r * 0.3, 0, -r * 0.08);
    ctx.fillStyle = color; ctx.fill();
    ctx.restore();
  }
  if (r > 5) {
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r * 0.6);
    g.addColorStop(0, heart); g.addColorStop(1, heart + '00');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, r * 0.6, 0, 7); ctx.fill();
    ctx.strokeStyle = stamen; ctx.fillStyle = stamen; ctx.lineWidth = Math.max(0.6, r * 0.025);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2, l = r * (i % 2 ? 0.36 : 0.26);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * l, Math.sin(a) * l); ctx.stroke();
      ctx.beginPath(); ctx.arc(Math.cos(a) * l, Math.sin(a) * l, r * 0.04, 0, 7); ctx.fill();
    }
  }
  ctx.restore();
}

export function petal(ctx, x, y, r, rot, color) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, r);
  ctx.bezierCurveTo(-r * 0.8, r * 0.2, -r * 0.6, -r, 0, -r * 0.75);
  ctx.bezierCurveTo(r * 0.6, -r, r * 0.8, r * 0.2, 0, r);
  ctx.fill(); ctx.restore();
}

/** Tapered, slightly gnarled stroke. */
function limb(ctx, pts, w0, w1) {
  const L = [], R = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    const w = lerp(w0, w1, i / (pts.length - 1)) / 2;
    L.push([pts[i][0] + nx * w, pts[i][1] + ny * w]); R.push([pts[i][0] - nx * w, pts[i][1] - ny * w]);
  }
  ctx.beginPath(); ctx.moveTo(...L[0]);
  for (const p of L) ctx.lineTo(...p);
  for (const p of R.reverse()) ctx.lineTo(...p);
  ctx.closePath(); ctx.fill();
}

/** Recursive ink tree; returns every tip so blossoms can be placed on it. */
function growBranch(ctx, r, x, y, ang, len, w, depth, tips, bias = 0, curl = 0.5) {
  const pts = [[x, y]]; let a = ang; const n = 6;
  for (let i = 0; i < n; i++) {
    a += (r() - 0.5) * curl + bias * 0.05;
    x += (Math.cos(a) * len) / n; y += (Math.sin(a) * len) / n;
    pts.push([x, y]);
    if (depth <= 1 && i > 1) tips.push([x, y]);
  }
  limb(ctx, pts, w, w * 0.6);
  tips.push([x, y]);
  if (depth <= 0) return;
  const kids = r() < 0.65 ? 2 : 3;
  for (let i = 0; i < kids; i++) {
    const s = pts[Math.min(n, 3 + Math.floor(r() * 4))];
    growBranch(ctx, r, s[0], s[1], a + (r() - 0.5) * 1.9, len * lerp(0.55, 0.85, r()), w * 0.58, depth - 1, tips, bias, curl);
  }
}

function dressTips(ctx, r, tips, size, density, pinks = PAL.pinks) {
  const all = [];
  for (const [x, y] of tips) for (let i = 0; i < density; i++) all.push([x + (r() - 0.5) * size * 4.4, y + (r() - 0.5) * size * 3.4]);
  // back mass, then crisp flowers
  for (const [x, y] of all) petal(ctx, x, y, size * lerp(0.4, 0.9, r()), r() * 7, pinks[Math.floor(r() * pinks.length)]);
  all.forEach(([x, y], i) => { if (i % 2 === 0) blossom(ctx, x, y, size * lerp(0.6, 1.25, r()), r() * 7, pinks[Math.floor(r() * pinks.length)], { heart: '#a51d25' }); });
}

/**
 * Painted branch for the dark chassis. Path points are 0..1 in canvas space.
 * Large flowers are returned (not drawn) so the model can place real 3D blossoms there.
 */
export function chassisBranch(w, h, path, { seed = 1, flowers = [], thickness = 0.05, twigs = 9, bark = '#5b332b', buds = 1 } = {}) {
  const [c, ctx] = canvas(w, h), r = rng(seed), pts = [];
  for (let i = 0; i < path.length - 1; i++) {
    for (let k = 0; k < 8; k++) {
      const t = k / 8;
      pts.push([(lerp(path[i][0], path[i + 1][0], t) + (r() - 0.5) * 0.006) * w, (lerp(path[i][1], path[i + 1][1], t) + (r() - 0.5) * 0.03) * h]);
    }
  }
  pts.push([path.at(-1)[0] * w, path.at(-1)[1] * h]);
  const m = Math.min(w, h), T = thickness * m;
  ctx.fillStyle = bark;
  limb(ctx, pts, T, T * 0.25);
  ctx.globalAlpha = 0.45; ctx.fillStyle = '#a3604c';
  limb(ctx, pts.map(([x, y]) => [x - T * 0.12, y - T * 0.18]), T * 0.3, T * 0.05);
  ctx.globalAlpha = 1;
  const tips = [];
  for (let i = 0; i < twigs; i++) {
    const at = Math.floor(lerp(2, pts.length - 3, (i + r() * 0.6) / twigs)), p = pts[at], q = pts[at + 1];
    const a = Math.atan2(q[1] - p[1], q[0] - p[0]) + (i % 2 ? 1 : -1) * lerp(0.5, 1.1, r());
    ctx.fillStyle = bark;
    growBranch(ctx, r, p[0], p[1], a, m * lerp(0.1, 0.2, r()), T * 0.5, 1, tips, 0, 0.6);
  }
  const cols = PAL.caseFlower;
  for (const [x, y] of tips) {
    if (r() > 0.42 * buds) continue;
    if (r() < 0.5) petal(ctx, x, y, m * lerp(0.018, 0.034, r()), r() * 7, cols[Math.floor(r() * 3)]);
    else blossom(ctx, x, y, m * lerp(0.03, 0.055, r()), r() * 7, cols[Math.floor(r() * 3)]);
  }
  return { canvas: c, flowers };
}

// ── Landscape ────────────────────────────────────────────────────────────

function wash(ctx, w, h, seed, amt = 0.05) {
  const r = rng(seed);
  for (let i = 0; i < 90; i++) {
    const x = r() * w, y = r() * h, R = lerp(0.08, 0.4, r()) * h;
    const g = ctx.createRadialGradient(x, y, 0, x, y, R);
    const c = r() < 0.5 ? '255,240,215' : '190,120,90';
    g.addColorStop(0, `rgba(${c},${amt * r()})`); g.addColorStop(1, `rgba(${c},0)`);
    ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2);
  }
}

function sun(ctx, x, y, R, seed = 4) {
  const r = rng(seed);
  ctx.save();
  ctx.beginPath(); ctx.arc(x, y, R, 0, 7); ctx.fillStyle = PAL.sun; ctx.fill(); ctx.clip();
  for (let i = 0; i < 60; i++) {
    ctx.fillStyle = r() < 0.5 ? `rgba(255,120,80,${r() * 0.09})` : `rgba(140,0,10,${r() * 0.1})`;
    ctx.beginPath(); ctx.ellipse(x + (r() - 0.5) * 2 * R, y + (r() - 0.5) * 2 * R, R * r() * 0.6, R * r() * 0.12, 0, 0, 7); ctx.fill();
  }
  const g = ctx.createLinearGradient(0, y - R, 0, y + R);
  g.addColorStop(0.55, 'rgba(236,190,160,0)'); g.addColorStop(1, 'rgba(240,190,160,.55)');
  ctx.fillStyle = g; ctx.fillRect(x - R, y - R, R * 2, R * 2);
  ctx.restore();
}

function mountain(ctx, x, base, w, h, color, mist, seed, snow = false) {
  const r = rng(seed), N = 26, top = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, k = 1 - Math.abs(t * 2 - 1);
    top.push([x - w / 2 + t * w, base - h * Math.pow(k, 1.35) * (1 + (i > 0 && i < N ? (r() - 0.5) * 0.16 : 0))]);
  }
  const g = ctx.createLinearGradient(0, base - h, 0, base);
  g.addColorStop(0, color); g.addColorStop(1, mist);
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x - w / 2, base);
  top.forEach((p) => ctx.lineTo(...p)); ctx.lineTo(x + w / 2, base); ctx.fill();
  // dry-brush ridges
  ctx.save(); ctx.clip(); ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const p = top[4 + Math.floor(r() * (N - 8))], dir = p[0] < x ? -1 : 1, l = h * lerp(0.15, 0.5, r());
    ctx.strokeStyle = snow && r() < 0.6 ? `rgba(245,225,205,${0.25 + r() * 0.4})` : `rgba(20,16,20,${0.1 + r() * 0.22})`;
    ctx.lineWidth = h * lerp(0.008, 0.03, r());
    ctx.beginPath(); ctx.moveTo(p[0], p[1]);
    ctx.quadraticCurveTo(p[0] + dir * l * 0.2, p[1] + l * 0.6, p[0] + dir * l * 0.7, p[1] + l); ctx.stroke();
  }
  ctx.restore();
}

function pagoda(ctx, cx, base, W, H, tiers, ink = PAL.ink) {
  ctx.save(); ctx.fillStyle = ink; ctx.strokeStyle = ink;
  const th = H / (tiers + 0.55);
  ctx.fillRect(cx - W * 0.44, base - th * 0.16, W * 0.88, th * 0.18);
  for (let i = 0; i < tiers; i++) {
    const k = 1 - i * (0.62 / tiers), w = W * k, y = base - i * th - th * 0.12;
    const bw = w * 0.5, bh = th * 0.55;
    ctx.fillStyle = ink; ctx.fillRect(cx - bw / 2, y - bh, bw, bh);
    // lit lattice
    ctx.fillStyle = 'rgba(206,52,40,.85)';
    const n = 5;
    for (let j = 0; j < n; j++) ctx.fillRect(cx - bw * 0.42 + (j * bw * 0.84) / n + bw * 0.03, y - bh * 0.62, (bw * 0.84) / n - bw * 0.06, bh * 0.34);
    // eave with upturned corners
    const ey = y - bh, eh = th * 0.5;
    ctx.fillStyle = ink; ctx.beginPath();
    ctx.moveTo(cx - w * 0.5, ey - eh * 0.28);
    ctx.quadraticCurveTo(cx - w * 0.4, ey + eh * 0.18, cx - w * 0.2, ey + eh * 0.12);
    ctx.lineTo(cx + w * 0.2, ey + eh * 0.12);
    ctx.quadraticCurveTo(cx + w * 0.4, ey + eh * 0.18, cx + w * 0.5, ey - eh * 0.28);
    ctx.quadraticCurveTo(cx + w * 0.27, ey - eh * 0.2, cx + w * 0.17, ey - eh * 0.95);
    ctx.lineTo(cx - w * 0.17, ey - eh * 0.95);
    ctx.quadraticCurveTo(cx - w * 0.27, ey - eh * 0.2, cx - w * 0.5, ey - eh * 0.28);
    ctx.fill();
    ctx.strokeStyle = 'rgba(236,211,178,.28)'; ctx.lineWidth = Math.max(1, H * 0.004);
    ctx.beginPath(); ctx.moveTo(cx - w * 0.36, ey - eh * 0.04); ctx.lineTo(cx + w * 0.36, ey - eh * 0.04); ctx.stroke();
  }
  const ty = base - tiers * th - th * 0.05;
  ctx.fillStyle = ink; ctx.fillRect(cx - W * 0.012, ty - th * 0.75, W * 0.024, th * 0.9);
  for (let i = 0; i < 4; i++) ctx.fillRect(cx - W * (0.05 - i * 0.008), ty - th * (0.12 + i * 0.14), W * (0.1 - i * 0.016), th * 0.045);
  ctx.restore();
}

function pines(ctx, x0, x1, base, h, seed, col = PAL.ink) {
  const r = rng(seed); ctx.fillStyle = col;
  for (let x = x0; x < x1; x += h * 0.16) {
    const H = h * lerp(0.35, 1, r()), w = H * 0.36;
    for (let k = 0; k < 4; k++) { const y = base - (H * k) / 4.6, ww = w * (1 - k * 0.2); ctx.beginPath(); ctx.moveTo(x - ww / 2, y); ctx.lineTo(x, y - H * 0.42); ctx.lineTo(x + ww / 2, y); ctx.fill(); }
  }
}

export function spacebarArt() {
  const W = 3072, H = 560, [c, ctx] = canvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f2dcbf'); g.addColorStop(0.6, '#ecd0b0'); g.addColorStop(1, '#dfb193');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); wash(ctx, W, H, 3, 0.12);
  const base = H * 0.86;
  mountain(ctx, W * 0.4, base, W * 0.2, H * 0.4, '#9b7f7d', '#e6c3a8', 5, true);
  mountain(ctx, W * 0.6, base, W * 0.24, H * 0.36, '#8b6f70', '#e6c3a8', 6, true);
  mountain(ctx, W * 0.255, base, W * 0.18, H * 0.26, '#6e5a5e', '#dcb59c', 7);
  mountain(ctx, W * 0.8, base, W * 0.16, H * 0.34, '#6a565a', '#dcb59c', 8);
  sun(ctx, W * 0.5, H * 0.4, H * 0.255);
  mountain(ctx, W * 0.47, H * 0.98, W * 0.26, H * 0.24, '#332c33', '#4a3c40', 9);
  mountain(ctx, W * 0.63, H * 0.98, W * 0.2, H * 0.27, '#2b252b', '#453a3d', 10);
  mountain(ctx, W * 0.18, H * 0.98, W * 0.16, H * 0.3, '#2e2830', '#453a3d', 11);
  pagoda(ctx, W * 0.285, H * 0.93, H * 0.62, H * 0.72, 4);
  pagoda(ctx, W * 0.715, H * 0.93, H * 0.6, H * 0.66, 3);
  pines(ctx, W * 0.17, W * 0.42, H * 0.97, H * 0.2, 12); pines(ctx, W * 0.6, W * 0.84, H * 0.97, H * 0.2, 13);
  ctx.fillStyle = PAL.ink; ctx.beginPath(); ctx.moveTo(0, H);
  { const r = rng(20); for (let x = 0; x <= W; x += 48) ctx.lineTo(x, H * (0.95 - 0.03 * r() - 0.05 * Math.abs(x / W - 0.5))); }
  ctx.lineTo(W, H); ctx.fill();
  for (const side of [0, 1]) {
    ctx.save(); if (side) { ctx.translate(W, 0); ctx.scale(-1, 1); }
    const tips = [], r = rng(side ? 41 : 28);
    ctx.fillStyle = '#1d1416';
    growBranch(ctx, r, W * 0.03, H * 1.02, -1.25, H * 0.42, 42, 1, tips, 0, 0.35);
    growBranch(ctx, r, W * 0.05, H * 0.7, -0.6, H * 0.56, 30, 3, tips, 0, 0.5);
    growBranch(ctx, r, W * 0.045, H * 0.62, -1.6, H * 0.36, 24, 2, tips, 0, 0.5);
    growBranch(ctx, r, W * 0.05, H * 0.8, -0.25, H * 0.5, 22, 2, tips, 0, 0.5);
    dressTips(ctx, r, tips.filter(([x]) => x < W * 0.2), 19, 2);
    for (let i = 0; i < 16; i++) petal(ctx, W * lerp(0.14, 0.32, r()), H * r() * 0.8, lerp(5, 9, r()), r() * 7, PAL.pinks[i % 5]);
    ctx.restore();
  }
  return c;
}

function torii(ctx, x, y, w, h) {
  ctx.save(); ctx.fillStyle = '#1b171b';
  const post = w * 0.085;
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(x + s * w * 0.3 - post * 0.42, y - h * 0.8); ctx.lineTo(x + s * w * 0.3 + post * 0.42, y - h * 0.8);
    ctx.lineTo(x + s * w * 0.34 + post * 0.55, y); ctx.lineTo(x + s * w * 0.34 - post * 0.55, y); ctx.fill();
    ctx.fillRect(x + s * w * 0.34 - post * 0.8, y - h * 0.04, post * 1.6, h * 0.05);
  }
  ctx.fillRect(x - w * 0.42, y - h * 0.68, w * 0.84, h * 0.055);
  ctx.fillRect(x - w * 0.035, y - h * 0.82, w * 0.07, h * 0.16);
  ctx.beginPath(); ctx.moveTo(x - w * 0.56, y - h * 0.98);
  ctx.quadraticCurveTo(x, y - h * 0.86, x + w * 0.56, y - h * 0.98);
  ctx.lineTo(x + w * 0.5, y - h * 0.83); ctx.quadraticCurveTo(x, y - h * 0.77, x - w * 0.5, y - h * 0.83); ctx.fill();
  ctx.strokeStyle = 'rgba(205,45,38,.9)'; ctx.lineWidth = h * 0.012;
  ctx.beginPath(); ctx.moveTo(x - w * 0.5, y - h * 0.865); ctx.quadraticCurveTo(x, y - h * 0.8, x + w * 0.5, y - h * 0.865); ctx.stroke();
  ctx.restore();
}

/** Tall landscape for the right-hand panel: lacquer → dawn → lacquer. */
export function sidePanelArt(aspect) {
  const W = 640, H = Math.round(W * aspect), [c, ctx] = canvas(W, H);
  const g = ctx.createLinearGradient(0, 0, 0, H);
  for (const [t, col] of [[0, '#121115'], [0.1, '#1a1518'], [0.17, '#e9c9aa'], [0.45, '#f0d7ba'], [0.62, '#e9b6a0'], [0.74, '#4a3a3e'], [0.82, '#141217'], [1, '#121115']]) g.addColorStop(t, col);
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // break up the upper transition with foliage-like ink
  const r0 = rng(77);
  for (let i = 0; i < 110; i++) { ctx.fillStyle = `rgba(20,16,20,${0.15 + r0() * 0.5})`; ctx.beginPath(); ctx.ellipse(r0() * W, H * (0.1 + r0() * r0() * 0.12), 20 + r0() * 60, 8 + r0() * 22, r0() * 3, 0, 7); ctx.fill(); }
  sun(ctx, W * 0.45, H * 0.345, W * 0.35, 8);
  mountain(ctx, W * 0.15, H * 0.7, W * 0.95, H * 0.12, '#d99a92', '#eec3ae', 15);
  mountain(ctx, W * 0.4, H * 0.82, W * 1.5, H * 0.21, '#2a252c', '#131116', 17, true);
  torii(ctx, W * 0.78, H * 0.72, W * 0.98, H * 0.31);
  mountain(ctx, W * 0.2, H * 0.86, W * 1.3, H * 0.13, '#17151a', '#121115', 18, true);
  const tips = [], r = rng(33);
  ctx.fillStyle = '#2a1a1a';
  growBranch(ctx, r, W * 1.02, H * 0.03, 2.5, W * 0.6, 20, 3, tips, 0, 0.6);
  growBranch(ctx, r, W * 0.95, H * 0.12, 2.7, W * 0.6, 14, 2, tips, 0, 0.6);
  growBranch(ctx, r, -10, H * 0.24, -0.9, W * 0.4, 14, 2, tips, 0, 0.6);
  dressTips(ctx, r, tips.filter(([, y]) => y < H * 0.27), 17, 2);
  const t2 = []; ctx.fillStyle = '#5b332b';
  growBranch(ctx, r, W * 0.98, H * 1.0, -2.2, W * 0.6, 18, 3, t2, 0, 0.6);
  growBranch(ctx, r, W * 0.1, H * 0.99, -1.2, W * 0.45, 13, 2, t2, 0, 0.6);
  dressTips(ctx, r, t2.filter((_, i) => i % 3 === 0), 16, 1, PAL.caseFlower);
  for (let i = 0; i < 26; i++) petal(ctx, r() * W, H * lerp(0.22, 0.95, r()), lerp(5, 11, r()), r() * 7, PAL.pinks[i % 5]);
  return c;
}

/** Dry-brush ensō made from many offset bristle arcs. */
export function enso(ctx, x, y, R, color, { seed = 1, width = 0.2, gap = 0.5, start = -1.2 } = {}) {
  const r = rng(seed);
  ctx.save(); ctx.strokeStyle = color; ctx.lineCap = 'round';
  const N = 34;
  for (let i = 0; i < N; i++) {
    const k = i / (N - 1) - 0.5, rad = R * (1 + k * width);
    const a0 = start + (r() - 0.5) * 0.18, sweep = Math.PI * 2 - gap - Math.abs(k) * 0.9 * r();
    ctx.lineWidth = ((R * width) / N) * lerp(0.8, 2.6, r()); ctx.globalAlpha = lerp(0.55, 1, r());
    let a = a0;
    while (a < a0 + sweep) {
      const late = (a - a0) / sweep, len = lerp(1.6, 0.35, late) * lerp(0.5, 1, r());
      ctx.beginPath(); ctx.ellipse(x + R * 0.02 * k, y, rad * (1 + 0.02 * late), rad * (1 - 0.02 * late), 0, a, Math.min(a + len, a0 + sweep)); ctx.stroke();
      a += len + (late > 0.55 ? r() * 0.12 * late : 0);
    }
  }
  ctx.restore();
}

export function keyArtS() {
  const N = 640, [c, ctx] = canvas(N, N), r = rng(9);
  ctx.fillStyle = '#17161b'; ctx.fillRect(0, 0, N, N);
  const m = N * 0.5, my = N * 0.47;
  // splashed cinnabar running down the front wall
  ctx.fillStyle = '#c3161c';
  for (let i = 0; i < 46; i++) {
    const a = r() * 7, d = N * lerp(0.24, 0.36, r()), s = N * lerp(0.006, 0.03, r() * r());
    ctx.beginPath(); ctx.ellipse(m + Math.cos(a) * d, my + Math.sin(a) * d, s * 2.2, s, a + 1.4, 0, 7); ctx.fill();
  }
  enso(ctx, m, my, N * 0.255, '#c9181e', { seed: 5, width: 0.26, gap: 0.5, start: -2.2 });
  enso(ctx, m, my, N * 0.3, '#8f0f15', { seed: 6, width: 0.16, gap: 1.7, start: 0.6 });
  ctx.fillStyle = '#c3161c';
  for (let i = 0; i < 9; i++) {
    const x = m + (r() - 0.5) * N * 0.26, l = N * lerp(0.08, 0.24, r()), w = N * lerp(0.012, 0.035, r());
    ctx.beginPath(); ctx.moveTo(x - w, my + N * 0.26); ctx.quadraticCurveTo(x - w * 0.3, my + N * 0.26 + l * 0.7, x, my + N * 0.26 + l);
    ctx.quadraticCurveTo(x + w * 0.3, my + N * 0.26 + l * 0.7, x + w, my + N * 0.26); ctx.fill();
  }
  // keep the field behind the letter clean
  const g = ctx.createRadialGradient(m, my, 0, m, my, N * 0.215);
  g.addColorStop(0, 'rgba(23,22,27,1)'); g.addColorStop(0.82, 'rgba(23,22,27,.95)'); g.addColorStop(1, 'rgba(23,22,27,0)');
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(m, my, N * 0.215, 0, 7); ctx.fill();
  return c;
}

export function keyArtP() {
  const N = 640, [c, ctx] = canvas(N, N), r = rng(14);
  ctx.fillStyle = '#efd8bb'; ctx.fillRect(0, 0, N, N); wash(ctx, N, N, 6, 0.16);
  for (let i = 0; i < 16; i++) {
    const x = r() * N, y = r() * N, R = N * lerp(0.08, 0.2, r()), g = ctx.createRadialGradient(x, y, 0, x, y, R);
    g.addColorStop(0, 'rgba(228,87,92,.55)'); g.addColorStop(1, 'rgba(228,87,92,0)'); ctx.fillStyle = g; ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
  }
  const tips = []; ctx.fillStyle = '#211a1e';
  growBranch(ctx, r, N * 1.0, N * 0.98, -2.5, N * 0.34, 58, 2, tips, 0, 0.7);
  growBranch(ctx, r, N * 0.0, N * 0.55, 0.7, N * 0.28, 34, 2, tips, 0, 0.7);
  growBranch(ctx, r, N * 0.1, N * 0.0, 1.0, N * 0.26, 40, 2, tips, 0, 0.7);
  growBranch(ctx, r, N * 1.0, N * 0.2, 2.8, N * 0.26, 22, 2, tips, 0, 0.7);
  const far = tips.filter(([x, y]) => Math.hypot(x - N / 2, y - N * 0.46) > N * 0.2);
  dressTips(ctx, r, far, 27, 1);
  for (const [x, y, s] of [[0.2, 0.7, 62], [0.8, 0.26, 58], [0.72, 0.74, 48], [0.26, 0.2, 44], [0.5, 0.86, 40]]) blossom(ctx, x * N, y * N, s, r() * 7, PAL.pinks[Math.floor(r() * 3) + 1], { heart: '#a51d25' });
  ctx.fillStyle = '#19151a'; // loaded-brush ink over the flowers, clear of the letter
  for (const [pts, a, b] of [[[[0.62, 0.99], [0.76, 0.86], [0.9, 0.8], [1, 0.66]], 74, 20], [[[0.0, 0.3], [0.1, 0.2], [0.24, 0.14], [0.3, 0.02]], 58, 14], [[[0.0, 0.78], [0.12, 0.82], [0.2, 0.92]], 40, 10]]) limb(ctx, pts.map(([x, y]) => [x * N, y * N]), a, b);
  for (let i = 0; i < 24; i++) { const c = [[0.84, 0.86], [0.14, 0.16], [0.1, 0.84]][i % 3]; ctx.beginPath(); ctx.ellipse((c[0] + (r() - 0.5) * 0.28) * N, (c[1] + (r() - 0.5) * 0.22) * N, 3 + r() * 13, 2 + r() * 5, r() * 3, 0, 7); ctx.fill(); }
  const g = ctx.createRadialGradient(N / 2, N * 0.47, 0, N / 2, N * 0.47, N * 0.21);
  g.addColorStop(0, 'rgba(243,224,199,.97)'); g.addColorStop(0.7, 'rgba(243,222,197,.86)'); g.addColorStop(1, 'rgba(243,222,197,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, N, N);
  return c;
}

/** Underside crest: ensō with 侍, "samurai". */
export function emblem() {
  const N = 1024, [c, ctx] = canvas(N, N);
  enso(ctx, N / 2, N / 2, N * 0.41, '#b3191f', { seed: 3, width: 0.13, gap: 0.12, start: -2.4 });
  enso(ctx, N / 2, N / 2, N * 0.455, '#7d1217', { seed: 8, width: 0.05, gap: 2.6, start: -0.6 });
  ctx.fillStyle = ctx.strokeStyle = '#bf1c22'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `${N * 0.54}px "Yuji Boku"`; ctx.lineWidth = N * 0.012; ctx.lineJoin = 'round';
  const m = ctx.measureText('侍'), dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  ctx.fillText('侍', N / 2, N / 2 + dy); ctx.strokeText('侍', N / 2, N / 2 + dy);
  return c;
}

/** Maker's line for the underside, printed in keycap cream. */
export function signature(text) {
  const W = 2048, H = 256, [c, ctx] = canvas(W, H);
  ctx.fillStyle = '#e6d0b4'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.font = '100px "Zen Antique", Georgia, serif'; ctx.font = `${Math.min(190, (100 * (W - 60)) / ctx.measureText(text).width)}px "Zen Antique", Georgia, serif`;
  ctx.fillText(text, W / 2, H * 0.7);
  return c;
}

export function clouds(seed = 2, flip = false) {
  const W = 1400, H = 480, [c, ctx] = canvas(W, H), r = rng(seed);
  if (flip) { ctx.translate(W, 0); ctx.scale(-1, 1); }
  const puff = (cx, base, w, h) => {
    ctx.save(); ctx.fillStyle = '#39353b'; ctx.beginPath(); ctx.moveTo(cx - w / 2, base);
    ctx.quadraticCurveTo(cx - w * 0.3, base - h * 0.12, cx - w * 0.24, base - h * 0.16);
    const lobes = [[-0.17, 0.34, 0.1], [-0.05, 0.66, 0.14], [0.1, 0.42, 0.11], [0.2, 0.22, 0.08]];
    ctx.lineTo(cx + w / 2, base); ctx.fill();
    for (const [x, y, R] of lobes) { ctx.beginPath(); ctx.arc(cx + x * w, base - y * h, R * w, 0, 7); ctx.fill(); }
    ctx.beginPath(); ctx.ellipse(cx, base - h * 0.14, w * 0.34, h * 0.18, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = '#17161a'; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    for (const [x, y, R] of lobes) for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(cx + x * w, base - y * h, R * w * (0.82 - k * 0.26), Math.PI * (1.02 + k * 0.1), Math.PI * (2.0 - k * 0.12)); ctx.stroke(); }
    for (let k = 0; k < 3; k++) { const y = base - 5 - k * h * 0.07; ctx.beginPath(); ctx.moveTo(cx - w * (0.36 - 0.07 * k) + r() * 12, y); ctx.lineTo(cx + w * (0.34 - 0.09 * k), y); ctx.stroke(); }
    ctx.restore();
  };
  puff(W * 0.3, H * 0.62, 620, 200); puff(W * 0.66, H * 0.95, 760, 260); puff(W * 0.12, H * 0.93, 280, 70);
  return c;
}

// ── Legends ──────────────────────────────────────────────────────────────

const FONT = '"Figtree Variable", Figtree, "Segoe UI", sans-serif';
export const LEGEND_PPU = 620; // atlas pixels per key unit

function icon(ctx, kind, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.lineWidth = s * 0.13; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const line = (...p) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]); ctx.stroke(); };
  const tri = (...p) => { ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[2], p[3]); ctx.lineTo(p[4], p[5]); ctx.closePath(); ctx.fill(); };
  if (kind === 'back') { line(-s * 0.3, 0, s * 0.5, 0); tri(-s * 0.55, 0, -s * 0.15, -s * 0.28, -s * 0.15, s * 0.28); }
  if (kind === 'enter') { line(s * 0.5, -s * 0.34, s * 0.5, s * 0.08, -s * 0.25, s * 0.08); tri(-s * 0.58, s * 0.08, -s * 0.15, -s * 0.22, -s * 0.15, s * 0.38); }
  if (kind === 'shift') { ctx.beginPath(); for (const [a, b] of [[0, -0.55], [0.5, 0.02], [0.23, 0.02], [0.23, 0.52], [-0.23, 0.52], [-0.23, 0.02], [-0.5, 0.02]]) ctx.lineTo(a * s, b * s); ctx.closePath(); ctx.stroke(); }
  if (kind === 'tab') {
    line(-s * 0.32, -s * 0.24, s * 0.6, -s * 0.24); line(-s * 0.6, -s * 0.46, -s * 0.6, -s * 0.02); tri(-s * 0.55, -s * 0.24, -s * 0.2, -s * 0.46, -s * 0.2, -s * 0.02);
    line(s * 0.32, s * 0.28, -s * 0.6, s * 0.28); line(s * 0.6, s * 0.06, s * 0.6, s * 0.5); tri(s * 0.55, s * 0.28, s * 0.2, s * 0.06, s * 0.2, s * 0.5);
  }
  ctx.restore();
}

function drawLegend(ctx, w, h, legend, ink) {
  const U = LEGEND_PPU, cx = w / 2, cy = h / 2;
  ctx.fillStyle = ctx.strokeStyle = ink; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  // centre on the cap height so letters sit optically level across a row
  const put = (s, x, y, size, weight = 600) => {
    ctx.font = `${weight} ${size * U}px ${FONT}`;
    ctx.fillText(s, x, y + size * U * 0.35);
  };
  const glyph = (s, x, y, size, weight = 600) => { // centre on the glyph's own box
    ctx.font = `${weight} ${size * U}px ${FONT}`;
    const m = ctx.measureText(s);
    ctx.fillText(s, x, y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  };
  const t = legend.t;
  if (t === 'big') put(legend.s, cx, cy, 0.345, 680);
  if (t === 'dual') {
    const alnum = /[0-9]/, dy = 0.145 * U;
    (alnum.test(legend.a) ? put : glyph)(legend.a, cx, cy - dy, 0.27, 620);
    if (legend.b === ',' || legend.b === '.') glyph(legend.b, cx, cy + dy, 0.34, 700);
    else (alnum.test(legend.b) ? put : glyph)(legend.b, cx, cy + dy, 0.27, 620);
  }
  if (t === 'fn') put(legend.s, cx, cy, 0.215, 620);
  if (t === 'fnSakura') { put(legend.s, cx, cy - 0.17 * U, 0.17, 620); blossom(ctx, cx, cy + 0.12 * U, 0.15 * U, 0, '#d92a2e', { heart: '#8a0e14' }); }
  if (t === 'sakura') blossom(ctx, cx, cy, 0.22 * U, 0, '#dc2427', { heart: '#8a0e14' });
  if (t === 'text') put(legend.s, cx, cy, 0.215, 540);
  if (t === 'icon' || t === 'tab') {
    let fs = 0.215, tw, s, gap, iw, tot;
    do { // shrink only when a long word would run off the cap
      ctx.font = `540 ${fs * U}px ${FONT}`; tw = ctx.measureText(legend.s).width;
      s = fs * 0.9 * U; gap = fs * 0.36 * U; iw = s * 1.15; tot = tw + gap + iw; fs -= 0.005;
    } while (tot > w * 0.99); fs += 0.005;
    const x0 = cx - tot / 2;
    if (t === 'tab') { put(legend.s, x0 + tw / 2, cy, fs, 540); icon(ctx, 'tab', x0 + tw + gap + iw / 2, cy, s); }
    else { icon(ctx, legend.icon, x0 + iw / 2, cy, legend.icon === 'shift' ? s * 1.2 : s); put(legend.s, x0 + iw + gap + tw / 2, cy, fs, 540); }
  }
  if (t === 'win') {
    const s = 0.125 * U, g = 0.012 * U;
    for (const [a, b] of [[-1, -1], [0, -1], [-1, 0], [0, 0]]) ctx.fillRect(cx + a * s + (a ? -g : g), cy + b * s + (b ? -g : g), s, s);
  }
  if (t === 'menu') {
    ctx.lineWidth = 0.022 * U; ctx.beginPath(); ctx.roundRect(cx - 0.115 * U, cy - 0.135 * U, 0.23 * U, 0.27 * U, 0.02 * U); ctx.stroke();
    for (const y of [-0.065, 0, 0.065]) { ctx.beginPath(); ctx.moveTo(cx - 0.06 * U, cy + y * U); ctx.lineTo(cx + 0.06 * U, cy + y * U); ctx.stroke(); }
  }
  if (t === 'arrow') {
    ctx.save(); ctx.translate(cx, cy); ctx.rotate((legend.dir * Math.PI) / 2); const s = 0.13 * U;
    ctx.beginPath(); for (const [a, b] of [[0, -1], [0.72, -0.12], [0.22, -0.12], [0.22, 0.95], [-0.22, 0.95], [-0.22, -0.12], [-0.72, -0.12]]) ctx.lineTo(a * s, b * s); ctx.closePath(); ctx.fill(); ctx.restore();
  }
}

const INK = { cream: '#1a1719', black: '#d9d4cc', red: '#ebe2d9', artS: '#f0ece6', artP: '#141114' };

/** Packs every legend into one 4096² atlas; returns the texture and a UV rect per key id. */
export function legendAtlas(keys, sizeOf) {
  const N = 4096, [c, ctx] = canvas(N, N), rects = new Map();
  let x = 0, y = 0;
  const items = keys.filter((k) => k.legend).map((k) => ({ k, ...sizeOf(k) })).sort((a, b) => a.w - b.w);
  const H = Math.ceil(0.62 * LEGEND_PPU);
  for (const it of items) {
    const w = Math.ceil(it.w * LEGEND_PPU);
    if (x + w > N) { x = 0; y += H + 4; }
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, H); ctx.clip(); ctx.translate(x, y);
    drawLegend(ctx, w, H, it.k.legend, INK[it.k.tone]);
    ctx.restore();
    rects.set(it.k.id, { u0: x / N, u1: (x + w) / N, v0: 1 - (y + H) / N, v1: 1 - y / N });
    x += w + 4;
  }
  // Bleed ink colour into transparent texels so mipmaps don't pick up black fringes.
  return { canvas: c, rects, used: (y + H) / N };
}

/** Fine PBT grain. */
export function grain(size = 256, seed = 5) {
  const [c, ctx] = canvas(size, size), r = rng(seed), im = ctx.createImageData(size, size);
  for (let i = 0; i < size * size; i++) { const v = 128 + (r() + r() - 1) * 110; im.data.set([v, v, v, 255], i * 4); }
  ctx.putImageData(im, 0, 0);
  ctx.globalAlpha = 0.5; ctx.filter = 'blur(0.6px)'; ctx.drawImage(c, 0, 0);
  return c;
}
