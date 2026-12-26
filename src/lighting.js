// RGB engine. The whole board is lit from one small texture (the "field"): each texel is the
// LED colour at that spot, alpha marks keys that are lit by a press. Caps, plate, case walls,
// accent strips and the desk all sample it, so per-key lighting costs one texture upload.
import * as THREE from 'three';
import { FIELD, KEYS, PLATE_Y, DECK_Y, CENTER } from './layout.js';
import { clamp } from './geo.js';

const W = 101, H = 51;

export const MODES = [
  { id: 'samurai', name: 'Samurai red', color: false },
  { id: 'static', name: 'Static color', color: true },
  { id: 'wave', name: 'Rainbow wave', color: false },
  { id: 'reactive', name: 'Reactive typing', color: true },
  { id: 'breathing', name: 'Breathing', color: true },
  { id: 'cycle', name: 'Color cycle', color: false },
  { id: 'ripple', name: 'Ripple', color: true },
  { id: 'blossom', name: 'Cherry blossom', color: false },
];

export const glowUniforms = {
  uGlow: { value: null },
  uKbInv: { value: new THREE.Matrix4() },
  uG: { value: new THREE.Vector4(FIELD.x0 - CENTER.x, FIELD.z0 - CENTER.z, FIELD.w, FIELD.h) },
};

const KIND = {
  // light spilling up the skirt of each cap, ambient occlusion between caps, and a lit-key glow
  cap: `
    diffuseColor.rgb *= mix(0.34, 1.0, smoothstep(-0.02, 0.33, vLy));`,
  capE: `
    float side = pow(1.0 - clamp(vLy / 0.46, 0.0, 1.0), 2.4);
    vec4 here = texture2D(uGlow, guv(vKb.xz));
    vec4 key = texture2D(uGlow, guv(vKbC.xz));
    totalEmissiveRadiance += here.rgb * side * 0.4 * mix(vec3(1.0), diffuseColor.rgb, 0.5);
    totalEmissiveRadiance += key.rgb * key.a * (0.05 + 0.30 * diffuseColor.rgb) * (0.45 + 0.9 * side);`,
  legendE: `
    vec4 key = texture2D(uGlow, guv(vKbC.xz));
    totalEmissiveRadiance += key.rgb * key.a * 1.1;`,
  plateE: `
    totalEmissiveRadiance += texture2D(uGlow, guv(vKb.xz)).rgb * 0.42;`,
  wellE: `
    float up = clamp((vKb.y - ${PLATE_Y.toFixed(2)}) / ${(DECK_Y - PLATE_Y).toFixed(2)}, 0.0, 1.0);
    totalEmissiveRadiance += texture2D(uGlow, guv(vKb.xz)).rgb * pow(1.0 - up, 1.6) * 0.75;`,
  stripE: `
    totalEmissiveRadiance += texture2D(uGlow, guv(vKb.xz)).rgb * 3.6;`,
  ledE: `
    totalEmissiveRadiance += texture2D(uGlow, guv(vKb.xz)).rgb * 5.0;`,
};

