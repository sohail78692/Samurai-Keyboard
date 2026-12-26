// How the keys move: spring physics for every cap, and the wave that lifts them off the switches.
import { CAP_Y, TRAVEL } from './layout.js';
import { clamp } from './options.js';

const MIN_DOWN = 0.055; // s; also covers a press and release that arrive inside one slow frame

export class KeyMotion {
  constructor(model) {
    this.model = model;
    this.state = model.caps.map(({ key }) => ({ key, pos: 0, vel: 0, down: false, releaseDue: false, at: -9, bias: 0, tilt: 0, heavy: key.w >= 1.6 ? 0.72 : key.w > 1.2 ? 0.88 : 1, active: false }));
    this.lift = 0; this.liftTo = 0; this.time = 0;
  }

  press(id, bias) { const s = this.state[id]; s.down = true; s.at = this.time; s.active = true; s.bias = bias; s.releaseDue = false; }
  release(id) { const s = this.state[id]; s.releaseDue = true; s.active = true; }

  step(dt) {
    this.time += dt; let moved = false;
    if (this.lift !== this.liftTo) { const d = this.liftTo - this.lift, s = dt / 0.75; this.lift = Math.abs(d) <= s ? this.liftTo : this.lift + Math.sign(d) * s; moved = true; }
    const { caps } = this.model, liftMoving = moved;
    for (const s of this.state) {
      if (!s.active && !liftMoving) continue;
      if (s.active) {
        if (s.releaseDue && this.time - s.at >= MIN_DOWN) { s.releaseDue = false; s.down = false; }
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
}
