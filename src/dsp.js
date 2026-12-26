// Pure DSP: synthesises mechanical key sounds sample by sample. No Web Audio here, so it can be unit-tested in Node.
// A keystroke is modelled as its real sequence of contacts:
//   press:   [tactile leaf or click jacket] → slider bottoms out on the housing → plate, case and cap ring
//   release: spring return → slider tops out against the upper housing
// Each contact is a short noise burst exciting a bank of damped, inharmonic modes.

export const SWITCHES = {
  linear: { name: 'Linear', force: 0.82, pitch: 0.9, bright: 0.5, body: 1.1, scrape: 0.035 },
  tactile: { name: 'Tactile', force: 0.95, pitch: 1.04, bright: 0.85, body: 1.0, scrape: 0.05, bump: 0.42 },
  clicky: { name: 'Clicky', force: 1.0, pitch: 1.12, bright: 1.15, body: 0.8, scrape: 0.05, click: 0.9 },
};

export const PROFILES = {
  thock: { name: 'Thock', note: 'Foam-filled aluminium', pitch: 0.8, body: 1.45, plate: 0.55, cap: 0.4, decay: 0.95, lp: 3600 },
  clack: { name: 'Clack', note: 'Rigid polycarbonate', pitch: 1.12, body: 0.75, plate: 1.15, cap: 1.1, decay: 0.85, lp: 9500 },
  creamy: { name: 'Creamy', note: 'Lubed, soft mount', pitch: 0.95, body: 1.1, plate: 0.6, cap: 0.32, decay: 0.7, lp: 2700 },
  hollow: { name: 'Hollow', note: 'Bare case, no foam', pitch: 0.92, body: 1.1, plate: 1.05, cap: 0.85, decay: 1.9, lp: 7200 },
};

// size: heavier parts ring lower and longer. rattle: stabiliser wire and inserts.
export const CLASSES = {
  normal: { size: 1, gain: 1, rattle: 0 },
  wide: { size: 0.9, gain: 1.05, rattle: 0 },
  backspace: { size: 0.85, gain: 1.12, rattle: 0.3 },
  stab: { size: 0.8, gain: 1.12, rattle: 0.36 },
  enter: { size: 0.76, gain: 1.22, rattle: 0.33 },
  space: { size: 0.62, gain: 1.28, rattle: 0.42 },
};

function rand(seed) { let a = seed >>> 0; return () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 2147483648 - 1; }; }

/** Damped mode: frequency (Hz), amplitude, decay time constant (s). */
function ringMode(out, sr, at, f, amp, tau, phase = 0) {
  const s0 = Math.floor(at * sr), n = Math.min(out.length - s0, Math.floor(tau * 7 * sr)), w = (2 * Math.PI * f) / sr, k = Math.exp(-1 / (tau * sr)), rise = Math.max(2, 0.00025 * sr);
  let e = amp;
  for (let i = 0; i < n; i++) { out[s0 + i] += Math.sin(w * i + phase) * e * (i < rise ? i / rise : 1); e *= k; }
}

/** Band-limited noise burst: one-pole high-pass into two one-pole low-passes. */
function burst(out, sr, at, amp, tau, lo, hi, r, attack = 0.0004) {
  const s0 = Math.floor(at * sr), n = Math.min(out.length - s0, Math.floor(tau * 7 * sr));
  const a = 1 - Math.exp((-2 * Math.PI * Math.min(hi, sr * 0.45)) / sr), b = 1 - Math.exp((-2 * Math.PI * lo) / sr), k = Math.exp(-1 / (tau * sr)), att = Math.max(1, attack * sr);
  let y1 = 0, y2 = 0, h = 0, e = amp;
  for (let i = 0; i < n; i++) { y1 += a * (r() - y1); y2 += a * (y1 - y2); h += b * (y2 - h); out[s0 + i] += (y2 - h) * e * (i < att ? i / att : 1); e *= k; }
}