export function patch(mat, kind) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, glowUniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        uniform mat4 uKbInv; varying vec3 vKb; varying vec3 vKbC; varying float vLy;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 gw = vec4(transformed, 1.0); vec4 gc = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          gw = instanceMatrix * gw; gc = instanceMatrix * gc;
        #endif
        vKb = (uKbInv * modelMatrix * gw).xyz; vKbC = (uKbInv * modelMatrix * gc).xyz; vLy = position.y;`);
    let f = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform sampler2D uGlow; uniform vec4 uG; varying vec3 vKb; varying vec3 vKbC; varying float vLy;
        vec2 guv(vec2 p) { return (p - uG.xy) / uG.zw; }`);
    if (KIND[kind]) f = f.replace('#include <color_fragment>', `#include <color_fragment>\n${KIND[kind]}`);
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${KIND[`${kind}E`]}`);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => `samurai-${kind}`;
  return mat;
}

// linear 0..1 → 8-bit sRGB
const LUT = new Uint8Array(1025);
for (let i = 0; i <= 1024; i++) { const v = i / 1024; LUT[i] = Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); }
const enc = (v) => LUT[v >= 1 ? 1024 : v <= 0 ? 0 : (v * 1024) | 0];

const out = [0, 0, 0];
function hue(h, s = 1, k = 1) { // smooth, evenly bright hue wheel (linear RGB)
  h = (h % 1 + 1) % 1;
  const a = 2 * Math.PI;
  out[0] = k * (1 - s + s * clamp(0.5 + 0.62 * Math.cos(a * h), 0, 1));
  out[1] = k * (1 - s + s * clamp(0.5 + 0.62 * Math.cos(a * (h - 0.333)), 0, 1)) * 0.8;
  out[2] = k * (1 - s + s * clamp(0.5 + 0.62 * Math.cos(a * (h - 0.667)), 0, 1));
  return out;
}

export class RGBField {
  constructor() {
    this.data = new Uint8Array(W * H * 4);
    this.tex = new THREE.DataTexture(this.data, W, H, THREE.RGBAFormat);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.magFilter = this.tex.minFilter = THREE.LinearFilter;
    this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    glowUniforms.uGlow.value = this.tex;
    this.mode = 'samurai';
    this.brightness = 0.75;
    this.color = new THREE.Color('#e0161d');
    this.lit = new Float32Array(KEYS.length); // press glow per key
    this.held = new Uint8Array(KEYS.length);
    this.rings = [];
    this.dirty = true;
    this.sample = new THREE.Color(); // average colour, used to tint the desk light
    // texel footprint of each key
    this.boxes = KEYS.map((k) => ({
      x0: Math.floor(((k.x - k.w / 2 - FIELD.x0) / FIELD.w) * W), x1: Math.ceil(((k.x + k.w / 2 - FIELD.x0) / FIELD.w) * W),
      y0: Math.floor(((k.z - k.d / 2 - FIELD.z0) / FIELD.h) * H), y1: Math.ceil(((k.z + k.d / 2 - FIELD.z0) / FIELD.h) * H),
    }));
  }

  set(props) { Object.assign(this, props); this.dirty = true; }

  press(id, t) {
    this.held[id] = 1; this.lit[id] = 1;
    const k = KEYS[id];
    if (this.rings.length > 14) this.rings.shift();
    this.rings.push({ x: k.x, z: k.z, t });
    this.dirty = true;
  }
  release(id) { this.held[id] = 0; }

  /** Colour of the light at (x, z), linear RGB written to `out`. */
  base(x, z, t) {
    const c = this.color;
    switch (this.mode) {
      case 'static': out[0] = c.r; out[1] = c.g; out[2] = c.b; break;
      case 'wave': hue(x * 0.048 + z * 0.012 - t * 0.12); break;
      case 'reactive': out[0] = c.r * 0.07; out[1] = c.g * 0.07; out[2] = c.b * 0.07; break;
      case 'ripple': out[0] = c.r * 0.1; out[1] = c.g * 0.1; out[2] = c.b * 0.1; break;
      case 'breathing': { const s = 0.5 - 0.5 * Math.cos(t * 1.25), k = 0.05 + 0.95 * s * s; out[0] = c.r * k; out[1] = c.g * k; out[2] = c.b * k; break; }
      case 'cycle': hue(t * 0.045); break;
      case 'blossom': {
        const n = Math.sin(x * 1.1 + t * 0.7) * Math.sin(z * 1.4 - t * 0.5 + x * 0.35), m = Math.max(0, n) ** 2;
        out[0] = 0.9 * (0.55 + 0.45 * m); out[1] = 0.16 + 0.5 * m; out[2] = 0.27 + 0.45 * m; break;
      }
      default: { // samurai: embers moving under lacquer
        const n = 0.5 + 0.5 * Math.sin(x * 0.55 + t * 0.55 + Math.sin(z * 0.9 - t * 0.35) * 1.3);
        const k = 0.62 + 0.38 * n;
        out[0] = 0.86 * k; out[1] = 0.012 + 0.03 * n * n; out[2] = 0.014;
      }
    }
    return out;
  }

  /** Press colour: the picker colour, or whatever suits the scheme. */
  accent(x, z, t) {
    if (this.mode === 'samurai') { out[0] = 1; out[1] = 0.1; out[2] = 0.035; return out; }
    if (this.mode === 'blossom') { out[0] = 1; out[1] = 0.5; out[2] = 0.6; return out; }
    if (this.mode === 'wave' || this.mode === 'cycle') return this.base(x, z, t);
    out[0] = this.color.r; out[1] = this.color.g; out[2] = this.color.b; return out;
  }

  get animated() { return !['static', 'reactive', 'ripple'].includes(this.mode); }

  /** Returns true when the texture changed. */
  update(t, dt) {
    const ringLife = this.mode === 'ripple' ? 2.2 : 0.95;
    this.rings = this.rings.filter((r) => t - r.t < ringLife);
    let active = this.rings.length > 0;
    for (let i = 0; i < this.lit.length; i++) {
      if (!this.held[i] && this.lit[i] > 0) { this.lit[i] *= Math.exp(-dt / 0.24); if (this.lit[i] < 0.004) this.lit[i] = 0; active = true; }
    }
    if (!this.dirty && !this.animated && !active) return false;
    this.dirty = false;

    const { data } = this, b = this.brightness, ripple = this.mode === 'ripple';
    const speed = ripple ? 6.5 : 4.2, gain = ripple ? 1.15 : this.mode === 'reactive' ? 0.6 : 0.3, wid = ripple ? 0.55 : 0.42;
    let sr = 0, sg = 0, sb = 0;
    for (let j = 0, p = 0; j < H; j++) {
      const z = FIELD.z0 + ((j + 0.5) / H) * FIELD.h;
      for (let i = 0; i < W; i++, p += 4) {
        const x = FIELD.x0 + ((i + 0.5) / W) * FIELD.w;
        this.base(x, z, t);
        let r = out[0], g = out[1], bl = out[2], add = 0;
        for (const q of this.rings) {
          const age = t - q.t, d = Math.hypot(x - q.x, z - q.z) - age * speed;
          if (d < -1.6 || d > 1.6) continue;
          add += Math.exp(-(d * d) / (wid * wid)) * gain * (1 - age / ringLife) ** 1.6;
        }
        if (add > 0.002) { this.accent(x, z, t); r += out[0] * add; g += out[1] * add; bl += out[2] * add; }
        data[p] = enc(r * b); data[p + 1] = enc(g * b); data[p + 2] = enc(bl * b); data[p + 3] = 0;
        sr += r; sg += g; sb += bl;
      }
    }
    for (let id = 0; id < this.lit.length; id++) {
      const l = this.lit[id];
      if (!l) continue;
      const k = KEYS[id], q = this.boxes[id];
      this.accent(k.x, k.z, t);
      const r = out[0], g = out[1], bl = out[2], amt = l * (0.35 + 0.65 * b) * (b > 0 ? 1 : 0);
      for (let y = q.y0; y < q.y1; y++) for (let x = q.x0; x < q.x1; x++) {
        const p = (y * W + x) * 4;
        data[p] = Math.max(data[p], enc(r * amt)); data[p + 1] = Math.max(data[p + 1], enc(g * amt)); data[p + 2] = Math.max(data[p + 2], enc(bl * amt));
        data[p + 3] = Math.max(data[p + 3], (l * 255) | 0);
      }
    }
    const n = (W * H) / b;
    this.sample.setRGB(sr / n, sg / n, sb / n, THREE.LinearSRGBColorSpace);
    this.tex.needsUpdate = true;
    return true;
  }
}
