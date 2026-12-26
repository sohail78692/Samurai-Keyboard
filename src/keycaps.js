// Keycaps, legends, switches, stabilisers and per-key LEDs.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KEYS, ROW_SCULPT, CAP_Y, PLATE_Y, CENTER, TRAVEL } from './layout.js';
import { insetPoly, roundPoly, loft, ring, clamp, lerp } from './geo.js';
import { patch } from './lighting.js';
import * as art from './art.js';

const GAP = 0.05; // clearance between neighbouring caps
const INS = { side: 0.125, back: 0.07, front: 0.165, notch: 0.06 };

/** Height of the typing surface in cap space. */
function topSurface(key) {
  const { h, tilt } = ROW_SCULPT[key.row];
  const hx = key.w / 2 - GAP / 2 - INS.side, hz = key.d / 2 - GAP / 2 - (INS.back + INS.front) / 2, zc = (INS.back - INS.front) / 2;
  if (key.code === 'Space') return (x, z) => h - 0.03 - tilt * -(z - zc) * 0.4 + 0.045 * (1 - clamp((z - zc) / hz, -1.15, 1.15) ** 2);
  const dish = key.w > 1.4 ? 0.03 : 0.042;
  return (x, z) => {
    const u = clamp(x / hx, -1, 1), v = clamp((z - zc) / hz, -1, 1);
    return h - tilt * (z - zc) - dish * (1 - u * u) * (1 - 0.3 * v * v);
  };
}

function capGeometry(key) {
  const hw = key.w / 2 - GAP / 2, hd = key.d / 2 - GAP / 2, top = topSurface(key);
  let poly = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]], notchEdges = [];
  let hub = [0, (INS.back - INS.front) / 2];
  if (key.notch) {
    const nx = key.notch.x - key.x - GAP / 2, nz = key.notch.z - key.z - GAP / 2;
    poly = [[-hw, -hd], [hw, -hd], [hw, nz], [nx, nz], [nx, hd], [-hw, hd]];
    notchEdges = [2, 3];
    hub = [(-hw + nx) / 2, (-hd + nz) / 2 + 0.01];
  }
  // per-edge taper: caps lean back, so the front wall is the deepest
  const ins = (k, extra = 0) => (nx, nz, i) => {
    const base = notchEdges.includes(i) ? INS.notch : Math.abs(nx) > 0.5 ? INS.side : nz > 0 ? INS.back : INS.front;
    return base * k + extra;
  };
  const seg = 7, along = Math.max(6, Math.round(key.w * 7));
  const sub = (i) => (i === 0 || (poly.length === 4 ? i === 2 : i === 4 || i === 2) ? along : 5);
  const outline = (k, extra, r) => roundPoly(insetPoly(poly, ins(k, extra)), r, seg, sub);

  const rings = [], fil = 0.036, wall = 9;
  const ref = outline(1, 0, 0.13); // top edge, used for the wall height at each point
  // underside lip, so lifted caps read as hollow shells
  const lip = outline(0, 0.075, 0.05), base = outline(0, 0, 0.075);
  rings.push(ref.map(([x, z]) => [x * 0.86, 0.3, z * 0.86]), ring(lip, 0.0), ring(outline(0, 0.012, 0.075), 0), ring(base, 0.012));
  for (let i = 1; i <= wall; i++) {
    const t = i / wall, k = t ** 1.12, o = outline(k, 0, lerp(0.075, 0.13, t));
    rings.push(o.map(([x, z], j) => [x, 0.012 + t * (top(ref[j][0], ref[j][1]) - fil - 0.012), z]));
  }
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * Math.PI * 0.5, o = outline(1, fil * (1 - Math.cos(a)), 0.13);
    rings.push(o.map(([x, z]) => [x, top(x, z) - fil * (1 - Math.sin(a)), z]));
  }
  const edge = outline(1, fil, 0.13);
  for (const s of [0.93, 0.8, 0.6, 0.38, 0.17]) rings.push(edge.map(([x, z]) => { const X = lerp(hub[0], x, s), Z = lerp(hub[1], z, s); return [X, top(X, Z), Z]; }));

  // Artwork unwraps from the top surface down the walls; plain caps use planar coordinates for grain.
  const painted = key.tone.startsWith('art');
  const uv = painted
    ? (p, ri, i) => {
      const [bx, , bz] = p;
      if (ri < 4) return [bx + (base[i][0] - ref[i][0]) * 1.5, bz + (base[i][1] - ref[i][1]) * 1.5];
      const t = clamp((ri - 3) / wall, 0, 1);
      return ri <= 3 + wall ? [ref[i][0] + (base[i][0] - ref[i][0]) * (1 - t) * 2.5, ref[i][1] + (base[i][1] - ref[i][1]) * (1 - t) * 2.5] : [bx, bz];
    }
    : (p) => [p[0] * 1.6 + p[1] * 1.1, p[2] * 1.6 + p[1] * 1.1];
  const g = loft(rings, { center: [hub[0], top(...hub), hub[1]], uv });
  if (painted) {
    const a = g.attributes.uv; let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (let i = 0; i < a.count; i++) { x0 = Math.min(x0, a.getX(i)); x1 = Math.max(x1, a.getX(i)); y0 = Math.min(y0, a.getY(i)); y1 = Math.max(y1, a.getY(i)); }
    for (let i = 0; i < a.count; i++) a.setXY(i, (a.getX(i) - x0) / (x1 - x0), 1 - (a.getY(i) - y0) / (y1 - y0));
  }
  return g;
}

