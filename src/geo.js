// Small geometry kernel: polygon insets, corner rounding, ring lofts, mitred strips.
import * as THREE from 'three';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function area(poly) {
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
    s += x0 * z1 - x1 * z0;
  }
  return s / 2;
}

/** Inward unit normal of edge i (p[i] → p[i+1]). */
export function edgeNormal(poly, i, sign = Math.sign(area(poly))) {
  const [x0, z0] = poly[i], [x1, z1] = poly[(i + 1) % poly.length];
  const l = Math.hypot(x1 - x0, z1 - z0);
  return [(-(z1 - z0) / l) * sign, ((x1 - x0) / l) * sign];
}

/** Move every edge inward. d is a number or (nx, nz, i) => distance, where n is the inward normal. */
export function insetPoly(poly, d) {
  const n = poly.length, sign = Math.sign(area(poly));
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const [nx, nz] = edgeNormal(poly, i, sign);
    const k = typeof d === 'function' ? d(nx, nz, i) : d;
    return { px: p[0] + nx * k, pz: p[1] + nz * k, dx: q[0] - p[0], dz: q[1] - p[1] };
  });
  return poly.map((_, i) => {
    const a = lines[(i + n - 1) % n], b = lines[i];
    const det = a.dx * b.dz - a.dz * b.dx;
    if (Math.abs(det) < 1e-9) return [b.px, b.pz];
    const t = ((b.px - a.px) * b.dz - (b.pz - a.pz) * b.dx) / det;
    return [a.px + a.dx * t, a.pz + a.dz * t];
  });
}

/** Round every corner. Point count depends only on (poly.length, seg, sub), so results can be lofted. */
export function roundPoly(poly, r, seg = 4, sub = 0) {
  const n = poly.length, out = [];
  const arcs = poly.map((p, i) => {
    const a = poly[(i + n - 1) % n], b = poly[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]), lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const rr = typeof r === 'function' ? r(i) : r;
    const t = Math.min(rr, la * 0.48, lb * 0.48);
    const A = [p[0] + ((a[0] - p[0]) / la) * t, p[1] + ((a[1] - p[1]) / la) * t];
    const B = [p[0] + ((b[0] - p[0]) / lb) * t, p[1] + ((b[1] - p[1]) / lb) * t];
    const pts = [];
    for (let k = 0; k <= seg; k++) {
      // conic with weight √½ → exact circle on right angles
      const u = k / seg, w = Math.SQRT1_2;
      const c0 = (1 - u) * (1 - u), c1 = 2 * w * u * (1 - u), c2 = u * u, s = c0 + c1 + c2;
      pts.push([(A[0] * c0 + p[0] * c1 + B[0] * c2) / s, (A[1] * c0 + p[1] * c1 + B[1] * c2) / s]);
    }
    return pts;
  });
  for (let i = 0; i < n; i++) {
    out.push(...arcs[i]);
    const s = typeof sub === 'function' ? sub(i) : sub;
    const e = arcs[i][seg], f = arcs[(i + 1) % n][0];
    for (let k = 1; k <= s; k++) out.push([lerp(e[0], f[0], k / (s + 1)), lerp(e[1], f[1], k / (s + 1))]);
  }
  return out;
}

/**
 * Skin a list of rings ([x,y,z][] of equal length). Vertices are shared, and
 * computeVertexNormals is area-weighted, so micro-bevels give flat faces with soft edges.
 * facing: +1 normals point away from the ring axis, -1 toward it.
 */
export function loft(rings, { facing = 1, center = null, uv = null } = {}) {
  const n = rings[0].length, pos = [], idx = [], uvs = [];
  rings.forEach((r, ri) => r.forEach((p, i) => {
    pos.push(p[0], p[1], p[2]);
    if (uv) uvs.push(...uv(p, ri, i)); else uvs.push(p[0], p[2]);
  }));
  // decide winding from the first ring pair that has real area
  let cx = 0, cz = 0;
  rings[0].forEach((p) => { cx += p[0] / n; cz += p[2] / n; });
  let vote = 0;
  for (let i = 0; i < n; i++) {
    const a = rings[0][i], b = rings[0][(i + 1) % n];
    vote += (a[0] - cx) * (b[2] - cz) - (b[0] - cx) * (a[2] - cz);
  }
  const flip = (vote > 0) === (facing > 0);
  for (let r = 0; r < rings.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = r * n + i, b = r * n + j, c = (r + 1) * n + j, d = (r + 1) * n + i;
      if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
    }
  }
  if (center) {
    const c = pos.length / 3, r = (rings.length - 1) * n;
    pos.push(...center);
    if (uv) uvs.push(...uv(center, rings.length, 0)); else uvs.push(center[0], center[2]);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (flip) idx.push(r + i, c, r + j); else idx.push(r + i, r + j, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const ring = (pts, y) => pts.map(([x, z]) => [x, typeof y === 'function' ? y(x, z) : y, z]);

/** Flat horizontal face (outline with holes) at height y, facing up or down. */
export function slab(outline, holes, y, up = true) {
  const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
  for (const h of holes) shape.holes.push(new THREE.Path(h.map(([x, z]) => new THREE.Vector2(x, -z))));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  if (!up) {
    const ix = g.index.array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; }
    g.computeVertexNormals();
  }
  return g;
}

/** Rounded-corner THREE.Shape from a 2D polygon. */
export function polyShape(poly, r = 0, seg = 3) {
  const pts = r > 0 ? roundPoly(poly, r, seg) : poly;
  return new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
}

/** Bevelled plate lying in the XY plane and growing toward +Z. */
export function plate(poly, { depth = 0.04, bevel = 0.015, r = 0, holes = [] } = {}) {
  const s = polyShape(poly, r);
  for (const h of holes) s.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(1e-4, depth - bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments: 8,
  });
  return g;
}

