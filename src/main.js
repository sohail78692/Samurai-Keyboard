import * as THREE from 'three';
import { KEYS, KEY_BY_CODE, KNOB, TRAVEL, U_MM } from './layout.js';
import { createStage, VIEWS } from './stage.js';
import { RGBField, MODES } from './lighting.js';
import { buildKeys, SWITCH_COLORS } from './keycaps.js';
import { buildChassis } from './chassis.js';
import { buildKnob } from './knob.js';
import { buildOrnament } from './ornament.js';
import { Keyboard } from './keyboard.js';
import { TypingArea } from './typing.js';
import { KeySound } from './audio.js';
import { SWITCHES, PROFILES, renderStroke } from './dsp.js';
import { clamp } from './geo.js';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const life = new AbortController(), on = (t, type, fn, o = {}) => t.addEventListener(type, fn, { signal: life.signal, ...o });

async function start() {
  await Promise.all([document.fonts.load('600 40px "Figtree Variable"', 'Aa'), document.fonts.load('40px "Yuji Boku"', '侍'), document.fonts.load('26px "Zen Antique"', 'Aa')]);
  await new Promise((r) => setTimeout(r, 30)); // let the loading screen paint

  // ── Build ───────────────────────────────────────────────────────────────
  const canvas = $('#scene'), stage = createStage(canvas), aniso = stage.renderer.capabilities.getMaxAnisotropy();
  const field = new RGBField(), keysModel = buildKeys(aniso), chassis = buildChassis(aniso), knob = buildKnob(), ornament = buildOrnament();
  stage.board.add(chassis.group, keysModel.group, knob.group, ornament.group);
  const sound = new KeySound(), text = $('#text');

  let dirty = true, shadows = true;
  const touch = () => { dirty = true; };

  // ── Key feedback ────────────────────────────────────────────────────────
  const trail = $('#trail'), chips = new Map(), lastCap = $('.last .cap'), lastChar = $('#last-char');
  const CAP_TONE = { black: 'black', artS: 'black', red: 'red' };
  const glyphName = (k, ch) => (ch && ch !== ' ' ? ch : k.name);
  function showKey(key, ch) {
    const word = !ch || ch === ' ', label = glyphName(key, ch);
    lastChar.textContent = label; lastChar.className = word ? 'word' : '';
    lastCap.className = `cap ${CAP_TONE[key.tone] ?? 'cream'}`; void lastCap.offsetWidth; lastCap.classList.add('hit');
    const li = el('li', { textContent: label, className: kb.state[key.id].down ? 'held' : '' });
    chips.get(key.id)?.classList.remove('held'); trail.prepend(li); chips.set(key.id, li);
    while (trail.children.length > 28) trail.lastChild.remove();
  }
  const kb = new Keyboard(keysModel, {
    onPress(key) { sound.stroke(key.cls, false, Keyboard.pan(key)); field.press(key.id, clock); touch(); },
    onRelease(key, silent) { if (!silent) sound.stroke(key.cls, true, Keyboard.pan(key)); field.release(key.id); chips.get(key.id)?.classList.remove('held'); chips.delete(key.id); touch(); },
    onCaps(isOn) { field.held[KEY_BY_CODE.get('CapsLock').id] = isOn ? 1 : 0; field.lit[KEY_BY_CODE.get('CapsLock').id] = 1; field.dirty = true; touch(); },
  });
  const capsId = KEY_BY_CODE.get('CapsLock').id;
  let clock = 0;

  // ── Typing ──────────────────────────────────────────────────────────────
  const typing = new TypingArea(text, refreshCounts);
  function refreshCounts() { const c = typing.counts(); $('#chars').textContent = c.chars.toLocaleString('en'); $('#words').textContent = c.words.toLocaleString('en'); }

  /** Shortcuts that work with a latched Ctrl on the 3D board. */
  function ctrlAction(code) {
    if (code === 'KeyA') typing.selectAll();
    else if (code === 'KeyC') { if (typing.selection) typing.copy(typing.selection); }
    else if (code === 'KeyX') { if (typing.selection) typing.copy(typing.selection).then(() => typing.backspace()); }
    else if (code === 'KeyV') navigator.clipboard?.readText?.().then((t) => t && typing.insert(t)).catch(() => {});
    else if (code === 'KeyZ') typing.edit('undo');
    else if (code === 'KeyY') typing.edit('redo');
    else if (code === 'Backspace') typing.backspace(true);
  }
  function fnAction(code) {
    const n = /^F(\d+)$/.exec(code)?.[1];
    if (n && n <= 8) setMode(MODES[n - 1].id);
    else if (code === 'F9') setSound(!sound.on); else if (code === 'F10') setVolume(sound.volume - 0.1); else if (code === 'F11') setVolume(sound.volume + 0.1); else if (code === 'F12') setLift(!kb.liftTo);
    else if (code === 'ArrowUp') setBright(field.brightness + 0.1); else if (code === 'ArrowDown') setBright(field.brightness - 0.1);
  }

  /** What a click on a 3D key does once it registers. */
  function commit(key, repeat = false) {
    const mod = Keyboard.latchName(key.code);
    if (mod) { if (!repeat) { kb.latch(mod, key.id); showKey(key); } return; }
    const shift = kb.has('shift') || physMods.shift, ch = kb.charFor(key, shift);
    if (key.code === 'CapsLock') { if (!repeat) { kb.setCaps(!kb.caps); showKey(key); } return; }
    if (!repeat) showKey(key, kb.has('ctrl') || kb.has('alt') || kb.has('fn') ? null : ch);
    if (kb.has('fn')) fnAction(key.code);
    else if (kb.has('ctrl')) ctrlAction(key.code);
    else if (kb.has('alt')) { /* Alt chords type nothing */ }
    else if (ch !== null) typing.insert(ch);
    else if (key.code === 'Enter') typing.insert('\n');
    else if (key.code === 'Tab') typing.insert('\t');
    else if (key.code === 'Backspace') typing.backspace();
    else if (key.code.startsWith('Arrow')) typing.move(key.code.slice(5), shift);
    else if (key.code === 'F11') toggleFull();
    if (!repeat) kb.unlatchAll();
  }

  // ── Physical keyboard ───────────────────────────────────────────────────
  const physMods = { shift: false };
  const isTyping = (t) => t === text, ownsKeys = (t) => t instanceof HTMLElement && t !== text && t.matches('a[href], input, button, textarea, select');
  on(window, 'keydown', (e) => {
    sound.unlock();
    physMods.shift = e.shiftKey || e.key === 'Shift';
    const key = Keyboard.resolve(e.code), caps = e.getModifierState?.('CapsLock') ?? false;
    if (kb.physCaps !== null && caps !== kb.physCaps) kb.setCaps(caps); // follow the real Caps Lock whenever it changes
    if (kb.physCaps === null && caps) kb.setCaps(true);
    kb.physCaps = caps;

    const chord = e.ctrlKey || e.metaKey || e.altKey, char = e.key.length === 1, onControl = ownsKeys(e.target);
    if (key && !e.repeat) {
      kb.down(key.id, `phys:${e.code}`);
      const ch = char && !chord ? (key.lower !== undefined && (kb.has('shift') || kb.caps !== caps) ? kb.charFor(key, e.shiftKey || kb.has('shift')) : e.key) : null;
      showKey(key, ch);
    }
    // Send typing to the text area unless a control legitimately needs the key.
    if (!isTyping(e.target) && !chord) {
      const wantsText = char ? !(onControl && (e.key === ' ' || e.target.matches('input'))) : !onControl && /^(Enter|Backspace|Delete|Arrow)/.test(e.key);
      if (wantsText) typing.focus();
    }
    if (document.activeElement !== text || e.isComposing) return;
    if (e.key === 'Tab' && !chord && !e.shiftKey) { e.preventDefault(); typing.insert('\t'); return; }
    if (e.key === 'Escape') { kb.unlatchAll(); text.blur(); return; } // then Tab walks the controls
    // Modifiers latched by mouse, or a Caps Lock clicked on screen, apply to physical typing too.
    if (!key || chord) return;
    if (kb.has('ctrl') || kb.has('fn')) { if (!Keyboard.latchName(key.code)) { e.preventDefault(); kb.has('fn') ? fnAction(key.code) : ctrlAction(key.code); kb.unlatchAll(); } return; }
    if (char && key.lower !== undefined && (kb.has('shift') || (key.letter && kb.caps !== caps))) { e.preventDefault(); typing.insert(kb.charFor(key, e.shiftKey || kb.has('shift'))); kb.unlatch('shift'); }
  });
  on(window, 'keyup', (e) => {
    physMods.shift = e.shiftKey;
    const key = Keyboard.resolve(e.code);
    if (key) kb.up(key.id, `phys:${e.code}`);
    if (e.key === 'Meta') releasePhys(); // the OS swallows keyups while Win is held
    if (e.key === 'Shift' && !e.shiftKey) for (const c of ['ShiftLeft', 'ShiftRight']) kb.up(KEY_BY_CODE.get(c).id, `phys:${c}`);
    const caps = e.getModifierState?.('CapsLock') ?? false; if (kb.physCaps !== null && caps !== kb.physCaps) kb.setCaps(caps); kb.physCaps = caps;
  });
  function releasePhys() { for (const s of kb.state) for (const src of [...s.sources]) if (src.startsWith('phys:')) kb.up(s.key.id, src); }
  on(window, 'blur', () => { physMods.shift = false; releasePhys(); endPointer(true); });
  on(document, 'visibilitychange', () => { if (document.hidden) releasePhys(); });

  // ── Mouse and touch on the model ────────────────────────────────────────
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), capMeshes = keysModel.caps.map((c) => c.mesh);
  const blockers = ['case', 'top-frame', 'bottom-chassis'].map((n) => chassis.group.getObjectByName(n)), targets = [...capMeshes, knob.hit, ...blockers];
  function pick(e) {
    ndc.set((e.clientX / window.innerWidth) * 2 - 1, 1 - (e.clientY / window.innerHeight) * 2);
    ray.setFromCamera(ndc, stage.camera);
    const h = ray.intersectObjects(targets, false)[0]; if (!h) return null;
    if (h.object.userData.knob) return { knob: true };
    if (h.object.userData.keyId === undefined) return null;
    const id = h.object.userData.keyId, c = keysModel.caps[id].node;
    return { id, bias: clamp((h.point.x - c.getWorldPosition(new THREE.Vector3()).x) / (KEYS[id].w / 2), -1, 1) };
  }
  let ptr = null, hoverEvent = null;
  function endPointer(cancel = false) {
    if (!ptr) return; clearTimeout(ptr.timer);
    if (ptr.id !== undefined) kb.up(ptr.id, 'mouse', { silent: cancel });
    if (ptr.id !== undefined && !cancel && !ptr.fired) commit(KEYS[ptr.id]);
    stage.controls.enabled = true; canvas.classList.remove('dragging'); ptr = null;
  }
  on(canvas, 'mousedown', (e) => { if (e.button === 0) e.preventDefault(); }); // keep the caret where it is
  on(canvas, 'pointerdown', (e) => {
    sound.unlock();
    if (e.button !== 0) return;
    if (ptr) { endPointer(true); return; } // second finger: this is a pinch, not a keystroke
    const h = pick(e); ptr = { x: e.clientX, y: e.clientY, pid: e.pointerId };
    if (h?.knob) { ptr.knob = true; ptr.vol = sound.volume; stage.controls.enabled = false; canvas.setPointerCapture(e.pointerId); return; }
    if (h) {
      ptr.id = h.id; kb.down(h.id, 'mouse', { bias: h.bias }); typing.focus();
      const key = KEYS[h.id];
      if (!Keyboard.latchName(key.code) && key.code !== 'CapsLock') { // hold to repeat
        const again = () => { stage.controls.enabled = false; if (ptr) { commit(key, ptr.fired); ptr.fired = true; ptr.timer = setTimeout(again, 42); } };
        ptr.timer = setTimeout(again, 460);
      }
    }
  }, { capture: true });
  on(window, 'pointermove', (e) => {
    if (ptr && e.pointerId === ptr.pid) {
      const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
      if (ptr.knob) { if (Math.abs(dx) + Math.abs(dy) > 2) ptr.moved = true; setVolume(ptr.vol + (dx - dy) / 260); return; }
      if (!ptr.fired && !ptr.drag && Math.hypot(dx, dy) > 5) { // it became an orbit: let the key go without typing
        ptr.drag = true; clearTimeout(ptr.timer); if (ptr.id !== undefined) { kb.up(ptr.id, 'mouse', { silent: true }); ptr.id = undefined; } canvas.classList.add('dragging');
      }
      return;
    }
    hoverEvent = e.target === canvas ? e : null;
  });
  on(window, 'pointerup', (e) => { if (ptr && e.pointerId === ptr.pid) { if (ptr.knob && !ptr.moved) setSound(!sound.on); endPointer(!!ptr.drag); } });
  on(window, 'pointercancel', () => endPointer(true));
  on(canvas, 'wheel', (e) => { if (pick(e)?.knob) { e.preventDefault(); e.stopImmediatePropagation(); sound.unlock(); setVolume(sound.volume - Math.sign(e.deltaY) * 0.05); } }, { capture: true, passive: false });
  // Double-clicking a key is just fast typing; anywhere else resets the view.
  on(canvas, 'dblclick', (e) => { if (!pick(e)) view('hero'); });
  on(canvas, 'contextmenu', (e) => e.preventDefault());

  // ── Controls ────────────────────────────────────────────────────────────
  const range = (input, v) => { input.value = Math.round(v * 100); input.style.setProperty('--fill', `${Math.round(v * 100)}%`); input.parentElement.querySelector('output').textContent = `${Math.round(v * 100)}%`; };
  let knobAngle = 0, knobTo = 0;
  function setVolume(v) {
    v = Math.round(clamp(v, 0, 1) * 100) / 100; const a = Math.round(sound.volume * 20), b = Math.round(v * 20);
    if (v > 0 && !sound.on && v !== sound.volume) setSound(true);
    sound.set({ volume: v }); if (a !== b) sound.detent(); range($('#volume'), v); knobTo = -(v - 0.5) * ((270 * Math.PI) / 180); touch();
  }
  function setSound(v) { sound.set({ on: v }); $('#sound').checked = v; }
  function setBright(v) { v = clamp(v, 0, 1); field.set({ brightness: v }); range($('#bright'), v); touch(); }
  function setMode(id) {
    field.set({ mode: id }); const m = MODES.find((x) => x.id === id); $(`input[name=mode][value=${id}]`).checked = true;
    $('#color-row').classList.toggle('off', !m.color); $('#color').disabled = !m.color; touch();
  }
  function setLift(v) { kb.liftTo = v ? 1 : 0; $('#lift').setAttribute('aria-pressed', !!v); touch(); }
  const NOTES = { linear: 'Smooth and quiet, with no bump on the way down.', tactile: 'A bump you can hear and feel at the point it registers.', clicky: 'A sharp click jacket snaps on every press.' };
  function setSwitch(id) { sound.set({ sw: id }); keysModel.setSwitch(id); $('#switch-note').textContent = NOTES[id]; $(`input[name=switch][value=${id}]`).checked = true; facts(); drawWaves(); touch(); }
  function setProfile(id) { sound.set({ profile: id }); $('#profile-note').textContent = `${PROFILES[id].note}.`; $(`input[name=profile][value=${id}]`).checked = true; }
  /** Each profile is drawn as the first 80 ms of its real key press, so the shapes follow the chosen switch. */
  function drawWaves() {
    const sr = 24000, bins = 52, step = Math.floor((sr * 0.08) / bins);
    for (const id of Object.keys(PROFILES)) {
      const pcm = renderStroke({ sw: sound.sw, profile: id, sr }), peaks = Array.from({ length: bins }, (_, i) => pcm.subarray(i * step, (i + 1) * step).reduce((m, v) => Math.max(m, Math.abs(v)), 0));
      const top = Math.max(...peaks); $(`.wave[data-id=${id}] path`).setAttribute('d', peaks.map((p, i) => { const h = Math.max(0.5, (p / top) ** 0.75 * 10); return `M${i * 3 + 1} ${11 - h}v${h * 2}`; }).join(''));
    }
  }
  function facts() {
    $('#facts').replaceChildren(...Object.entries({
      Layout: `75%, ${KEYS.length} keys`, Switches: SWITCHES[sound.sw].name, 'Key travel': `${(TRAVEL * U_MM).toFixed(1)} mm`, Stabilizers: `${KEYS.filter((k) => k.stab).length} keys`, Connection: 'USB-C', Lighting: `${MODES.length} modes, per key`,
    }).flatMap(([k, v]) => [el('dt', { textContent: k }), el('dd', { textContent: v })]));
  }
  // A lighting mode is shown as the strip of light it makes.
  const STRIPS = {
    samurai: 'var(--cinnabar)', static: 'var(--pick)', wave: 'linear-gradient(90deg,#e33,#ec3,#3c6,#39f,#a4e)', reactive: 'linear-gradient(90deg,#3d353b 34%,var(--pick) 44% 56%,#3d353b 66%)',
    breathing: 'linear-gradient(90deg,#3d353b,var(--pick),#3d353b)', cycle: 'linear-gradient(90deg,#e33 20%,#ec3 0 40%,#3c6 0 60%,#39f 0 80%,#a4e 0)', ripple: 'repeating-linear-gradient(90deg,var(--pick) 0 9px,#3d353b 9px 16px)', blossom: 'linear-gradient(90deg,#f9dcdc,#e2607a)',
  };
  const opt = (group, value, ...kids) => el('label', { className: 'opt' }, el('input', { type: 'radio', name: group, value }), ...kids);
  const drawing = (cls, box, inner) => { const n = el('span', { className: cls }); n.innerHTML = `<svg viewBox="${box}" aria-hidden="true">${inner}</svg>`; return n; };
  const name = (t) => el('span', { className: 'name', textContent: t });
  $('.modes').append(...MODES.map((m) => { const s = el('span', { className: 'strip' }); s.style.setProperty('--light', STRIPS[m.id]); return opt('mode', m.id, name(m.name), s); }));
  $('.switches').append(...Object.entries(SWITCHES).map(([id, s]) => opt('switch', id, drawing('switch', '0 0 48 48', // an MX-style switch seen from above
    `<path fill="#0a080a" d="M5 0h38l5 5v38l-5 5H5l-5-5V5z"/><path fill="#2b262b" d="M8 5h32l3 3v32l-3 3H8l-3-3V8z"/><path class="led" d="M17 37h14v3H17z"/><path fill="#151215" d="M12 10h24v23H12z"/><path fill="${SWITCH_COLORS[id]}" d="M21 12h6v7h7v6h-7v7h-6v-7h-7v-6h7z"/>`), name(s.name))));
  $('.profiles').append(...Object.entries(PROFILES).map(([id, p]) => { const w = drawing('wave', '0 0 156 22', '<path/>'); w.dataset.id = id; return opt('profile', id, name(p.name), w); }));
  $('.views').append(...Object.entries(VIEWS).map(([id, v]) => { const b = el('button', { type: 'button', textContent: v.label, onclick: () => view(id) }); b.dataset.view = id; return b; }));
  function view(id, instant) { stage.goTo(id, instant); markView(id); touch(); }
  const markView = (id) => document.querySelectorAll('.views button').forEach((b) => b.setAttribute('aria-current', b.dataset.view === id));
  stage.controls.addEventListener('start', () => { if (!ptr?.id && ptr?.id !== 0) markView(null); });

  const demo = () => { sound.unlock(); const k = KEY_BY_CODE.get('KeyG'); kb.down(k.id, 'demo'); setTimeout(() => kb.up(k.id, 'demo'), 90); };
  on($('.modes'), 'change', (e) => setMode(e.target.value));
  on($('.switches'), 'change', (e) => { setSwitch(e.target.value); demo(); });
  on($('.profiles'), 'change', (e) => { setProfile(e.target.value); demo(); });
  on($('#color'), 'input', (e) => { document.documentElement.style.setProperty('--pick', e.target.value); field.set({ color: new THREE.Color(e.target.value) }); touch(); });
  on($('#bright'), 'input', (e) => setBright(e.target.value / 100));
  on($('#volume'), 'input', (e) => { sound.unlock(); setVolume(e.target.value / 100); });
  on($('#sound'), 'change', (e) => { sound.unlock(); setSound(e.target.checked); });
  on($('#reset'), 'click', () => view('hero'));
  on($('#lift'), 'click', () => setLift(!kb.liftTo));
  function toggleFull() { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.().catch(() => {}); }
  on($('#full'), 'click', toggleFull);
  // Fullscreen is for the keyboard: settings slide away, typed text stays as a caption,
  // and the top bar shows only while the mouse is moving. Covers the button and the browser's own F11.
  const nativeFull = matchMedia('(display-mode: fullscreen)');
  let immersive = false, idle = 0;
  function wake() {
    document.body.classList.remove('quiet'); clearTimeout(idle);
    if (immersive) idle = setTimeout(() => { if (!$('#panel').classList.contains('open') && !$('.bar').matches(':has(:focus-visible)')) document.body.classList.add('quiet'); }, 2600);
  }
  function openPanel(open) { $('#panel').classList.toggle('open', open); $('#panel-toggle').setAttribute('aria-expanded', open); wake(); }
  function syncFull() {
    const byButton = !!document.fullscreenElement, now = byButton || nativeFull.matches;
    $('#full').textContent = byButton ? 'Exit fullscreen' : 'Fullscreen'; $('#full').hidden = now && !byButton; // F11 can only be undone with F11
    if (now === immersive) return;
    immersive = now; document.body.classList.toggle('immersive', now); openPanel(false); layout(); refit();
  }
  on(document, 'fullscreenchange', syncFull); on(nativeFull, 'change', syncFull);
  on(window, 'pointermove', () => { if (immersive) wake(); }); on(document, 'focusin', () => { if (immersive) wake(); });
  on($('#panel-toggle'), 'click', () => openPanel(!$('#panel').classList.contains('open')));
  let copied; on($('#copy'), 'click', async () => { const ok = await typing.copy(); clearTimeout(copied); $('#copy').textContent = ok ? 'Copied' : 'Copy failed'; copied = setTimeout(() => { $('#copy').textContent = 'Copy text'; }, 1400); });
  on($('#clear'), 'click', () => typing.clear());
  // After a mouse click on a control, hand the keyboard back to the text area. Tab users keep their focus.
  on(document, 'click', (e) => { if (e.detail > 0 && e.target.closest('button, .opt, .row') && !e.target.closest('#color-row') && matchMedia('(pointer: fine)').matches) typing.focus(); });
  if (matchMedia('(pointer: coarse)').matches) text.inputMode = 'none'; // the 3D board is the on-screen keyboard

  // ── Layout ──────────────────────────────────────────────────────────────
  function layout() {
    if (immersive) { stage.resize({ x: 24, y: 34, w: window.innerWidth - 48, h: window.innerHeight - 34 - 104 }); touch(); return; }
    const bar = $('.bar').getBoundingClientRect(), desk = $('.desk').getBoundingClientRect(), docked = getComputedStyle($('#panel-toggle')).display === 'none';
    const right = docked ? $('#panel').offsetWidth : 0, pad = 14;
    stage.resize({ x: pad, y: bar.bottom, w: window.innerWidth - right - pad * 2, h: desk.top - bar.bottom - 10 }); touch();
  }
  let settle; // re-frame the current preset once the window stops changing; a hand-placed camera is left alone
  function refit() { clearTimeout(settle); settle = setTimeout(() => { const b = $('.views [aria-current=true]'); if (b) view(b.dataset.view, !immersive); }, 120); }
  on(window, 'resize', () => { layout(); refit(); });

  document.documentElement.style.setProperty('--pick', '#e0161d');
  setMode('samurai'); setBright(field.brightness); setSwitch('linear'); setProfile('thock'); range($('#volume'), sound.volume); knobTo = knobAngle = -(sound.volume - 0.5) * 4.712; refreshCounts();

  // ── Loop ────────────────────────────────────────────────────────────────
  let raf = 0, prev = performance.now(), meterAt = 0, frames = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    const ms = now - prev, dt = Math.min(ms / 1000, 0.05); prev = now; clock += dt;
    if (kb.step(dt)) { dirty = shadows = true; }
    if (kb.caps && !kb.state[capsId].down) field.held[capsId] = 1;
    if (field.update(clock, dt)) dirty = true;
    if (stage.stepCamera(dt)) dirty = true;
    if (Math.abs(knobTo - knobAngle) > 1e-3) { knobAngle += (knobTo - knobAngle) * (1 - Math.exp(-dt * 26)); dirty = true; }
    knob.spin.rotation.y = knobAngle;
    if (hoverEvent && !ptr) { const h = pick(hoverEvent); canvas.classList.toggle('on-key', h?.id !== undefined); canvas.classList.toggle('on-knob', !!h?.knob); hoverEvent = null; }
    if (now - meterAt > 200) { meterAt = now; const s = typing.speed(), w = $('#wpm'); w.textContent = s.wpm; w.classList.toggle('live', s.live); }
    if (dirty) {
      if (shadows) { stage.renderer.shadowMap.needsUpdate = true; shadows = false; }
      dirty = false; stage.composer.render(dt); frames++;
      if (stage.adapt(ms)) dirty = true;
    }
  }
  layout(); view('front', true);
  field.update(0, 0); await stage.warmUp();
  stage.renderer.shadowMap.needsUpdate = true; stage.composer.render(0);
  raf = requestAnimationFrame(frame);
  $('#loading').classList.add('done'); if (matchMedia('(pointer: fine)').matches) typing.focus();
  view('hero');

  const dispose = () => { cancelAnimationFrame(raf); life.abort(); typing.dispose(); sound.dispose(); field.tex.dispose(); stage.dispose(); };
  if (import.meta.hot) import.meta.hot.dispose(dispose);
  if (import.meta.env.DEV) window.__samurai = { stage, kb, field, sound, typing, keysModel, view, dispose, THREE, KEYS, get frames() { return frames; } };
}

start().catch((err) => {
  console.error(err);
  const l = $('#loading'); l.classList.add('failed');
  l.querySelector('p').textContent = /webgl/i.test(String(err)) ? 'This page needs WebGL. Turn on hardware acceleration in your browser settings, then reload.' : 'The keyboard could not be built. Reload the page to try again.';
});