/** Render one press or release. Returns mono samples peaking near the class gain. */
export function renderStroke({ sw = 'linear', profile = 'thock', cls = 'normal', up = false, take = 0, sr = 48000 }) {
  const S = SWITCHES[sw], P = PROFILES[profile], C = CLASSES[cls];
  const seed = 7919 * (take + 1) + sw.length * 131 + profile.charCodeAt(0) * 977 + cls.charCodeAt(1) * 53 + (up ? 4001 : 0), r = rand(seed);
  for (let i = 0; i < 8; i++) r();
  const j = (k) => 1 + r() * k; // take-to-take variation
  const out = new Float32Array(Math.floor(sr * (0.2 + 0.12 * P.decay)));
  const f = S.pitch * P.pitch * C.size ** 0.8 * (up ? 1.3 : 1), D = P.decay * (up ? 0.65 : 1) * C.size ** -0.45, lp = P.lp * (0.7 + 0.5 * S.bright) * (up ? 1.1 : 1);
  let hit = up ? 0.002 : 0.009 * j(0.12);

  if (!up) {
    burst(out, sr, 0, S.scrape * 1.6, 0.006, 900, 4200, r, 0.002); // slider rub on the rails
    if (S.bump) { // tactile leaf snapping over the stem leg
      burst(out, sr, 0.001, S.bump * 1.5, 0.0016, 700, 5200, r);
      ringMode(out, sr, 0.001, 1480 * j(0.04), S.bump * 0.2, 0.0045); ringMode(out, sr, 0.001, 2650 * j(0.04), S.bump * 0.13, 0.003);
    }
    if (S.click) { // click jacket: two sharp snaps, bright metal
      for (const [t, g] of [[0.0008, 1], [0.0034, 0.55]]) {
        burst(out, sr, t, S.click * 1.9 * g, 0.0011, 2600, 15000, r, 0.0001);
        ringMode(out, sr, t, 3900 * j(0.03), S.click * 0.3 * g, 0.0042); ringMode(out, sr, t, 6150 * j(0.03), S.click * 0.24 * g, 0.0028); ringMode(out, sr, t, 8800 * j(0.03), S.click * 0.12 * g, 0.0017);
      }
      hit += 0.003;
    }
  } else if (S.click) { burst(out, sr, 0.0005, S.click * 0.8, 0.001, 2600, 14000, r, 0.0001); ringMode(out, sr, 0.0005, 4600 * j(0.03), S.click * 0.16, 0.003); }

  const F = S.force * j(0.07) * (up ? 0.5 : 1);
  burst(out, sr, hit, F * 1.5, 0.0032 * D, 160, lp, r); // plastic-on-plastic impact
  burst(out, sr, hit, F * 1.5 * P.body, 0.0085 * D, 60, 620 * f, r, 0.0008); // air and case thud
  const mode = (hz, a, tau) => ringMode(out, sr, hit, hz * f * j(0.03), a * F, tau * D * j(0.1), r() * 0.6);
  const B = P.body * S.body * (up ? 0.4 : 1);
  mode(128, 0.4 * B * (cls === 'space' ? 1.35 : 1), 0.024); mode(212, 0.42 * B, 0.019); mode(342, 0.27 * B, 0.014);
  const L = P.plate * (0.6 + 0.5 * S.bright);
  mode(585, 0.2 * L, 0.0115); mode(910, 0.15 * L, 0.0085); mode(1390, 0.1 * L, 0.0066); mode(2080, 0.07 * L, 0.005);
  const K = P.cap * S.bright;
  mode(2950, 0.075 * K, 0.0036); mode(4120, 0.05 * K, 0.0027); mode(5700, 0.03 * K, 0.002);

  if (C.rattle) { // stabiliser: inserts land a moment apart, then the wire ticks
    const q = C.rattle * (up ? 0.65 : 1) * (profile === 'creamy' || profile === 'thock' ? 0.55 : 1);
    for (const [t, g] of [[0.0042, 1], [0.0095, 0.6]]) {
      const at = hit + t * j(0.25);
      burst(out, sr, at, q * g * 0.9, 0.0024, 320, lp * 0.9, r);
      ringMode(out, sr, at, 420 * f * j(0.05), q * g * 0.22, 0.012 * D); ringMode(out, sr, at, 1720 * j(0.06), q * g * 0.1, 0.006); ringMode(out, sr, at, 3300 * j(0.06), q * g * 0.05, 0.004);
    }
  }
  if (cls === 'enter' && !up) { burst(out, sr, hit + 0.014, F * 0.4, 0.004, 200, 1800, r); mode(96, 0.3 * B, 0.03); }

  // gentle saturation, level, tail fade
  let peak = 1e-6;
  for (let i = 0; i < out.length; i++) { out[i] = Math.tanh(out[i] * 1.15); peak = Math.max(peak, Math.abs(out[i])); }
  const g = ((up ? 0.3 : 0.62) * C.gain * (0.85 + 0.15 * S.force) * j(0.05)) / peak, tail = Math.floor(sr * 0.03);
  for (let i = 0; i < out.length; i++) out[i] *= g * Math.min(1, (out.length - i) / tail);
  return out;
}

/** Knob detent. */
export function renderDetent(sr = 48000, take = 0) {
  const o = new Float32Array(Math.floor(sr * 0.05)), r = rand(99 + take * 7);
  burst(o, sr, 0, 0.5, 0.0012, 1200, 7000, r, 0.0001); ringMode(o, sr, 0, 1900 * (1 + r() * 0.03), 0.1, 0.004); ringMode(o, sr, 0, 520, 0.12, 0.006);
  return o;
}