/** Constant-width mitred ribbon along a 2D polyline, extruded toward +Z. */
export function strip(points, width, depth = 0.03, bevel = 0.006) {
  const n = points.length, L = [], R = [];
  for (let i = 0; i < n; i++) {
    const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    const d0 = norm([p[0] - a[0], p[1] - a[1]]), d1 = norm([b[0] - p[0], b[1] - p[1]]);
    const u = i === 0 ? d1 : d0, v = i === n - 1 ? d0 : d1;
    const t = norm([u[0] + v[0], u[1] + v[1]]);
    const m = [-t[1], t[0]];
    const k = width / 2 / Math.max(0.35, m[0] * -u[1] + m[1] * u[0]);
    L.push([p[0] + m[0] * k, p[1] + m[1] * k]);
    R.push([p[0] - m[0] * k, p[1] - m[1] * k]);
  }
  return plate([...L, ...R.reverse()], { depth, bevel });
}
const norm = ([x, y]) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

/** Stadium / capsule outline. */
export function capsulePoly(w, h, seg = 10) {
  const r = Math.min(w, h) / 2, out = [];
  const cx = w / 2 - r, cy = h / 2 - r;
  for (const [sx, sy, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
    for (let i = 0; i <= seg; i++) {
      const a = ((a0 + i / seg) * Math.PI) / 2;
      out.push([sx * cx + Math.cos(a) * r, sy * cy + Math.sin(a) * r]);
    }
  }
  return out;
}

/** Matrix for a local frame: origin, u axis (right), v axis (up), w = u × v (out). */
export function frame(o, u, v) {
  const U = new THREE.Vector3(...u).normalize(), V0 = new THREE.Vector3(...v);
  const W = new THREE.Vector3().crossVectors(U, V0).normalize();
  const V = new THREE.Vector3().crossVectors(W, U);
  return new THREE.Matrix4().makeBasis(U, V, W).setPosition(...o);
}

/** Five notched, cupped petals plus a raised heart. Radius 1, facing +Z. */
export function blossomGeometry(cup = 0.16) {
  const pos = [], col = [], idx = [];
  const R = 7, S = 8;
  for (let p = 0; p < 5; p++) {
    const a0 = (p / 5) * Math.PI * 2 + Math.PI / 2, base = pos.length / 3;
    const ca = Math.cos(a0), sa = Math.sin(a0);
    for (let i = 0; i <= R; i++) {
      const t = i / R;
      const half = 0.05 + 0.4 * Math.pow(Math.sin(Math.min(1, t * 0.93 + 0.05) * Math.PI), 0.62) * (0.55 + 0.45 * t);
      for (let j = 0; j <= S; j++) {
        const s = (j / S) * 2 - 1;
        const notch = i === R ? 0.13 * (1 - Math.min(1, Math.abs(s) * 2.2)) : 0;
        const rad = 0.1 + t * 0.9 * (1 - 0.06 * s * s) - notch;
        const x = rad, y = s * half;
        const z = 0.05 + cup * (t * t * 0.8 + s * s * 0.45 * Math.sin(t * Math.PI)) + p * 0.004;
        pos.push(x * ca - y * sa, x * sa + y * ca, z);
        const k = lerp(0.42, 1, smooth(0, 0.65, t)) * (1 - 0.12 * (1 - Math.abs(s)));
        col.push(1 * lerp(0.75, 1, k), k, k);
      }
    }
    for (let i = 0; i < R; i++) for (let j = 0; j < S; j++) {
      const a = base + i * (S + 1) + j, b = a + S + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  { // domed heart
    const base = pos.length / 3; pos.push(0, 0, 0.13); col.push(0.55, 0.06, 0.06);
    for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; pos.push(Math.cos(a) * 0.17, Math.sin(a) * 0.17, 0.06); col.push(0.6, 0.12, 0.12); idx.push(base, base + 1 + k, base + 1 + ((k + 1) % 10)); }
  }
  // stamens
  for (let k = 0; k < 10; k++) {
    const a = (k / 10) * Math.PI * 2, r = k % 2 ? 0.3 : 0.2, base = pos.length / 3, w = 0.028;
    const c = [Math.cos(a) * r, Math.sin(a) * r];
    for (const [dx, dy, dz] of [[-w, 0, 0.1], [0, -w, 0.1], [w, 0, 0.1], [0, w, 0.1], [0, 0, 0.2]]) { pos.push(c[0] + dx, c[1] + dy, dz + 0.05); col.push(1, 0.72, 0.45); }
    idx.push(base, base + 1, base + 4, base + 1, base + 2, base + 4, base + 2, base + 3, base + 4, base + 3, base, base + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
