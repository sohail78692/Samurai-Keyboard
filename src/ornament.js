// Kabuto + menpo ornament, braided cord, ring and tassel. All sculpted from math.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CENTER, DECK_Y } from './layout.js';
import { plate, blossomGeometry, rng, lerp, clamp, smooth } from './geo.js';
import { FEET } from './chassis.js';

const D2R = Math.PI / 180;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

/** Grid surface from f(u,v) → [x,y,z], optional colour. */
function surface(f, nu, nv, { color = null, flip = false } = {}) {
  const pos = [], idx = [], uv = [], col = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = f(i / nu, j / nv); pos.push(...p); uv.push(i / nu, j / nv);
    if (color) col.push(...color(i / nu, j / nv, p));
  }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
    if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Twisted rope: each strand is a fibrous tube wound around the guide curve. */
function rope(curve, R, { strands = 3, turns = 10, steps = 160, closed = false, dir = 1 } = {}) {
  const fr = curve.computeFrenetFrames(steps, closed), parts = [], RAD = 12;
  for (let k = 0; k < strands; k++) {
    const pos = [], idx = [];
    for (let i = 0; i <= steps; i++) {
      const u = i / steps, P = curve.getPointAt(closed ? u % 1 : u), N = fr.normals[i], B = fr.binormals[i];
      const ph = dir * turns * Math.PI * 2 * u + (k / strands) * Math.PI * 2;
      const cx = Math.cos(ph) * R * 0.5, cy = Math.sin(ph) * R * 0.5;
      for (let j = 0; j < RAD; j++) {
        const a = (j / RAD) * Math.PI * 2, rr = R * 0.56 * (1 + (j % 2 ? 0.07 : -0.05));
        const x = cx + Math.cos(a - ph * 0.6) * rr, y = cy + Math.sin(a - ph * 0.6) * rr;
        pos.push(P.x + N.x * x + B.x * y, P.y + N.y * x + B.y * y, P.z + N.z * x + B.z * y);
      }
    }
    for (let i = 0; i < steps; i++) for (let j = 0; j < RAD; j++) {
      const a = i * RAD + j, b = i * RAD + ((j + 1) % RAD), c = a + RAD, d = b + RAD;
      idx.push(a, b, c, b, d, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts);
}

// ── Menpo: displacement sculpt over an ellipsoid ─────────────────────────
const gs = (d, s) => Math.exp(-(d * d) / (s * s));
const blob = (x, y, cx, cy, sx, sy, rot = 0) => {
  const c = Math.cos(rot), s = Math.sin(rot), dx = x - cx, dy = y - cy, u = dx * c + dy * s, v = -dx * s + dy * c;
  return Math.exp(-((u * u) / (sx * sx) + (v * v) / (sy * sy)));
};
const EYE = { x: 0.35, y: 0.17, rot: 0.3 };

function sculpt(X, Y) {
  const x = Math.abs(X); let d = 0;
  // furious brow: low at the nose, sweeping up and out
  const browY = 0.27 + 0.42 * x - 0.22 * x * x;
  d += 0.17 * gs(Y - browY, 0.085) * smooth(0.02, 0.14, x) * (1 - smooth(0.62, 0.9, x));
  d += 0.06 * gs(Y - browY - 0.15, 0.05) * smooth(0.05, 0.2, x) * (1 - smooth(0.5, 0.8, x));
  d += 0.035 * gs(Y - browY - 0.27, 0.04) * (1 - smooth(0.3, 0.7, x));
  d -= 0.05 * blob(x, Y, 0.05, 0.34, 0.025, 0.12);
  // sockets
  d -= 0.12 * blob(x, Y, EYE.x, EYE.y - 0.01, 0.2, 0.095, EYE.rot);
  // cheekbones and hollow below
  d += 0.17 * blob(x, Y, 0.56, -0.09, 0.2, 0.12, 0.45);
  d += 0.03 * blob(x, Y, 0.36, 0.0, 0.16, 0.04, 0.2);
  d -= 0.1 * blob(x, Y, 0.6, -0.4, 0.13, 0.2, 0.3);
  // nose
  d += 0.2 * gs(x, 0.085) * smooth(-0.24, -0.1, Y) * (1 - smooth(0.12, 0.36, Y));
  d += 0.17 * blob(x, Y, 0, -0.13, 0.12, 0.09);
  d += 0.13 * blob(x, Y, 0.15, -0.17, 0.075, 0.065);
  d -= 0.1 * blob(x, Y, 0.075, -0.235, 0.035, 0.025);
  d += 0.03 * Math.sin(Y * 78) * gs(x, 0.13) * gs(Y - 0.13, 0.1);
  // snarl folds
  const fold = 0.2 + 0.36 * smooth(-0.12, -0.6, Y);
  d += 0.07 * gs(x - fold - 0.04, 0.045) * smooth(-0.72, -0.5, Y) * (1 - smooth(-0.2, -0.1, Y));
  d -= 0.06 * gs(x - fold + 0.045, 0.028) * smooth(-0.72, -0.5, Y) * (1 - smooth(-0.24, -0.12, Y));
  // mouth, corners dragged down
  const my = -0.45 - 0.34 * x * x, inM = 1 - smooth(0.32, 0.43, x);
  d += 0.09 * gs(Y - my - 0.1, 0.05) * inM; d += 0.1 * gs(Y - my + 0.115, 0.05) * inM;
  d -= 0.13 * gs(Y - my, 0.052) * inM;
  // chin with a cleft and concentric age lines on the cheeks
  d += 0.15 * blob(x, Y, 0, -0.84, 0.28, 0.12); d -= 0.05 * blob(x, Y, 0, -0.86, 0.035, 0.09);
  const rr = Math.hypot(x * 0.9, (Y + 0.42) * 0.9);
  d += 0.016 * Math.sin(rr * 62) * smooth(0.42, 0.5, x) * (1 - smooth(0.8, 0.95, x)) * smooth(-0.8, -0.6, Y) * (1 - smooth(-0.2, -0.05, Y));
  return d;
}

const FACE = { a: 0.64, b: 0.72, c: 0.46, o: [0, -0.3, 0.4] };
const facePoint = (yaw, pitch, lift = 0) => {
  const nx = Math.cos(pitch) * Math.sin(yaw), ny = Math.sin(pitch), nz = Math.cos(pitch) * Math.cos(yaw);
  const d = sculpt(nx, ny) * smooth(-0.1, 0.35, nz) + lift, jaw = 1 - 0.2 * smooth(-0.35, -0.95, ny);
  return [FACE.o[0] + nx * (FACE.a + d * 0.6) * jaw, FACE.o[1] + ny * (FACE.b + d * 0.4), FACE.o[2] + nz * (FACE.c + d * 1.25)];
};

function buildHead(mats) {
  const h = new THREE.Group();
  const add = (geo, mat, name, cast = true) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; h.add(m); return m; };
  const RX = 0.8, RF = 0.88, RB = 0.4, HB = 0.86, Y0 = 0.17;
  const rz = (c) => (c > 0 ? RF : RB);
  const bowl = (th, ph, out = 0) => {
    const c = Math.cos(ph) ** 0.82, s = Math.sin(ph), ct = Math.cos(th);
    return [Math.sin(th) * (RX * c + out * c), Y0 + s * (HB + out), ct * (rz(ct) * c + out * c)];
  };

  // hachi: sixteen overlapping plates, each lapping its neighbour with a raised flange
  const PL = 16;
  add(surface((u, v) => {
    const th = u * Math.PI * 2, ph = v * Math.PI * 0.5, f = (u * PL + 0.5) % 1, fade = 1 - smooth(0.8, 0.97, v);
    const seam = 0.012 * gs(((v * 5 + (Math.floor(u * PL + 0.5) % 2) * 0.5) % 1) - 0.5, 0.06);
    return bowl(th, ph, fade * (0.03 * f + 0.045 * gs(f - 0.93, 0.055) - seam));
  }, PL * 16, 48), mats.lacquer, 'kabuto-bowl');
  { // rivets
    const spots = [];
    for (let k = 0; k < PL; k++) for (let j = 0; j < 6; j++) { const th = ((k + 0.42 - 0.5) / PL) * Math.PI * 2; if (Math.cos(th) > -0.35) spots.push(bowl(th, (0.1 + j * 0.125) * Math.PI * 0.5, 0.022)); }
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.018, 10, 8), mats.dark, spots.length), M = new THREE.Matrix4();
    spots.forEach((p, i) => im.setMatrixAt(i, M.makeTranslation(...p))); im.name = 'kabuto-rivets'; im.computeBoundingSphere(); h.add(im);
  }
  const lathe = (pts, n = 40) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), n);
  add(lathe([[0.2, 0], [0.2, 0.03], [0.14, 0.05], [0.14, 0.07], [0.09, 0.09], [0.085, 0.13], [0.03, 0.15], [0, 0.15]]).translate(0, Y0 + HB - 0.015, 0), mats.gold, 'kabuto-tehen');

  // rim band with gold piping
  const ell = (out, y) => new THREE.CatmullRomCurve3([...Array(48)].map((_, i) => { const p = bowl((i / 48) * Math.PI * 2, 0, out); return V(p[0], y, p[2]); }), true);
  add(surface((u, v) => { const p = bowl(u * Math.PI * 2, 0, 0.035 + 0.02 * Math.sin(v * Math.PI)); return [p[0], Y0 - 0.05 + v * 0.13, p[2]]; }, 120, 6), mats.lacquer, 'kabuto-band');
  add(mergeGeometries([new THREE.TubeGeometry(ell(0.045, Y0 + 0.085), 140, 0.016, 8, true), new THREE.TubeGeometry(ell(0.045, Y0 - 0.05), 140, 0.016, 8, true)]), mats.gold, 'kabuto-piping');

  // mabizashi (brow visor)
  const vis = (u, v, t = 0) => {
    const th = lerp(-74, 74, u) * D2R, p = bowl(th, 0, 0.03), k = Math.cos(th * 1.05) ** 0.7, out = v * (0.07 + 0.09 * k);
    return [p[0] + Math.sin(th) * out, Y0 - 0.02 - v * (0.035 + 0.03 * k) - 0.02 * v * v + t, p[2] + Math.cos(th) * out];
  };
  add(mergeGeometries([surface((u, v) => vis(u, v, 0.02), 60, 8, { flip: false }), surface((u, v) => vis(u, v, -0.012), 60, 8, { flip: true })]), mats.lacquer2, 'kabuto-visor');
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...Array(31)].map((_, i) => V(...vis(i / 30, 1, 0.004)))), 90, 0.02, 8), mats.gold, 'kabuto-visor-trim');

  // shikoro: flared lamellar neck guard, laced in red
  const lace = [];
  for (const s of [-1, 1]) for (let b = 0; b < 3; b++) {
    const y1 = Y0 - 0.06 - b * 0.2, f = (u, v, off = 0) => {
      const th = s * lerp(58, 128, u) * D2R, ct = Math.cos(th), k = 0.05 + b * 0.075 + v * 0.13 + off + 0.012 * Math.abs(Math.sin(u * Math.PI * 9));
      return [Math.sin(th) * (RX + k), y1 - v * 0.23, ct * (rz(ct) * 0.95 + k)];
    };
    const flip = s > 0;
    add(mergeGeometries([surface((u, v) => f(u, v), 72, 5, { flip }), surface((u, v) => f(u, v, -0.035), 72, 5, { flip: !flip })]), mats.lacquer2, 'shikoro');
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...Array(21)].map((_, i) => V(...f(i / 20, 1, -0.012)))), 60, 0.018, 8), b === 2 ? mats.gold : mats.red, 'shikoro-trim');
    for (let i = 0; i < 9; i++) lace.push({ p: f((i + 0.5) / 9, 0.55, 0.012), r: s * lerp(58, 128, (i + 0.5) / 9) * D2R });
  }
  {
    const im = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.014, 0.08, 4, 8), mats.red, lace.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler();
    lace.forEach((l, i) => im.setMatrixAt(i, M.compose(V(...l.p), Q.setFromEuler(E.set(-0.4, l.r, 0, 'YXZ')), V(1, 1, 1)))); im.name = 'shikoro-lacing'; im.computeBoundingSphere(); h.add(im);
  }

  // fukigaeshi: gold-rimmed turn-backs
  for (const s of [-1, 1]) {
    const P = [[-0.27, -0.16], [0.18, -0.2], [0.3, 0.12], [0.2, 0.26], [-0.2, 0.2]].map(([x, y]) => [x * s, y]); if (s < 0) P.reverse();
    const w = new THREE.Group(); h.add(w);
    const bend = (geo) => { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - (p.getX(i) * s + 0.1) ** 2 * 0.9); geo.computeVertexNormals(); return geo; };
    const rim = new THREE.Mesh(bend(plate(P, { depth: 0.07, bevel: 0.022, r: 0.05 })), mats.gold); rim.name = 'fukigaeshi';
    const inner = new THREE.Mesh(bend(plate(P.map(([x, y]) => [x * 0.74 + 0.004 * s, y * 0.68 + 0.012]), { depth: 0.085, bevel: 0.012, r: 0.03 })), mats.lacquer2);
    const crest = new THREE.Mesh(blossomGeometry(0.1), mats.goldFlower); crest.scale.setScalar(0.085); crest.position.set(0.02 * s, 0.03, 0.078);
    for (const m of [rim, inner]) m.castShadow = true; w.add(rim, inner, crest);
    w.position.set(s * 0.93, Y0 + 0.02, 0.44); w.rotation.set(-0.12, s * 0.62, s * -0.3, 'YXZ');
  }

  // kuwagata: golden horns lofted as bevelled blades that flare into hooked tips
  {
    //             x     y    inner outer  half-width either side of the spine
    const spine = [[0.04, 0.0, 0.06, 0.07], [0.25, 0.03, 0.08, 0.085], [0.44, 0.18, 0.095, 0.1], [0.54, 0.43, 0.105, 0.11], [0.59, 0.69, 0.12, 0.13], [0.68, 0.92, 0.155, 0.17], [0.82, 1.08, 0.2, 0.26], [0.95, 1.17, 0.215, 0.33]];
    const pc = new THREE.CatmullRomCurve3(spine.map(([x, y]) => V(x, y, 0))), wc = new THREE.CatmullRomCurve3(spine.map(([, , i, o]) => V(i, o, 0)));
    const D = 0.045, N = 64;
    // cross-section: raised borders around a recessed field, rounded edges
    const sec = [[-1, 0.55], [-0.95, 0.95], [-0.86, 1], [-0.76, 0.98], [-0.7, 0.62], [0, 0.72], [0.7, 0.62], [0.76, 0.98], [0.86, 1], [0.95, 0.95], [1, 0.55], [1, -0.7], [0.92, -1], [-0.92, -1], [-1, -0.7]];
    for (const s of [-1, 1]) {
      const pos = [], idx = [], M = sec.length;
      for (let i = 0; i <= N; i++) {
        const t = i / N, p = pc.getPoint(t), d = pc.getTangent(t), w = wc.getPoint(t), l = Math.hypot(d.x, d.y), nx = d.y / l, ny = -d.x / l;
        for (const [a, b] of sec) {
          const k = a > 0 ? w.y : w.x, x = p.x + nx * a * k, y = p.y + ny * a * k;
          pos.push(x * s, y, D * b - x * x * 0.24 + y * y * 0.07);
        }
      }
      const q = (a, b, c, e) => (s > 0 ? idx.push(a, b, c, b, e, c) : idx.push(a, c, b, b, c, e));
      for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const k = (j + 1) % M; q(i * M + j, i * M + k, (i + 1) * M + j, (i + 1) * M + k); }
      { const e = pos.length / 3, L = N * M; let cx = 0, cy = 0, cz = 0; for (let j = 0; j < M; j++) { cx += pos[(L + j) * 3] / M; cy += pos[(L + j) * 3 + 1] / M; cz += pos[(L + j) * 3 + 2] / M; } pos.push(cx, cy, cz); for (let j = 0; j < M; j++) { const k = (j + 1) % M; if (s > 0) idx.push(L + j, L + k, e); else idx.push(L + k, L + j, e); } }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      const m = add(g, mats.horn, 'kuwagata'); m.position.set(0, Y0 + 0.12, 1.0); m.rotation.x = -0.3;
    }
    // medallion
    const md = new THREE.Group(); md.position.set(0, Y0 + 0.13, 0.99); md.rotation.x = -0.22; h.add(md);
    const disc = new THREE.Mesh(lathe([[0.2, 0], [0.215, 0.03], [0.215, 0.07], [0.19, 0.095], [0.165, 0.085], [0.155, 0.06], [0.12, 0.06], [0.11, 0.09], [0, 0.095]], 48).rotateX(Math.PI / 2), mats.gold); disc.castShadow = true; disc.name = 'maedate-medallion';
    const cr = new THREE.Mesh(blossomGeometry(0.14), mats.goldFlower); cr.scale.set(0.115, 0.115, 0.13); cr.position.z = 0.088;
    const beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.014, 8, 6), mats.gold, 20), M = new THREE.Matrix4();
    for (let i = 0; i < 20; i++) beads.setMatrixAt(i, M.makeTranslation(Math.cos(i * 0.31416) * 0.138, Math.sin(i * 0.31416) * 0.138, 0.066)); beads.computeBoundingSphere();
    md.add(disc, cr, beads);
  }

  // menpo
  const toY = 88 * D2R, face = surface((u, v) => facePoint(lerp(-1.95, 1.95, u), lerp(-toY, 1.2, v)), 210, 200, {
    color: (u, v) => { // ember light caught in the creases
      const yaw = lerp(-1.95, 1.95, u), pit = lerp(-toY, 1.2, v), X = Math.abs(Math.cos(pit) * Math.sin(yaw)), Y = Math.sin(pit);
      const e = clamp(0.95 * blob(X, Y, EYE.x, EYE.y, 0.24, 0.12, EYE.rot) + 0.75 * blob(X, Y, 0.1, -0.5, 0.3, 0.07) + 0.4 * blob(X, Y, 0.68, -0.5, 0.12, 0.25), 0, 1);
      return [lerp(0.055, 0.42, e), lerp(0.052, 0.014, e), lerp(0.06, 0.014, e)];
    },
  });
  add(face, mats.mask, 'menpo');
  for (const s of [-1, 1]) {
    const yaw = s * Math.asin(EYE.x / Math.cos(Math.asin(EYE.y))), pit = Math.asin(EYE.y), p = facePoint(yaw, pit);
    const sh = new THREE.Shape(); sh.moveTo(-0.13, -0.02); sh.quadraticCurveTo(-0.01, 0.07, 0.145, 0.04); sh.quadraticCurveTo(0.03, -0.078, -0.13, -0.02);
    const eg = new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.012, bevelSegments: 3, curveSegments: 14 });
    const eye = new THREE.Mesh(eg, mats.eye), iris = new THREE.Mesh(new THREE.SphereGeometry(0.036, 18, 14), mats.iris), e = new THREE.Group();
    if (s < 0) eye.scale.x = -1;
    iris.scale.z = 0.5; iris.position.set(s * 0.0, 0.002, 0.022);
    e.add(eye, iris); e.position.set(p[0], p[1], p[2] + 0.05); e.rotation.set(-0.12, yaw * 0.55, s * 0.24, 'YXZ'); e.name = 'mask-eye'; h.add(e);
  }
  { // gilt teeth, fangs at the corners
    const parts = [];
    for (let i = -4; i <= 4; i++) {
      const x = i * 0.075, my = -0.45 - 0.34 * x * x, fang = Math.abs(i) === 3, yaw = Math.asin(clamp(x / Math.cos(Math.asin(my)), -1, 1));
      for (const up of [1, -1]) {
        const p = facePoint(yaw, Math.asin(my + up * 0.05)), len = fang ? (up > 0 ? 0.075 : 0.085) : 0.04;
        const g = new THREE.ConeGeometry(fang ? 0.02 : 0.022, len, 8); if (up > 0) g.rotateX(Math.PI);
        parts.push(g.translate(p[0], p[1] - up * len * 0.1, p[2] + 0.012));
      }
    }
    add(mergeGeometries(parts), mats.gold, 'menpo-teeth', false);
  }
  return h;
}

