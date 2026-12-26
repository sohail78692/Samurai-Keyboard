// Case: lofted shell with true key wells, plate, wall panels, accent strips, USB-C, underside.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OUTLINE, WELLS, DECK_Y, PLATE_Y, CENTER, KNOB } from './layout.js';
import { insetPoly, roundPoly, edgeNormal, loft, ring, slab, plate, strip, capsulePoly, frame, blossomGeometry, lerp, rng, polyShape } from './geo.js';
import { patch } from './lighting.js';
import * as art from './art.js';

const WALL_LO = 0.28, WALL_HI = 1.08, LEAN = 0.06;
// how far the top chamfer cuts in, by which way the edge faces
const chamfer = (nx, nz) => (nz < -0.9 ? 0.42 : nz > 0.9 ? 0.22 : nx > 0.9 ? 0.32 : nx < -0.9 ? 0.16 : 0.27);
export const FEET = { front: 0.1, rear: 0.36 };

export function buildChassis(maxAniso) {
  const root = new THREE.Group(); root.name = 'chassis';
  const g = new THREE.Group(); g.position.set(-CENTER.x, 0, -CENTER.z); root.add(g);

  const grain = art.texture(art.grain(256, 11), { srgb: false, repeat: true });
  const body = new THREE.MeshPhysicalMaterial({ color: '#17161a', roughness: 0.5, metalness: 0.3, clearcoat: 0.25, clearcoatRoughness: 0.45, bumpMap: grain, bumpScale: 0.16, shadowSide: THREE.DoubleSide });
  const panelMat = new THREE.MeshPhysicalMaterial({ color: '#0f0e12', roughness: 0.42, metalness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.3 });
  const wellMat = patch(new THREE.MeshStandardMaterial({ color: '#121114', roughness: 0.42, metalness: 0.4 }), 'well');
  const plateMat = patch(new THREE.MeshStandardMaterial({ color: '#2a0c0e', roughness: 0.42, metalness: 0.6 }), 'plate');
  const stripMat = patch(new THREE.MeshStandardMaterial({ color: '#260506', roughness: 0.3 }), 'strip');
  const rubber = new THREE.MeshStandardMaterial({ color: '#131316', roughness: 0.82 });
  const steel = new THREE.MeshStandardMaterial({ color: '#8d8b90', roughness: 0.3, metalness: 1 });
  const add = (geo, mat, name, o = {}) => {
    const m = new THREE.Mesh(geo, mat); m.name = name;
    m.castShadow = o.cast ?? false; m.receiveShadow = o.receive ?? true;
    if (o.matrix) m.applyMatrix4(o.matrix);
    if (o.order) m.renderOrder = o.order;
    g.add(m); return m;
  };
  const outline = (f, r = 0.05) => roundPoly(insetPoly(OUTLINE, f), r, 4);

  // ── Shell ─────────────────────────────────────────────────────────────
  // profile from the underside up, every break softened with a micro-bevel
  const prof = [
    { y: 0, f: () => 0.34 }, { y: 0.0, f: () => 0.3 }, { y: WALL_LO, f: () => LEAN }, { y: WALL_HI, f: () => 0 },
    { y: DECK_Y, f: chamfer }, { y: DECK_Y, f: (a, b) => chamfer(a, b) + 0.03 },
  ];
  const mix = (a, b, t) => ({ y: lerp(a.y, b.y, t), f: (nx, nz) => lerp(a.f(nx, nz), b.f(nx, nz), t) });
  const levels = [prof[0]];
  for (let i = 1; i < prof.length - 1; i++) {
    const P = prof[i], A = prof[i - 1], B = prof[i + 1];
    const la = Math.hypot(P.y - A.y, P.f(0, 1) - A.f(0, 1)), lb = Math.hypot(P.y - B.y, P.f(0, 1) - B.f(0, 1)), e = 0.03;
    levels.push(mix(P, A, Math.min(0.5, e / la)), mix(mix(P, A, Math.min(0.5, e / la)), mix(P, B, Math.min(0.5, e / lb)), 0.5), mix(P, B, Math.min(0.5, e / lb)));
    levels.at(-2).y = lerp(levels.at(-2).y, P.y, 0.45);
  }
  levels.push(prof.at(-1));
  const uv = ([x, y, z]) => [Math.abs(x - 7.7) * 0.9 - y * 0.6, Math.abs(z - 3.3) * 0.9 - y * 0.8]; // no stretch on any chamfer
  add(loft(levels.map((l) => ring(outline(l.f), l.y)), { uv }), body, 'case', { cast: true });

  // ── Deck and wells ────────────────────────────────────────────────────
  const holes = WELLS.map((w) => (o) => roundPoly(insetPoly(w, -o), 0.07, 5));
  const deck = slab(outline(prof.at(-1).f), holes.map((h) => h(0.02)), DECK_Y);
  { const p = deck.attributes.position, u = deck.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) * 0.9, p.getZ(i) * 0.9); }
  add(deck, body, 'top-frame', { cast: true });
  add(mergeGeometries(holes.map((h) => loft([ring(h(0), PLATE_Y - 0.04), ring(h(0), DECK_Y - 0.03), ring(h(0.006), DECK_Y - 0.01), ring(h(0.02), DECK_Y)], { facing: -1 }))), wellMat, 'well-walls');
  add(slab([[-0.3, -0.2], [15.7, -0.2], [15.7, 6.75], [-0.3, 6.75]], [], PLATE_Y), plateMat, 'switch-plate');

  // ── Decoration helpers ────────────────────────────────────────────────
  const flowers = [];
  const cols = art.PAL.caseFlower.map((c) => new THREE.Color(c)), r = rng(21);
  const T = new THREE.Matrix4(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  const flower = (F, u, v, rad, lift = 0) => flowers.push({
    m: F.clone().multiply(T.compose(new THREE.Vector3(u, v, lift), Q.setFromAxisAngle(Z, r() * 6.28), new THREE.Vector3(rad, rad, rad * 0.8))), c: cols[Math.floor(r() * 3)],
  });
  const decal = (F, canvas, u, v, w, h, lift, name, o = {}) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({
      map: art.texture(canvas, { aniso: maxAniso }), transparent: true, depthWrite: false, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, ...o,
    }));
    m.name = name; m.receiveShadow = true; m.renderOrder = 1;
    m.applyMatrix4(F.clone().multiply(new THREE.Matrix4().makeTranslation(u, v, lift))); g.add(m); return m;
  };
  /** Branch decal centred at (u,v); flower coords are 0..1 across the decal, y down. */
  const branch = (F, u, v, w, h, lift, path, fl, o = {}) => {
    const ppu = Math.min(420, 2048 / Math.max(w, h));
    const { canvas } = art.chassisBranch(w * ppu, h * ppu, path, o);
    decal(F, canvas, u, v, w, h, lift + 0.002, 'branch-art');
    for (const [x, y, rad] of fl) flower(F, u + (x - 0.5) * w, v - (y - 0.5) * h, rad, lift);
  };
  const panel = (F, poly, name, depth = 0.03) => add(plate(poly, { depth, bevel: 0.016 }), panelMat, name, { matrix: F });
  const glow = (F, pts, w = 0.055, lift = 0) => add(strip(pts, w, 0.034), stripMat, 'accent-strip', { matrix: F.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, lift)) });

  /** Local frame of wall i, seen from outside: u → right, v → up, origin at the lower-left corner. */
  const wall = (i) => {
    const a = OUTLINE[i], b = OUTLINE[(i + 1) % OUTLINE.length], [nx, nz] = edgeNormal(OUTLINE, i);
    return { F: frame([b[0] + nx * LEAN, WALL_LO, b[1] + nz * LEAN], [a[0] - b[0], 0, a[1] - b[1]], [-nx * LEAN, WALL_HI - WALL_LO, -nz * LEAN]), L: Math.hypot(a[0] - b[0], a[1] - b[1]), H: Math.hypot(WALL_HI - WALL_LO, LEAN) };
  };
  const slope = (i) => {
    const a = OUTLINE[i], b = OUTLINE[(i + 1) % OUTLINE.length], [nx, nz] = edgeNormal(OUTLINE, i), c = chamfer(nx, nz);
    return { F: frame([b[0], WALL_HI, b[1]], [a[0] - b[0], 0, a[1] - b[1]], [nx * c, DECK_Y - WALL_HI, nz * c]), L: Math.hypot(a[0] - b[0], a[1] - b[1]), H: Math.hypot(DECK_Y - WALL_HI, c) };
  };

  // ── Front ─────────────────────────────────────────────────────────────
  {
    const { F, L, H } = wall(9), t = H - 0.13;
    panel(F, [[0.14, 0.02], [0.14, 0.3], [0.5, t - 0.04], [1.95, t - 0.04], [2.15, t + 0.06], [L - 0.35, t + 0.06], [L - 0.12, t - 0.12], [L - 0.12, 0.02]], 'panel-front');
    glow(F, [[0.09, 0.05], [0.09, 0.33], [0.47, t + 0.01], [1.92, t + 0.01], [2.12, t + 0.1]]);
    glow(F, [[3.1, t + 0.01], [9.2, t + 0.01]], 0.035, 0.012);
    branch(F, 2.3, 0.33, 3.6, 0.6, 0.032, [[0, 0.62], [0.35, 0.42], [0.7, 0.62], [1, 0.6]], [[0.22, 0.4, 0.13], [0.35, 0.62, 0.17], [0.44, 0.3, 0.09]], { seed: 3, twigs: 10, thickness: 0.09 });
    branch(F, 5.7, 0.26, 3.4, 0.4, 0.032, [[0, 0.7], [0.5, 0.55], [1, 0.62]], [], { seed: 8, twigs: 5, thickness: 0.05, buds: 0.7 });
    branch(F, 10.0, 0.36, 4.4, 0.68, 0.032, [[0, 0.75], [0.3, 0.6], [0.65, 0.5], [1, 0.12]], [[0.2, 0.62, 0.14], [0.3, 0.32, 0.1], [0.42, 0.7, 0.17], [0.66, 0.42, 0.18], [0.84, 0.3, 0.12], [0.93, 0.55, 0.1]], { seed: 5, twigs: 14, thickness: 0.1 });
    const s = slope(9);
    branch(s.F, 1.9, s.H * 0.5, 3.2, 0.44, 0, [[0, 0.5], [0.5, 0.62], [1, 0.4]], [[0.13, 0.5, 0.17], [0.05, 0.62, 0.08]], { seed: 13, twigs: 9, thickness: 0.08 });
    branch(s.F, 5.0, s.H * 0.5, 3.0, 0.44, 0, [[0, 0.62], [0.4, 0.45], [1, 0.55]], [[0.12, 0.62, 0.11], [0.26, 0.5, 0.2], [0.4, 0.6, 0.09]], { seed: 17, twigs: 8, thickness: 0.08 });
    branch(s.F, 8.4, s.H * 0.5, 2.4, 0.4, 0, [[0, 0.5], [0.6, 0.55], [1, 0.4]], [[0.1, 0.5, 0.1]], { seed: 23, twigs: 7, thickness: 0.07 });
    branch(s.F, 11.2, s.H * 0.5, 2.4, 0.44, 0, [[0, 0.45], [0.5, 0.6], [1, 0.4]], [[0.42, 0.5, 0.2], [0.62, 0.55, 0.1], [0.05, 0.5, 0.08]], { seed: 29, twigs: 8, thickness: 0.08 });
  }
  {
    const { F, L, H } = wall(7), t = H - 0.13;
    panel(F, [[0.12, 0.02], [0.12, t - 0.04], [L - 0.55, t - 0.04], [L - 0.16, 0.34], [L - 0.16, 0.02]], 'panel-front-right');
    glow(F, [[1.0, t + 0.01], [L - 0.52, t + 0.01], [L - 0.1, 0.36], [L - 0.1, 0.05]]);
    branch(F, 1.45, 0.34, 2.5, 0.6, 0.032, [[0, 0.5], [0.5, 0.4], [1, 0.65]], [[0.18, 0.4, 0.15], [0.4, 0.6, 0.11], [0.62, 0.42, 0.13]], { seed: 31, twigs: 9, thickness: 0.09 });
    const s = slope(7);
    branch(s.F, 1.1, s.H * 0.52, 2.0, 0.46, 0, [[0, 0.3], [0.5, 0.6], [1, 0.5]], [[0.12, 0.4, 0.14], [0.3, 0.6, 0.18], [0.48, 0.42, 0.11]], { seed: 37, twigs: 9, thickness: 0.09 });
    glow(s.F, [[1.7, s.H * 0.3], [L - 0.22, s.H * 0.3]], 0.03);
    const e = slope(6); glow(e.F, [[0.1, e.H * 0.36], [e.L - 0.1, e.H * 0.36]], 0.03);
    const k = slope(10); glow(k.F, [[0.16, k.H * 0.4], [k.L - 0.2, k.H * 0.4]], 0.035);
  }

  // ── Rear and USB-C ────────────────────────────────────────────────────
  {
    const { F, L, H } = wall(1), t = H - 0.14, uc = 13.85 - CENTER.x, port = [uc, 0.36];
    const hole = capsulePoly(0.62, 0.3).map(([x, y]) => [x + port[0], y + port[1]]);
    add(plate([[0.1, 0.02], [0.1, t], [0.9, t], [1.15, t + 0.08], [L - 1.9, t + 0.08], [L - 1.65, t - 0.04], [L - 0.6, t - 0.04], [L - 0.18, 0.32], [L - 0.18, 0.02]], { depth: 0.03, bevel: 0.01, holes: [hole] }), panelMat, 'panel-rear', { matrix: F });
    glow(F, [[0.15, t + 0.05], [0.88, t + 0.05], [1.13, t + 0.125], [L - 1.88, t + 0.125], [L - 1.63, t + 0.01], [L - 0.57, t + 0.01], [L - 0.12, 0.35], [L - 0.12, 0.05]]);
    branch(F, 3.0, 0.34, 3.4, 0.6, 0.032, [[0, 0.62], [0.4, 0.42], [0.75, 0.6], [1, 0.5]], [[0.36, 0.32, 0.13], [0.5, 0.62, 0.16], [0.26, 0.55, 0.09]], { seed: 41, twigs: 10, thickness: 0.09 });
    branch(F, 10.6, 0.34, 3.4, 0.6, 0.032, [[0, 0.6], [0.4, 0.5], [0.75, 0.36], [1, 0.5]], [[0.42, 0.6, 0.16], [0.6, 0.3, 0.13], [0.72, 0.45, 0.09]], { seed: 43, twigs: 10, thickness: 0.09 });
    // connector
    const U = F.clone().multiply(new THREE.Matrix4().makeTranslation(port[0], port[1], 0));
    const hex = [[-0.62, -0.3], [-0.74, 0], [-0.62, 0.3], [0.62, 0.3], [0.74, 0], [0.62, -0.3]];
    add(plate(hex, { depth: 0.09, bevel: 0.022, r: 0.05, holes: [capsulePoly(0.56, 0.25)] }), body, 'usb-c-surround', { matrix: U });
    add(new THREE.ShapeGeometry(polyShape(capsulePoly(0.6, 0.29))), new THREE.MeshStandardMaterial({ color: '#050506', roughness: 0.9 }), 'usb-c-cavity', { matrix: U.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.004)) });
    add(plate(capsulePoly(0.47, 0.17), { depth: 0.08, bevel: 0.006, holes: [capsulePoly(0.43, 0.13)] }), steel, 'usb-c-shell', { matrix: U });
    add(new THREE.BoxGeometry(0.33, 0.035, 0.07).translate(0, 0, 0.036), new THREE.MeshStandardMaterial({ color: '#1b1b1f', roughness: 0.5 }), 'usb-c-tongue', { matrix: U });
    const pins = []; for (const s of [-1, 1]) for (let i = 0; i < 12; i++) pins.push(new THREE.BoxGeometry(0.013, 0.004, 0.045).translate((i - 5.5) * 0.025, s * 0.0185, 0.045));
    add(mergeGeometries(pins), new THREE.MeshStandardMaterial({ color: '#d9ac52', metalness: 1, roughness: 0.3 }), 'usb-c-pins', { matrix: U });
  }
  { // wall behind the knob
    const { F, L, H } = wall(3), t = H - 0.14;
    panel(F, [[0.12, 0.02], [0.12, 0.3], [0.4, t - 0.02], [L - 0.08, t - 0.02], [L - 0.08, 0.02]], 'panel-rear-knob');
    glow(F, [[0.08, 0.05], [0.08, 0.33], [0.38, t + 0.03], [L - 0.1, t + 0.03]]);
  }

  // ── Left and right walls ──────────────────────────────────────────────
  for (const i of [11, 5]) {
    const { F, L, H } = wall(i), m = L / 2, hi = H - 0.06;
    // panel edge steps up mid-length to expose the light bar, as in the side view
    panel(F, [[0.12, 0.3], [0.12, hi - 0.12], [0.24, hi], [L - 0.24, hi], [L - 0.12, hi - 0.12], [L - 0.12, 0.2], [m + 1.2, 0.2], [m + 0.75, 0.4], [m - 0.75, 0.4], [m - 1.2, 0.2], [0.2, 0.2]], 'panel-side', 0.04);
    glow(F, [[0.12, 0.1], [m - 1.28, 0.1], [m - 0.75, 0.31], [m + 0.75, 0.31], [m + 1.28, 0.1], [L - 0.14, 0.1]], 0.06);
    branch(F, m - 1.75, H * 0.62, 2.4, 0.56, 0.042, [[0, 0.6], [0.5, 0.4], [1, 0.6]], [[0.2, 0.5, 0.1], [0.42, 0.42, 0.18], [0.6, 0.62, 0.1], [0.78, 0.5, 0.14]], { seed: 50 + i, twigs: 9, thickness: 0.09 });
    branch(F, m + 1.75, H * 0.62, 2.4, 0.56, 0.042, [[0, 0.5], [0.5, 0.62], [1, 0.42]], [[0.24, 0.5, 0.17], [0.4, 0.66, 0.11], [0.7, 0.44, 0.15], [0.88, 0.55, 0.09]], { seed: 60 + i, twigs: 9, thickness: 0.09 });
  }
  // glowing triangles on the corner facets
  for (const i of [0, 4, 6, 10]) {
    const { F, L, H } = wall(i);
    const tri = [[L * 0.22, 0.14], [L * 0.78, 0.14], [L * 0.5, H - 0.12]];
    panel(F, insetPoly(tri, 0.05), 'corner-facet', 0.025);
    glow(F, [tri[0], tri[2], tri[1], tri[0]].map((p) => [...p]), 0.032);
  }

  // ── Deck art ──────────────────────────────────────────────────────────
  const D = frame([0, DECK_Y, 0], [1, 0, 0], [0, 0, -1]); // u = x, v = -z
  {
    panel(D, [[-0.4, -6.0], [-0.4, -1.42], [-0.3, -1.28], [-0.14, -1.28], [-0.14, -6.12], [-0.3, -6.12]], 'panel-deck-left', 0.022);
    branch(D, -0.27, -2.6, 0.27, 2.3, 0.024, [[0.5, 1], [0.35, 0.6], [0.65, 0.3], [0.5, 0]], [[0.5, 0.1, 0.09], [0.4, 0.42, 0.07]], { seed: 71, twigs: 12, thickness: 0.18 });
    branch(D, -0.27, -4.9, 0.27, 2.1, 0.024, [[0.5, 1], [0.65, 0.6], [0.4, 0.3], [0.5, 0]], [[0.5, 0.52, 0.12], [0.55, 0.22, 0.075], [0.42, 0.86, 0.07]], { seed: 73, twigs: 12, thickness: 0.18 });
    const P = [[14.86, -5.42], [14.86, -1.36], [15.0, -1.24], [15.62, -1.24], [15.78, -1.42], [15.8, -5.28], [15.68, -5.42]];
    panel(D, insetPoly(P, -0.035), 'panel-deck-right', 0.02);
    const geo = plate(P, { depth: 0.032, bevel: 0.008 }), p = geo.attributes.position, uvA = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) uvA.setXY(i, (p.getX(i) - 14.86) / 0.94, (p.getY(i) + 5.42) / 4.18);
    add(geo, new THREE.MeshPhysicalMaterial({ map: art.texture(art.sidePanelArt(4.18 / 0.94), { aniso: maxAniso }), roughness: 0.4, clearcoat: 0.45, clearcoatRoughness: 0.3 }), 'landscape-panel', { matrix: D });
    for (const [x, z, s] of [[15.62, 1.55, 0.13], [15.28, 5.0, 0.09], [15.6, 4.95, 0.15], [15.05, 4.6, 0.08]]) flower(D, x, -z, s, 0.03);
    branch(D, 13.78, -0.55, 0.82, 1.0, 0, [[0.9, 1], [0.5, 0.7], [0.35, 0.3], [0.2, 0]], [[0.3, 0.12, 0.13], [0.36, 0.45, 0.14], [0.55, 0.78, 0.16], [0.82, 0.92, 0.09]], { seed: 79, twigs: 10, thickness: 0.06 });
    // seat for the volume knob
    const seat = new THREE.LatheGeometry([[KNOB.r + 0.16, 0], [KNOB.r + 0.16, 0.03], [KNOB.r + 0.135, 0.055], [KNOB.r + 0.05, 0.055], [KNOB.r + 0.03, 0.03], [KNOB.r - 0.1, 0.03]].map(([x, y]) => new THREE.Vector2(x, y)), 72);
    add(seat, body, 'knob-seat', { matrix: new THREE.Matrix4().makeTranslation(KNOB.x, DECK_Y, KNOB.z) });
  }

  // ── Underside ─────────────────────────────────────────────────────────
  {
    add(slab(outline(() => 0.34), [], 0, false), body, 'bottom-chassis', { cast: true });
    const B = frame([CENTER.x, 0, 3.3], [-1, 0, 0], [0, 0, -1]);
    const lift = 0.03;
    panel(B, [[-7.55, -2.85], [-7.75, -0.2], [-7.35, 0.95], [-5.6, 0.95], [-5.1, 2.1], [5.1, 2.1], [5.6, 0.95], [7.35, 0.95], [7.75, -0.2], [7.55, -2.85], [7.1, -3.2], [4.6, -3.2], [4.3, -3.05], [-4.3, -3.05], [-4.6, -3.2], [-7.1, -3.2]], 'panel-underside', lift);
    glow(B, [[-7.65, -2.75], [-7.84, -0.18], [-7.41, 1.05], [-5.66, 1.05], [-5.16, 2.2], [5.16, 2.2], [5.66, 1.05], [7.41, 1.05], [7.84, -0.18], [7.65, -2.75]], 0.075);
    decal(B, art.emblem(), 0, -0.2, 3.3, 3.3, lift + 0.003, 'emblem');
    decal(B, art.signature('Made by Sohail Akhtar'), 0, -2.42, 4.4, 0.55, lift + 0.004, 'signature');
    for (const s of [-1, 1]) {
      const M = B.clone().multiply(new THREE.Matrix4().makeScale(1, 1, 1));
      decal(M, art.clouds(s < 0 ? 2 : 6, s > 0), s * 3.95, -1.98, 3.4, 1.165, lift + 0.003, 'clouds');
      const path = s < 0 ? [[0, 1], [0.35, 0.68], [0.7, 0.34], [1, 0.02]] : [[1, 1], [0.65, 0.68], [0.3, 0.34], [0, 0.02]];
      const m = (x) => (s < 0 ? x : 1 - x);
      branch(M, s * 4.75, -0.55, 3.6, 4.0, lift, path, [[m(0.16), 0.84, 0.21], [m(0.4), 0.35, 0.27], [m(0.55), 0.3, 0.14], [m(0.62), 0.66, 0.24], [m(0.72), 0.34, 0.14], [m(0.84), 0.2, 0.27], [m(0.88), 0.05, 0.15], [m(0.3), 0.48, 0.13]], { seed: 80 + s, twigs: 13, thickness: 0.035 });
    }
    // feet: tall pads at the rear give the typing angle
    const pads = [];
    for (const [u, v, h] of [[-6.85, 1.95, FEET.rear], [6.85, 1.95, FEET.rear], [-6.85, -2.45, FEET.front], [6.85, -2.45, FEET.front]]) {
      const M = B.clone().multiply(new THREE.Matrix4().makeTranslation(u, v, 0));
      add(plate(capsulePoly(1.62, 0.62), { depth: 0.045, bevel: 0.015 }), body, 'foot-recess', { matrix: M });
      const c = (k) => capsulePoly(1.4 - k * 2, 0.42 - k * 2, 8);
      add(loft([ring(c(0), 0), ring(c(0.01), h - 0.04), ring(c(0.035), h), ring(c(0.06), h)], { center: [0, h, 0] }), rubber, 'foot', { matrix: M.clone().multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)), cast: true });
      pads.push([u, v]);
    }
    // case screws
    const head = mergeGeometries([new THREE.CylinderGeometry(0.1, 0.1, 0.03, 24), new THREE.TorusGeometry(0.115, 0.022, 8, 28).rotateX(Math.PI / 2)]);
    const socket = new THREE.CylinderGeometry(0.05, 0.05, 0.034, 6);
    const spots = [[-7.1, 0.35], [7.1, 0.35], [-4.2, 2.65], [4.2, 2.65], [-5.9, -2.9], [5.9, -2.9]];
    for (const [geo, mat, y, name] of [[head, new THREE.MeshStandardMaterial({ color: '#2b2a2f', metalness: 1, roughness: 0.35 }), 0.02, 'screws'], [socket, new THREE.MeshStandardMaterial({ color: '#030304' }), 0.022, 'screw-sockets']]) {
      const im = new THREE.InstancedMesh(geo, mat, spots.length); im.name = name;
      spots.forEach(([u, v], i) => im.setMatrixAt(i, B.clone().multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(u, v, y + (Math.abs(v - 0.35) < 0.1 || v < 0 ? lift : 0)))));
      im.computeBoundingSphere(); g.add(im);
    }
    // downward-firing light bar around the rim
    add(slab(outline(() => 0.4), [outline(() => 0.47)], -0.004, false), stripMat, 'underglow-bar');
  }

  // ── 3D cherry blossoms, one instanced draw ────────────────────────────
  const fm = new THREE.InstancedMesh(blossomGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.48, side: THREE.DoubleSide }), flowers.length);
  flowers.forEach((f, i) => { fm.setMatrixAt(i, f.m); fm.setColorAt(i, f.c); });
  fm.name = 'cherry-blossoms'; fm.receiveShadow = true; fm.castShadow = false; fm.computeBoundingSphere(); g.add(fm);

  return { group: root, body, wallAt: wall };
}