/** Legend footprint on the cap, in u. */
function legendSize(key) {
  const w = key.w - GAP - INS.side * 2 - 0.05;
  return { w: Math.min(w, ['icon', 'tab', 'text'].includes(key.legend.t) ? 1.25 : 0.62), h: 0.62 };
}

function legendGeometry(key, rect) {
  const { w, h } = legendSize(key), top = topSurface(key), nx = 14, nz = 10;
  const cx = key.legend.dx ?? 0, cz = (INS.back - INS.front) / 2 + (key.legend.dz ?? 0);
  const pos = [], uv = [], idx = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = cx + (i / nx - 0.5) * w, z = cz + (j / nz - 0.5) * h;
    pos.push(x, top(x, z) + 0.0022, z);
    uv.push(lerp(rect.u0, rect.u1, i / nx), lerp(rect.v1, rect.v0, j / nz));
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + nx + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const box = (w, h, d, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const bevelBox = (w, d, y0, y1, taper, r = 0.04) => {
  const p = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]], b = 0.02;
  const o = (k, rr) => roundPoly(insetPoly(p, k), rr, 3);
  return loft([ring(o(0, r), y0), ring(o(taper * 0.9, r), y1 - b), ring(o(taper + b, r), y1), ring(o(taper + b + 0.03, r), y1)], { center: [0, y1, 0] });
};

export const SWITCH_COLORS = { linear: '#c4181f', tactile: '#7d4a2c', clicky: '#1f63b8' };

