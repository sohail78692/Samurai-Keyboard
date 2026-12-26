import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderStroke, SWITCHES, PROFILES, CLASSES } from '../src/dsp.js';

const sr = 48000;
// energy-weighted mean frequency from a plain DFT over log-spaced bins
function centroid(d) {
  let num = 0, den = 0;
  for (let f = 60; f < 16000; f *= 1.06) {
    const w = (2 * Math.PI * f) / sr, c = 2 * Math.cos(w); let a = 0, b = 0;
    for (let i = 0; i < 6000; i++) { const s = d[i] + c * a - b; b = a; a = s; }
    const p = (a * a + b * b - c * a * b) * f; num += p * f; den += p;
  }
  return num / den;
}
const mean = (o) => [0, 1, 2, 3].reduce((s, take) => s + centroid(renderStroke({ sr, take, ...o })), 0) / 4;
const peak = (d) => d.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const rms = (d, a, b) => Math.sqrt(d.slice(a * sr, b * sr).reduce((s, v) => s + v * v, 0) / ((b - a) * sr));

test('every combination is finite, bounded and ends in silence', () => {
  for (const sw in SWITCHES) for (const profile in PROFILES) for (const cls in CLASSES) for (const up of [false, true]) {
    const d = renderStroke({ sw, profile, cls, up, sr }), p = peak(d);
    assert.ok(Number.isFinite(p) && p > 0.1 && p < 1, `${sw}/${profile}/${cls} peak ${p}`); assert.ok(Math.abs(d.at(-1)) < 1e-3);
  }
});
test('switch types are ordered by brightness: linear < tactile < clicky', () => {
  for (const profile in PROFILES) { const [l, t, c] = ['linear', 'tactile', 'clicky'].map((sw) => mean({ sw, profile })); assert.ok(l < t && t < c, `${profile}: ${l | 0} ${t | 0} ${c | 0}`); }
});
test('sounds are percussive, not tonal beeps', () => {
  for (const sw in SWITCHES) { const d = renderStroke({ sw, sr }); assert.ok(rms(d, 0.1, 0.14) < 0.08 * rms(d, 0, 0.04), sw); }
});
test('profiles, large keys and releases are audibly different', () => {
  assert.ok(mean({ profile: 'thock' }) < mean({ profile: 'clack' })); assert.ok(mean({ profile: 'creamy' }) < mean({ profile: 'hollow' }));
  assert.ok(mean({ cls: 'space' }) < mean({ cls: 'normal' })); assert.ok(peak(renderStroke({ up: true, sr })) < 0.7 * peak(renderStroke({ sr })));
  const a = renderStroke({ take: 0, sr }), b = renderStroke({ take: 1, sr }); assert.notDeepEqual(a, b);
});
