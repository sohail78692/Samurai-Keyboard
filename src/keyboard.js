// Key state, travel physics, and the one place that decides what a keystroke means.
import { KEYS, KEY_BY_CODE, CODE_ALIAS, CAP_Y, TRAVEL, CENTER } from './layout.js';
import { clamp } from './geo.js';

const MIN_DOWN = 0.055; // s, so a very quick click still bottoms out
const LATCHES = { ShiftLeft: 'shift', ShiftRight: 'shift', ControlLeft: 'ctrl', ControlRight: 'ctrl', AltLeft: 'alt', AltRight: 'alt', Fn: 'fn' };

export class Keyboard {
  /** hooks: { onPress(key, ctx), onRelease(key), onCaps(on), onLatch() } */
  constructor(model, hooks) {
    this.model = model; this.hooks = hooks;
    this.state = model.caps.map(({ key }) => ({ key, pos: 0, vel: 0, down: false, at: -9, sources: new Set(), bias: 0, tilt: 0, heavy: key.w >= 1.6 ? 0.72 : key.w > 1.2 ? 0.88 : 1, active: false }));
    this.caps = false; this.physCaps = null;
    this.latched = new Map(); // modifier name → key id held down by a mouse click
    this.lift = 0; this.liftTo = 0; this.time = 0;
  }

  static resolve(code) { return KEY_BY_CODE.get(code) ?? KEY_BY_CODE.get(CODE_ALIAS[code]); }
  has(mod) { return this.latched.has(mod); }

  // ── press / release ───────────────────────────────────────────────────
  down(id, source, { bias = 0, silent = false } = {}) {
    const s = this.state[id]; if (s.sources.has(source)) return false;
    s.sources.add(source);
    if (s.down) return false; // already held by another source: no second strike
    s.down = true; s.at = this.time; s.active = true; s.bias = bias; s.releaseDue = false;
    if (!silent) this.hooks.onPress?.(s.key);
    return true;
  }
  up(id, source, { silent = false } = {}) {
    const s = this.state[id]; if (!s.sources.delete(source) || s.sources.size) return;
    s.releaseDue = true; s.silentUp = silent; s.active = true;
  }
  releaseAll(source) { for (const s of this.state) if (s.sources.has(source)) this.up(s.key.id, source); }

  latch(mod, id) {
    if (this.latched.has(mod)) return this.unlatch(mod);
    this.latched.set(mod, id); this.down(id, 'latch', { silent: true }); this.hooks.onLatch?.();
  }
  unlatch(mod) { const id = this.latched.get(mod); if (id === undefined) return; this.latched.delete(mod); this.up(id, 'latch'); this.hooks.onLatch?.(); }
  unlatchAll() { for (const m of [...this.latched.keys()]) this.unlatch(m); }

  setCaps(on) { if (on === this.caps) return; this.caps = on; this.hooks.onCaps?.(on); }

  /** Character produced by a key under the current Shift / Caps state. */
  charFor(key, shift) {
    if (key.lower === undefined) return null;
    return (key.letter ? shift !== this.caps : shift) ? key.upper : key.lower;
  }

  static latchName(code) { return LATCHES[code]; }

  // ── physics ───────────────────────────────────────────────────────────
  step(dt) {
    this.time += dt; let moved = false;
    if (this.lift !== this.liftTo) { const d = this.liftTo - this.lift, s = dt / 0.75; this.lift = Math.abs(d) <= s ? this.liftTo : this.lift + Math.sign(d) * s; moved = true; }
    const { caps } = this.model, liftMoving = moved;
    for (const s of this.state) {
      if (!s.active && !liftMoving) continue;
      if (s.active) {
        if (s.releaseDue && this.time - s.at >= MIN_DOWN) { s.releaseDue = false; s.down = false; this.hooks.onRelease?.(s.key, s.silentUp); s.silentUp = false; }
        this.integrate(s, dt); moved = true;
        this.model.setDepth(s.key.id, clamp(s.pos, 0, TRAVEL));
      }
      const c = caps[s.key.id], k = s.key;
      // caps lift in a wave from the left
      const delay = ((k.x / 15.5) * 0.45 + (k.z / 6.5) * 0.1), l = clamp((this.lift * 1.55 - delay) / 1, 0, 1), e = l * l * (3 - 2 * l);
      c.node.position.y = CAP_Y - s.pos + e * (1.25 + 0.12 * Math.sin(k.id * 2.4));
      c.node.rotation.z = s.tilt; c.node.rotation.x = e * 0.12;
    }
    return moved;
  }

  integrate(s, dt) {
    const H = 1 / 600; let left = Math.min(dt, 0.05);
    while (left > 0) {
      const h = Math.min(H, left); left -= h;
      if (s.down) {
        // finger drives the cap down against the spring until it bottoms out
        s.vel += (1150 * s.heavy - 1500 * s.pos - 9 * s.vel) * h; s.pos += s.vel * h;
        if (s.pos >= TRAVEL) { s.pos = TRAVEL; s.vel = s.vel > 1.2 ? -s.vel * 0.13 : 0; } // one small rebound off the housing
      } else {
        // spring return, lightly under-damped, stopped by the upper housing
        const w = 58 * Math.sqrt(s.heavy); s.vel += (-w * w * s.pos - 2 * 0.72 * w * s.vel) * h; s.pos += s.vel * h;
        if (s.pos < -0.006) { s.pos = -0.006; s.vel *= -0.2; }
      }
    }
    // wide caps rock a touch when struck off-centre
    s.tilt = -s.bias * 0.016 * (s.pos / TRAVEL) * (s.key.w > 1.4 ? 1 : 0.6);
    if (!s.down && Math.abs(s.pos) < 0.0004 && Math.abs(s.vel) < 0.02) { s.pos = s.vel = s.tilt = 0; s.active = false; }
    if (s.down && s.pos === TRAVEL && s.vel === 0 && !s.releaseDue) s.active = false;
  }

  static pan(key) { return clamp((key.x - CENTER.x) / 8, -1, 1); }
}

export { KEYS };
