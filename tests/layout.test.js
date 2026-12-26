import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEYS, KEY_BY_CODE, WELLS } from '../src/layout.js';

const row = (r) => KEYS.filter((k) => k.row === r).sort((a, b) => a.x - b.x).map((k) => k.name).join(' ');
// footprint as rectangles, honouring the two notched caps
const rects = (k) => {
  const x0 = k.x - k.w / 2, x1 = k.x + k.w / 2, z0 = k.z - k.d / 2, z1 = k.z + k.d / 2;
  return k.notch ? [[x0, z0, x1, k.notch.z], [x0, k.notch.z, k.notch.x, z1]] : [[x0, z0, x1, z1]];
};
const inPoly = (x, z, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };

test('standard QWERTY order, nothing missing or repeated', () => {
  assert.equal(row('f'), 'Esc F1 F2 F3 F4 F5 F6 F7 F8 F9 F10 F11 F12');
  assert.equal(row('num'), '` 1 2 3 4 5 6 7 8 9 0 - = Backspace');
  assert.equal(row('q'), 'Tab Q W E R T Y U I O P [ ] \\');
  assert.equal(row('a'), "Caps Lock A S D F G H J K L ; ' Enter");
  assert.equal(row('z'), 'Shift Z X C V B N M , . / Shift');
  assert.equal(row('sp'), 'Ctrl Win Alt Space Alt Fn Menu Ctrl');
  assert.equal(KEY_BY_CODE.size, KEYS.length);
});
test('only S, P and Space carry artwork; E is a plain cream key', () => {
  assert.deepEqual(KEYS.filter((k) => k.tone.startsWith('art')).map((k) => k.name), ['P', 'S', 'Space']);
  const { tone, legend } = KEY_BY_CODE.get('KeyE'); assert.equal(tone, 'cream'); assert.deepEqual(legend, { t: 'big', s: 'E' });
  for (const c of ['KeyS', 'KeyP']) assert.equal(KEY_BY_CODE.get(c).legend.s, c.at(-1));
});
test('no two caps overlap', () => {
  for (const a of KEYS) for (const b of KEYS) if (a.id < b.id) for (const p of rects(a)) for (const q of rects(b)) {
    const w = Math.min(p[2], q[2]) - Math.max(p[0], q[0]), h = Math.min(p[3], q[3]) - Math.max(p[1], q[1]);
    assert.ok(w <= 1e-6 || h <= 1e-6, `${a.code} overlaps ${b.code} by ${w.toFixed(3)} x ${h.toFixed(3)}`);
  }
});
test('every cap corner clears the case opening it sits in', () => {
  for (const k of KEYS) for (const [x0, z0, x1, z1] of rects(k)) { const g = 0.024; for (const [x, z] of [[x0 + g, z0 + g], [x1 - g, z0 + g], [x1 - g, z1 - g], [x0 + g, z1 - g]]) assert.ok(WELLS.some((w) => inPoly(x, z, w)), `${k.code} hits the case at ${x.toFixed(2)}, ${z.toFixed(2)}`); }
});
