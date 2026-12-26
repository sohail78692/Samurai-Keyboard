// Web Audio playback. One AudioContext, created on the first user gesture; strokes are cached buffers.
import { renderStroke, renderDetent, CLASSES } from './dsp.js';

const TAKES = 4;

export class KeySound {
  constructor() { this.ctx = null; this.on = true; this.volume = 0.7; this.sw = 'linear'; this.profile = 'thock'; this.cache = new Map(); this.last = new Map(); this.played = 0; }

  /** Must be called from a user gesture. Safe to call repeatedly. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext ?? window.webkitAudioContext;
      if (!AC) return;
      const c = (this.ctx = new AC({ latencyHint: 'interactive' }));
      this.master = c.createGain(); this.master.gain.value = this.level();
      const limit = c.createDynamicsCompressor();
      Object.assign(limit.threshold, { value: -9 }); limit.knee.value = 6; limit.ratio.value = 8; limit.attack.value = 0.002; limit.release.value = 0.09;
      this.meter = c.createAnalyser(); this.meter.fftSize = 2048;
      // a small, dead room so the strokes sit on a desk rather than inside the listener's head
      const room = c.createConvolver(), n = Math.floor(c.sampleRate * 0.16), ir = c.createBuffer(2, n, c.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let y = 0; for (let i = 0; i < n; i++) { y += 0.35 * ((Math.random() * 2 - 1) - y); d[i] = i < c.sampleRate * 0.004 ? 0 : y * Math.exp(-i / (c.sampleRate * 0.026)); } }
      room.buffer = ir; const wet = c.createGain(); wet.gain.value = 0.16;
      this.bus = c.createGain(); this.bus.connect(this.master); this.bus.connect(room); room.connect(wet); wet.connect(this.master);
      this.master.connect(limit); limit.connect(this.meter); this.meter.connect(c.destination);
      this.warm();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  }

  level() { return this.on ? this.volume ** 1.6 * 1.15 : 0; }
  set(props) {
    Object.assign(this, props);
    if (this.master) this.master.gain.setTargetAtTime(this.level(), this.ctx.currentTime, 0.012);
    if ('sw' in props || 'profile' in props) this.warm();
  }

  buffer(cls, up, take) {
    const id = `${this.sw}|${this.profile}|${cls}|${up}|${take}`;
    let b = this.cache.get(id);
    if (!b) {
      const d = renderStroke({ sw: this.sw, profile: this.profile, cls, up, take, sr: this.ctx.sampleRate });
      b = this.ctx.createBuffer(1, d.length, this.ctx.sampleRate); b.copyToChannel(d, 0); this.cache.set(id, b);
    }
    return b;
  }
  /** Pre-render the current set in small slices so the first strokes never hitch. */
  warm() {
    if (!this.ctx) return;
    const jobs = []; for (const c of Object.keys(CLASSES)) for (const up of [false, true]) for (let t = 0; t < TAKES; t++) jobs.push([c, up, t]);
    const token = (this.token = {});
    const step = () => { if (this.token !== token) return; const t0 = performance.now(); while (jobs.length && performance.now() - t0 < 5) this.buffer(...jobs.shift()); if (jobs.length) setTimeout(step, 0); };
    step();
  }

  fire(buf, pan, gain, rate) {
    const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = buf; s.playbackRate.value = rate; g.gain.value = gain; p.pan.value = pan;
    s.connect(g); g.connect(p); p.connect(this.bus); s.onended = () => { s.disconnect(); g.disconnect(); p.disconnect(); }; s.start();
    this.played++;
  }
  stroke(cls, up, pan = 0, gain = 1) {
    if (!this.ctx || !this.on || this.volume <= 0) return;
    let t = Math.floor(Math.random() * TAKES); if (t === this.last.get(cls + up)) t = (t + 1) % TAKES; this.last.set(cls + up, t);
    this.fire(this.buffer(cls, up, t), pan * 0.45, gain * (0.92 + Math.random() * 0.16), 0.985 + Math.random() * 0.03);
  }
  detent() {
    if (!this.ctx || !this.on) return;
    const id = `detent|${(this.played % 3)}`; let b = this.cache.get(id);
    if (!b) { const d = renderDetent(this.ctx.sampleRate, this.played % 3); b = this.ctx.createBuffer(1, d.length, this.ctx.sampleRate); b.copyToChannel(d, 0); this.cache.set(id, b); }
    this.fire(b, 0.42, 0.5, 1);
  }
  dispose() { this.ctx?.close(); this.ctx = null; }
}
