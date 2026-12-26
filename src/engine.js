// The whole 3D side: builds the model, moves it, draws it, and works out what the pointer is touching.
// It normally runs in a worker so building and compiling never freeze the page; browsers without
// worker WebGL run this same file on the main thread. It talks to the page only through messages.
import * as THREE from 'three';
import figtree from '@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2?url';
import zenAntique from '@fontsource/zen-antique/files/zen-antique-latin-400-normal.woff2?url';
import yujiBoku from './assets/yuji-boku-samurai.woff2?url';
import { KEYS, KEY_BY_CODE } from './layout.js';
import { createStage } from './stage.js';
import { RGBField } from './lighting.js';
import { buildKeys } from './keycaps.js';
import { buildChassis } from './chassis.js';
import { buildKnob } from './knob.js';
import { buildOrnament } from './ornament.js';
import { KeyMotion } from './motion.js';
import { Keyboard } from './keyboard.js';
import { clamp } from './options.js';

/** Just enough of an element for OrbitControls: it receives the page's pointer events as plain objects. */
class Surface {
  constructor() { this.on = new Map(); this.style = {}; this.clientWidth = this.clientHeight = 1; this.ownerDocument = this; }
  getRootNode() { return this; }
  getBoundingClientRect() { return { left: 0, top: 0, x: 0, y: 0, width: this.clientWidth, height: this.clientHeight }; }
  setPointerCapture() {} releasePointerCapture() {} // the page holds the real capture
  addEventListener(type, fn) { if (!this.on.has(type)) this.on.set(type, new Set()); this.on.get(type).add(fn); }
  removeEventListener(type, fn) { this.on.get(type)?.delete(fn); }
  dispatch(e) { for (const fn of [...(this.on.get(e.type) ?? [])]) fn(e); }
}

async function loadFonts() {
  const faces = [['Figtree Variable', figtree, { weight: '300 900' }], ['Zen Antique', zenAntique], ['Yuji Boku', yujiBoku]].map(([n, u, d]) => new FontFace(n, `url(${u})`, d));
  await Promise.all(faces.map(async (f) => { await f.load(); (self.fonts ?? document.fonts).add(f); }));
}