export function buildKeys(maxAniso) {
  const group = new THREE.Group(); group.name = 'keys';
  const bump = art.texture(art.grain(), { srgb: false, repeat: true });
  const pbt = (color, o = {}) => patch(new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0, bumpMap: bump, bumpScale: 0.3, ...o }), 'cap');
  const painted = (c) => pbt('#ffffff', { map: art.texture(c, { aniso: maxAniso }), bumpMap: null, roughness: 0.5 });
  const mats = {
    cream: pbt('#e2cfb9'), black: pbt('#1d1e25', { roughness: 0.52 }), red: pbt('#ad0c13', { roughness: 0.5 }),
    artS: painted(art.keyArtS()), artP: painted(art.keyArtP()), artSpace: painted(art.spacebarArt()),
  };
  const atlas = art.legendAtlas(KEYS, legendSize);
  const legendMat = patch(new THREE.MeshStandardMaterial({
    map: art.texture(atlas.canvas, { aniso: maxAniso }), transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }), 'legend');

  const cache = new Map(), caps = [];
  for (const key of KEYS) {
    const id = [key.row, key.w, key.d, key.notch ? key.code : '', key.tone.startsWith('art')].join('|');
    if (!cache.has(id)) cache.set(id, capGeometry(key));
    const node = new THREE.Group();
    node.name = key.code;
    node.position.set(key.x - CENTER.x, CAP_Y, key.z - CENTER.z);
    const mesh = new THREE.Mesh(cache.get(id), mats[key.tone]);
    mesh.name = `cap:${key.code}`; mesh.castShadow = mesh.receiveShadow = true; mesh.userData.keyId = key.id;
    node.add(mesh);
    if (key.legend) {
      const l = new THREE.Mesh(legendGeometry(key, atlas.rects.get(key.id)), legendMat);
      l.name = `legend:${key.code}`; l.receiveShadow = true; l.renderOrder = 2; l.layers.set(1);
      node.add(l);
    }
    group.add(node);
    caps.push({ key, node, mesh, restY: CAP_Y });
  }

  // ── Switches ────────────────────────────────────────────────────────────
  // The mount centre avoids notches, so every switch sits under solid cap.
  const mounts = KEYS.map((k) => {
    let x = k.x, z = k.z;
    if (k.code === 'ShiftRight') x -= 0.1;
    if (k.code === 'ControlRight') { x -= 0.02; z -= 0.12; }
    return { k, x: x - CENTER.x, z: z - CENTER.z, s: k.code === 'ControlRight' ? 0.62 : k.row === 'ar' ? 0.94 : 1 };
  });
  const inst = (geo, mat, list, place, name) => {
    const m = new THREE.InstancedMesh(geo, mat, list.length), M = new THREE.Matrix4();
    list.forEach((it, i) => { place(M, it); m.setMatrixAt(i, M); });
    m.name = name; m.receiveShadow = true; m.layers.set(1); m.computeBoundingSphere(); group.add(m); return m;
  };
  const at = (M, it) => M.makeScale(it.s, 1, it.s).setPosition(it.x, PLATE_Y, it.z);

  const bottomG = mergeGeometries([bevelBox(0.8, 0.8, -0.02, 0.05, 0.01), box(0.2, 0.06, 0.84, 0, 0.0, 0), box(0.84, 0.045, 0.2, 0, 0, 0)]);
  const topG = mergeGeometries([bevelBox(0.72, 0.72, 0.05, 0.25, 0.09), box(0.34, 0.03, 0.05, 0, 0.255, -0.2), box(0.05, 0.02, 0.3, -0.2, 0.255, 0.02), box(0.05, 0.02, 0.3, 0.2, 0.255, 0.02)]);
  inst(bottomG, new THREE.MeshStandardMaterial({ color: '#141417', roughness: 0.5 }), mounts, at, 'switch-bottom-housings');
  inst(topG, new THREE.MeshPhysicalMaterial({ color: '#2a2529', roughness: 0.28, clearcoat: 0.6 }), mounts, at, 'switch-top-housings');
  const stemG = mergeGeometries([bevelBox(0.3, 0.24, -0.02, 0.06, 0.01, 0.03), box(0.21, 0.19, 0.06, 0, 0.12, 0), box(0.06, 0.19, 0.21, 0, 0.12, 0)]);
  const stemMat = new THREE.MeshPhysicalMaterial({ color: SWITCH_COLORS.linear, roughness: 0.35, clearcoat: 0.3 });
  const STEM_Y = PLATE_Y + 0.25;
  const stems = inst(stemG, stemMat, mounts, (M, it) => M.makeScale(it.s, 1, it.s).setPosition(it.x, STEM_Y, it.z), 'switch-stems');
  stems.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  // LED window at the north edge of each switch
  inst(box(0.16, 0.03, 0.07, 0, 0.055, -0.4), patch(new THREE.MeshStandardMaterial({ color: '#201818', roughness: 0.4 }), 'led'), mounts, at, 'switch-leds');

  // ── Stabilisers ─────────────────────────────────────────────────────────
  const stabs = [];
  for (const m of mounts) if (m.k.stab) for (const s of [-1, 1]) stabs.push({ x: m.x + s * m.k.stab, z: m.z + 0.02, s: 1 });
  inst(mergeGeometries([bevelBox(0.17, 0.5, 0, 0.2, 0.012, 0.03), box(0.1, 0.05, 0.16, 0, 0.22, 0.04)]), new THREE.MeshStandardMaterial({ color: '#101013', roughness: 0.45 }), stabs, at, 'stabiliser-housings');
  const stabStem = inst(box(0.08, 0.22, 0.12, 0, 0.26, 0.04), new THREE.MeshStandardMaterial({ color: '#d8c7ae', roughness: 0.5 }), stabs, at, 'stabiliser-stems');
  stabStem.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const steel = new THREE.MeshStandardMaterial({ color: '#c9b37c', metalness: 1, roughness: 0.28 });
  for (const m of mounts) if (m.k.stab) {
    const s = m.k.stab, y = PLATE_Y + 0.07;
    const c = new THREE.CatmullRomCurve3([[-s, y, 0.18], [-s, y, -0.32], [-s + 0.06, y, -0.4], [s - 0.06, y, -0.4], [s, y, -0.32], [s, y, 0.18]].map(([x, yy, z]) => new THREE.Vector3(m.x + x, yy, m.z + z)), false, 'catmullrom', 0.05);
    const wire = new THREE.Mesh(new THREE.TubeGeometry(c, 60, 0.02, 8), steel);
    wire.name = `stabiliser-wire:${m.k.code}`; group.add(wire);
  }

  const M = new THREE.Matrix4();
  const stabIndex = new Map(); { let i = 0; for (const m of mounts) if (m.k.stab) { stabIndex.set(m.k.id, i); i += 2; } }
  /** Push stem and stabiliser inserts down with the cap. */
  function setDepth(id, d) {
    const m = mounts[id];
    stems.setMatrixAt(id, M.makeScale(m.s, 1, m.s).setPosition(m.x, STEM_Y - d, m.z)); stems.instanceMatrix.needsUpdate = true;
    const si = stabIndex.get(id);
    if (si !== undefined) { for (const j of [0, 1]) { const b = stabs[si + j]; stabStem.setMatrixAt(si + j, M.makeTranslation(b.x, PLATE_Y - d, b.z)); } stabStem.instanceMatrix.needsUpdate = true; }
  }
  return { group, caps, setDepth, setSwitch: (t) => stemMat.color.set(SWITCH_COLORS[t]), atlasUse: atlas.used, travel: TRAVEL };
}