export function buildOrnament() {
  const root = new THREE.Group(); root.name = 'samurai-ornament';
  const mats = {
    lacquer: new THREE.MeshPhysicalMaterial({ color: '#1a191e', metalness: 0.65, roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.22, side: THREE.DoubleSide }),
    lacquer2: new THREE.MeshPhysicalMaterial({ color: '#1b1a1f', metalness: 0.5, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide }),
    dark: new THREE.MeshStandardMaterial({ color: '#3a363c', metalness: 0.9, roughness: 0.35 }),
    mask: new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.35, roughness: 0.36, clearcoat: 0.6, clearcoatRoughness: 0.25, side: THREE.DoubleSide }),
    gold: new THREE.MeshPhysicalMaterial({ color: '#c08a3a', metalness: 1, roughness: 0.33, clearcoat: 0.25, clearcoatRoughness: 0.3 }),
    horn: new THREE.MeshPhysicalMaterial({ color: '#c8923f', metalness: 1, roughness: 0.38, clearcoat: 0.25, clearcoatRoughness: 0.3, side: THREE.DoubleSide }),
    goldFlower: new THREE.MeshStandardMaterial({ color: '#d29a45', metalness: 1, roughness: 0.32, side: THREE.DoubleSide }),
    red: new THREE.MeshPhysicalMaterial({ color: '#93090e', roughness: 0.68, sheen: 0.35, sheenColor: new THREE.Color('#ff5a4a'), sheenRoughness: 0.5 }),
    tassel: new THREE.MeshPhysicalMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.66, sheen: 0.35, sheenColor: new THREE.Color('#ff6a55'), sheenRoughness: 0.45 }),
    eye: new THREE.MeshStandardMaterial({ color: '#200000', emissive: '#ff1c0a', emissiveIntensity: 3.6 }),
    iris: new THREE.MeshStandardMaterial({ color: '#200000', emissive: '#ff7a22', emissiveIntensity: 6 }),
  };
  const head = buildHead(mats);
  head.position.set(0.0 - CENTER.x, DECK_Y + 0.46, 0.13 - CENTER.z);
  head.rotation.x = -57 * D2R;
  head.scale.setScalar(0.94);
  root.add(head);

  // cradle that carries the ornament off the deck
  const cradle = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.5, 40).scale(1, 1, 0.8), mats.lacquer2);
  cradle.position.set(0.05 - CENTER.x, DECK_Y + 0.2, 0.12 - CENTER.z); cradle.castShadow = cradle.receiveShadow = true; cradle.name = 'ornament-cradle'; root.add(cradle);

  // ── Cord, ring, tassel: laid along the left edge, resting on the desk ──
  const c = new THREE.Group(); c.position.set(-CENTER.x, 0, -CENTER.z); root.add(c);
  const add = (geo, mat, name) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = m.receiveShadow = true; c.add(m); return m; };
  const desk = (z) => -FEET.front - ((5.75 - z) * (FEET.rear - FEET.front)) / 4.4;
  const X = -1.2, R = 0.155;
  const path = (dx) => new THREE.CatmullRomCurve3([
    V(-0.62, 1.86, 0.2), V(-0.93 + dx * 0.5, 1.83, 0.42), V(-1.1 + dx, 1.45, 0.78), V(X + dx, 0.85, 1.28), V(X + dx, 0.32, 1.9),
    V(X + dx, desk(2.5) + 0.17, 2.5), V(X + dx * 0.9, desk(3) + 0.16, 2.95), V(X + dx * 0.3, desk(3.3) + 0.2, 3.32),
  ]);
  add(rope(path(-0.165), R, { turns: 5.5, steps: 200 }), mats.red, 'cord-left');
  add(rope(path(0.15), R, { turns: 5.5, steps: 200, dir: -1 }), mats.red, 'cord-right');

  const circle = (r, y, z, tilt = 0) => new THREE.CatmullRomCurve3([...Array(40)].map((_, i) => { const a = (i / 40) * Math.PI * 2; return V(X + Math.cos(a) * r, y + Math.sin(a) * r * Math.sin(tilt), z + Math.sin(a) * r * Math.cos(tilt)); }), true);
  add(rope(circle(0.4, desk(3.8) + 0.15, 3.82, -0.05), 0.12, { strands: 4, turns: 9, steps: 220, closed: true }), mats.red, 'cord-ring');
  // binding knots, each a coil wrapped across the joint
  const knot = (z, r, w, n) => { const g = []; for (let i = 0; i < n; i++) g.push(new THREE.TorusGeometry(r * (1 - 0.14 * Math.abs(i - (n - 1) / 2)), 0.05, 10, 32).rotateZ(0.12 * (i % 2 ? 1 : -1)).translate(X, desk(z) + 0.2, z + (i - (n - 1) / 2) * w)); return mergeGeometries(g); };
  add(knot(3.38, 0.15, 0.075, 4), mats.red, 'knot-upper'); add(knot(4.27, 0.13, 0.07, 3), mats.red, 'knot-lower');

  // tassel head: braided ball, then a bound neck
  const TX = X - 0.06, ty = desk(4.6) + 0.3;
  const ball = surface((u, v) => {
    const a = u * Math.PI * 2, p = (v - 0.5) * Math.PI, w = 0.012 * Math.sin(a * 9 + p * 7) * Math.sin(a * 9 - p * 7) * Math.cos(p) * 2.2, r = 0.27 + w;
    return [TX + 0.03 + Math.cos(a) * Math.cos(p) * r, ty - 0.02 + Math.sin(a) * Math.cos(p) * r, 4.56 + Math.sin(p) * r * 0.86];
  }, 144, 60, { flip: true });
  add(ball, mats.red, 'tassel-head');
  { const g = []; for (let i = 0; i < 4; i++) g.push(new THREE.TorusGeometry(0.235, 0.034, 8, 40).translate(TX, ty - 0.02, 4.78 + i * 0.052)); add(mergeGeometries(g), mats.red, 'tassel-neck'); }
  // ~420 separate threads
  const r = rng(12), pos = [], nor = [], col = [], idx = [], N = 420, SEG = 9, RAD = 5, q = V(0, 0, 0);
  for (let i = 0; i < N; i++) {
    const a = r() * Math.PI * 2, rr = Math.sqrt(lerp(0.06, 1, r())), z0 = 4.9, len = lerp(1.72, 1.98, r()), th = lerp(0.013, 0.021, r());
    const bow = lerp(0.04, 0.12, r()), jx = (r() - 0.5) * 0.09, jy = (r() - 0.5) * 0.05, k = lerp(0.4, 1.2, r()), base = pos.length / 3;
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG, sp = lerp(0.2, 0.56, t ** 0.8) + bow * Math.sin(t * Math.PI), z = z0 + len * t - 0.06 * rr * t, floor = desk(z) + 0.02;
      const x = TX + Math.cos(a) * rr * sp + jx * t * t, y = Math.max(floor + 0.015 * rr, lerp(ty - 0.02, desk(6.4) + 0.33, t) + Math.sin(a) * rr * sp * lerp(1, 0.62, t) + jy * t);
      for (let j = 0; j < RAD; j++) { const b = (j / RAD) * Math.PI * 2; q.set(Math.cos(b), Math.sin(b), 0); pos.push(x + q.x * th, y + q.y * th, z); nor.push(q.x, q.y, 0.1); const m = k * lerp(0.45, 1, rr) * lerp(0.8, 1.1, t); col.push(0.5 * m, 0.012 * m, 0.014 * m); }
    }
    for (let s = 0; s < SEG; s++) for (let j = 0; j < RAD; j++) { const A = base + s * RAD + j, B = base + s * RAD + ((j + 1) % RAD); idx.push(A, B, A + RAD, B, B + RAD, A + RAD); }
    const e = base + SEG * RAD; for (let j = 1; j < RAD - 1; j++) idx.push(e, e + j, e + j + 1);
  }
  const tg = new THREE.BufferGeometry();
  tg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); tg.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); tg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); tg.setIndex(idx);
  add(tg, mats.tassel, 'tassel-threads').receiveShadow = false; // threads are thinner than a shadow texel
  return { group: root, eyes: [mats.eye, mats.iris] };
}