export async function createEngine(canvas, screen, emit) {
  const fonts = loadFonts(), surface = new Surface();
  const stage = createStage(canvas, surface, screen), aniso = stage.renderer.capabilities.getMaxAnisotropy();
  await fonts;
  const field = new RGBField(), keysModel = buildKeys(aniso), chassis = buildChassis(aniso), knob = buildKnob(), ornament = buildOrnament();
  stage.board.add(chassis.group, keysModel.group, knob.group, ornament.group);
  const motion = new KeyMotion(keysModel), capsId = KEY_BY_CODE.get('CapsLock').id;
  let dirty = true, shadows = true, clock = 0, capsOn = false, knobAngle = null, knobTo = 0;
  const touch = () => { dirty = true; };

  // ── Pointer ─────────────────────────────────────────────────────────────
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  const blockers = ['case', 'top-frame', 'bottom-chassis'].map((n) => chassis.group.getObjectByName(n)), targets = [...keysModel.caps.map((c) => c.mesh), knob.hit, ...blockers];
  function pick(e) {
    ndc.set((e.clientX / surface.clientWidth) * 2 - 1, 1 - (e.clientY / surface.clientHeight) * 2);
    ray.setFromCamera(ndc, stage.camera);
    const h = ray.intersectObjects(targets, false)[0]; if (!h) return null;
    if (h.object.userData.knob) return { knob: true };
    if (h.object.userData.keyId === undefined) return null;
    const id = h.object.userData.keyId, c = keysModel.caps[id].node;
    return { id, bias: clamp((h.point.x - c.getWorldPosition(new THREE.Vector3()).x) / (KEYS[id].w / 2), -1, 1) };
  }
  let ptr = null, hover = null, cursor = '';
  function setCursor(c) { if (c !== cursor) { cursor = c; emit({ t: 'cursor', c }); } }
  function endPointer(cancel = false) {
    if (!ptr) return; clearTimeout(ptr.timer);
    if (ptr.id !== undefined) { emit({ t: 'keyup', id: ptr.id, silent: cancel }); if (!cancel && !ptr.fired) emit({ t: 'commit', id: ptr.id }); }
    stage.controls.enabled = true; if (ptr.drag) setCursor(''); ptr = null;
  }
  const pointer = {
    pointerdown(e) {
      if (e.button !== 0) return;
      if (ptr) { endPointer(true); return; } // second finger: this is a pinch, not a keystroke
      const h = pick(e); ptr = { x: e.clientX, y: e.clientY, pid: e.pointerId };
      if (h?.knob) { ptr.knob = true; stage.controls.enabled = false; emit({ t: 'knobgrab' }); return; }
      if (!h) return;
      ptr.id = h.id; emit({ t: 'keydown', id: h.id, bias: h.bias });
      const { code } = KEYS[h.id];
      if (!Keyboard.latchName(code) && code !== 'CapsLock') { // hold to repeat
        const again = () => { stage.controls.enabled = false; if (ptr) { emit({ t: 'commit', id: ptr.id, repeat: !!ptr.fired }); ptr.fired = true; ptr.timer = setTimeout(again, 42); } };
        ptr.timer = setTimeout(again, 460);
      }
    },
    pointermove(e) {
      if (!ptr || e.pointerId !== ptr.pid) { hover = e; return; }
      const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
      if (ptr.knob) { if (Math.abs(dx) + Math.abs(dy) > 2) ptr.moved = true; emit({ t: 'knobdrag', by: (dx - dy) / 260 }); return; }
      if (!ptr.fired && !ptr.drag && Math.hypot(dx, dy) > 5) { // it became an orbit: let the key go without typing
        ptr.drag = true; clearTimeout(ptr.timer); setCursor('dragging');
        if (ptr.id !== undefined) { emit({ t: 'keyup', id: ptr.id, silent: true }); ptr.id = undefined; emit({ t: 'free' }); }
      }
    },
    pointerup(e) { if (ptr && e.pointerId === ptr.pid) { if (ptr.knob && !ptr.moved) emit({ t: 'knobclick' }); endPointer(!!ptr.drag); } },
    pointercancel() { endPointer(true); },
    pointerleave() { hover = null; if (!ptr) setCursor(''); return true; },
    wheel(e) { if (pick(e)?.knob) { emit({ t: 'knobwheel', by: -Math.sign(e.deltaY) * 0.05 }); return true; } }, // true: keep it from the camera
    dblclick(e) { if (!pick(e)) emit({ t: 'reset' }); return true; }, // double-clicking a key is just fast typing
  };
  stage.controls.addEventListener('start', () => { if (ptr?.id === undefined && !ptr?.knob) emit({ t: 'free' }); });

  // ── Messages from the page ──────────────────────────────────────────────
  const on = {
    pointer({ e }) { e.preventDefault = e.stopPropagation = () => {}; if (!pointer[e.type]?.(e)) surface.dispatch(e); },
    abort() { endPointer(true); },
    resize({ screen: s, view, instant }) { stage.resize(s); if (view) stage.goTo(view, instant); },
    view({ id, instant }) { stage.goTo(id, instant); },
    hidden({ v }) { stage.setHidden(v); },
    press({ id, bias, silent }) { motion.press(id, bias); if (!silent) field.press(id, clock); },
    release({ id }) { motion.release(id); field.release(id); },
    caps({ v }) { capsOn = v; field.held[capsId] = v ? 1 : 0; field.lit[capsId] = 1; field.dirty = true; },
    field({ props }) { field.set(props.color ? { color: new THREE.Color(props.color) } : props); },
    lift({ v }) { motion.liftTo = v ? 1 : 0; },
    switch({ id }) { keysModel.setSwitch(id); },
    knob({ angle }) { knobTo = angle; knobAngle ??= angle; },
  };
  const handle = (m) => { on[m.t]?.(m); touch(); };

  // ── Loop ────────────────────────────────────────────────────────────────
  let raf = 0, prev = 0, frames = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const ms = now - prev, dt = Math.min(ms / 1000, 0.05); prev = now; clock += dt;
    if (motion.step(dt)) { dirty = shadows = true; }
    if (capsOn && !motion.state[capsId].down) field.held[capsId] = 1;
    if (field.update(clock, dt)) dirty = true;
    if (stage.stepCamera(dt)) dirty = true;
    if (Math.abs(knobTo - knobAngle) > 1e-3) { knobAngle += (knobTo - knobAngle) * (1 - Math.exp(-dt * 26)); dirty = true; }
    knob.spin.rotation.y = knobAngle;
    if (hover && !ptr) { const h = pick(hover); setCursor(h?.knob ? 'on-knob' : h ? 'on-key' : ''); hover = null; }
    if (dirty) {
      if (shadows) { stage.renderer.shadowMap.needsUpdate = true; shadows = false; }
      dirty = false; stage.composer.render(dt); frames++;
      if (stage.adapt(ms)) dirty = true;
    }
  }
  async function begin() {
    stage.goTo('front', true); field.update(0, 0); await stage.warmUp();
    stage.renderer.shadowMap.needsUpdate = true; stage.composer.render(0);
    prev = performance.now(); raf = requestAnimationFrame(frame); stage.goTo('hero');
    emit({ t: 'ready' });
  }
  const dispose = () => { cancelAnimationFrame(raf); field.tex.dispose(); stage.dispose(); };
  return { handle, begin, dispose, debug: import.meta.env.DEV ? { stage, field, motion, keysModel, THREE, KEYS, get frames() { return frames; } } : null };
}
