// Volume knob: knurled base, light ring, polished bezel, sakura cap.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { KNOB, DECK_Y, CENTER } from './layout.js';
import { blossomGeometry } from './geo.js';
import { patch } from './lighting.js';

const v2 = (a) => a.map(([x, y]) => new THREE.Vector2(x, y));

function knurl(r, y0, y1, teeth, depth) {
  const n = teeth * 6, pos = [], idx = [], rows = [[y0, -0.02], [y0 + 0.015, 0], [y1 - 0.015, 0], [y1, -0.02]];
  for (const [y, k] of rows) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, s = Math.cos(a * teeth), R = r + k - depth * (s > 0.55 ? 1 : s > 0.1 ? 0.5 : 0);
    pos.push(Math.cos(a) * R, y, Math.sin(a) * R);
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const k = (i + 1) % n, a = j * n + i, b = j * n + k, c = a + n, d = b + n; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function buildKnob() {
  const fixed = new THREE.Group(), spin = new THREE.Group(), R = KNOB.r;
  fixed.name = 'volume-knob'; fixed.position.set(KNOB.x - CENTER.x, DECK_Y + 0.03, KNOB.z - CENTER.z); fixed.add(spin);
  const black = new THREE.MeshPhysicalMaterial({ color: '#141317', metalness: 0.75, roughness: 0.34, clearcoat: 0.5, clearcoatRoughness: 0.25 });
  const polished = new THREE.MeshPhysicalMaterial({ color: '#57535a', metalness: 1, roughness: 0.17, clearcoat: 1, clearcoatRoughness: 0.08 });
  const face = new THREE.MeshPhysicalMaterial({ color: '#131217', metalness: 0.45, roughness: 0.5 });
  const add = (parent, geo, mat, name, cast = true) => { const m = new THREE.Mesh(geo, mat); m.name = name; m.castShadow = cast; m.receiveShadow = true; parent.add(m); return m; };

  add(fixed, new THREE.LatheGeometry(v2([[R - 0.02, 0], [R, 0.02], [R, 0.1], [R - 0.03, 0.125]]), 96), black, 'knob-base');
  const ringMat = patch(new THREE.MeshStandardMaterial({ color: '#3a0508', roughness: 0.25 }), 'strip');
  add(fixed, new THREE.LatheGeometry(v2([[R - 0.03, 0.12], [R - 0.005, 0.13], [R + 0.002, 0.165], [R - 0.005, 0.2], [R - 0.03, 0.21]]), 96), ringMat, 'knob-light-ring', false);
  add(spin, knurl(R, 0.215, 0.5, 48, 0.026), black, 'knob-grip');
  add(spin, new THREE.LatheGeometry(v2([[R - 0.03, 0.5], [R + 0.004, 0.51], [R + 0.012, 0.535], [R - 0.005, 0.575], [R - 0.05, 0.612], [R - 0.105, 0.62], [R - 0.13, 0.605], [R - 0.14, 0.57]]), 96), polished, 'knob-bezel');
  add(spin, new THREE.LatheGeometry(v2([[0, 0.585], [R * 0.5, 0.582], [R - 0.135, 0.575]].reverse()), 72), face, 'knob-face');
  const flower = add(spin, blossomGeometry(0.1), new THREE.MeshStandardMaterial({ color: '#e0262b', vertexColors: true, roughness: 0.36, side: THREE.DoubleSide, emissive: '#5a0306', emissiveIntensity: 0.5 }), 'knob-emblem', false);
  flower.rotation.x = -Math.PI / 2; flower.scale.set(0.33, 0.33, 0.22); flower.position.y = 0.578;
  // index mark so rotation is readable
  add(spin, mergeGeometries([new THREE.BoxGeometry(0.03, 0.012, 0.12).translate(0, 0.585, -(R - 0.215))]), new THREE.MeshStandardMaterial({ color: '#d9c4a5', roughness: 0.5 }), 'knob-index', false);
  // simple invisible cylinder makes picking cheap and forgiving
  const hit = new THREE.Mesh(new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.64, 24).translate(0, 0.32, 0), new THREE.MeshBasicMaterial({ visible: false }));
  hit.name = 'knob-hit'; hit.userData.knob = true; fixed.add(hit);
  return { group: fixed, spin, hit };
}
