// What the keys mean: who is holding them, latched modifiers, Caps Lock. Movement lives in motion.js.
import { KEYS, KEY_BY_CODE, CODE_ALIAS, CENTER } from './layout.js';
import { clamp } from './options.js';

const MIN_DOWN = 55; // ms, so a very quick click still bottoms out
const LATCHES = { ShiftLeft: 'shift', ShiftRight: 'shift', ControlLeft: 'ctrl', ControlRight: 'ctrl', AltLeft: 'alt', AltRight: 'alt', Fn: 'fn' };

export class Keyboard {
  /** hooks: onPress(key, bias, silent), onRelease(key, silent), onCaps(on) */
  constructor(hooks) {
    this.hooks = hooks;
    this.state = KEYS.map((key) => ({ key, down: false, at: 0, sources: new Set(), timer: 0, silentUp: false }));
    this.caps = false; this.physCaps = null; this.lifted = false;
    this.latched = new Map(); // modifier name → key id held down by a mouse click
  }

  static resolve(code) { return KEY_BY_CODE.get(code) ?? KEY_BY_CODE.get(CODE_ALIAS[code]); }
  static latchName(code) { return LATCHES[code]; }
  static pan(key) { return clamp((key.x - CENTER.x) / 8, -1, 1); }
  has(mod) { return this.latched.has(mod); }

  down(id, source, { bias = 0, silent = false } = {}) {
    const s = this.state[id]; if (s.sources.has(source)) return false;
    if (s.timer) this.release(s); // struck again before the last release finished
    s.sources.add(source);
    if (s.down) return false; // already held by another source: no second strike
    s.down = true; s.at = performance.now();
    this.hooks.onPress?.(s.key, bias, silent);
    return true;
  }
  up(id, source, { silent = false } = {}) {
    const s = this.state[id]; if (!s.sources.delete(source) || s.sources.size) return;
    s.silentUp = silent; const wait = MIN_DOWN - (performance.now() - s.at);
    if (wait > 0) s.timer = setTimeout(() => this.release(s), wait); else this.release(s);
  }
  release(s) { clearTimeout(s.timer); s.timer = 0; s.down = false; this.hooks.onRelease?.(s.key, s.silentUp); s.silentUp = false; }

  latch(mod, id) {
    if (this.latched.has(mod)) return this.unlatch(mod);
    this.latched.set(mod, id); this.down(id, 'latch', { silent: true });
  }
  unlatch(mod) { const id = this.latched.get(mod); if (id === undefined) return; this.latched.delete(mod); this.up(id, 'latch'); }
  unlatchAll() { for (const m of [...this.latched.keys()]) this.unlatch(m); }

  setCaps(on) { if (on === this.caps) return; this.caps = on; this.hooks.onCaps?.(on); }

  /** Character produced by a key under the current Shift / Caps state. */
  charFor(key, shift) {
    if (key.lower === undefined) return null;
    return (key.letter ? shift !== this.caps : shift) ? key.upper : key.lower;
  }
}
