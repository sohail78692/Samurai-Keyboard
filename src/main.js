// The page: typing, sound, settings and shortcuts. Everything 3D lives in engine.js, off this thread.
import { KEYS, KEY_BY_CODE } from './layout.js';
import { Keyboard } from './keyboard.js';
import { TypingArea } from './typing.js';
import { KeySound } from './audio.js';
import { SWITCHES, PROFILES } from './dsp.js';
import { MODES, clamp } from './options.js';
import { wavePath } from './markup.js';
import { countVisit } from './analytics.js';

const $ = (s) => document.querySelector(s);
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const life = new AbortController(), on = (t, type, fn, o = {}) => t.addEventListener(type, fn, { signal: life.signal, ...o });
const sound = new KeySound(), text = $('#text'), calm = matchMedia('(prefers-reduced-motion: reduce)');
const now3d = { mode: 'samurai', color: '#e0161d', brightness: 0.75, sw: 'linear', lift: false, view: 'hero' }; // what the engine should be showing
let engine = null;
const send = (t, m) => engine?.post({ t, ...m });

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
const kb = new Keyboard({
  onPress(key, bias, silent) { if (!silent) sound.stroke(key.cls, false, Keyboard.pan(key)); send('press', { id: key.id, bias, silent }); },
  onRelease(key, silent) { if (!silent) sound.stroke(key.cls, true, Keyboard.pan(key)); chips.get(key.id)?.classList.remove('held'); chips.delete(key.id); send('release', { id: key.id }); },
  onCaps(v) { send('caps', { v }); },
});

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
  else if (code === 'F9') setSound(!sound.on); else if (code === 'F10') setVolume(sound.volume - 0.1); else if (code === 'F11') setVolume(sound.volume + 0.1); else if (code === 'F12') setLift(!now3d.lift);
  else if (code === 'ArrowUp') setBright(now3d.brightness + 0.1); else if (code === 'ArrowDown') setBright(now3d.brightness - 0.1);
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
on(window, 'blur', () => { physMods.shift = false; releasePhys(); send('abort'); });
on(document, 'visibilitychange', () => { if (document.hidden) releasePhys(); });

// ── Controls ──────────────────────────────────────────────────────────────
const range = (input, v) => { input.value = Math.round(v * 100); input.style.setProperty('--fill', `${Math.round(v * 100)}%`); input.parentElement.querySelector('output').textContent = `${Math.round(v * 100)}%`; };
const knobAngle = () => -(sound.volume - 0.5) * ((270 * Math.PI) / 180);
function setVolume(v) {
  v = Math.round(clamp(v, 0, 1) * 100) / 100; const a = Math.round(sound.volume * 20), b = Math.round(v * 20);
  if (v > 0 && !sound.on && v !== sound.volume) setSound(true);
  sound.set({ volume: v }); if (a !== b) sound.detent(); range($('#volume'), v); send('knob', { angle: knobAngle() });
}
function setSound(v) { sound.set({ on: v }); $('#sound').checked = v; }
function setField(props) { Object.assign(now3d, props); send('field', { props }); }
function setBright(v) { v = clamp(v, 0, 1); setField({ brightness: v }); range($('#bright'), v); }
function setMode(id) {
  const m = MODES.find((x) => x.id === id); setField({ mode: id }); $(`input[name=mode][value=${id}]`).checked = true;
  $('#color-row').classList.toggle('off', !m.color); $('#color').disabled = !m.color;
}
function setLift(v) { now3d.lift = !!v; send('lift', { v: now3d.lift }); $('#lift').setAttribute('aria-pressed', now3d.lift); }
const NOTES = { linear: 'Smooth and quiet, with no bump on the way down.', tactile: 'A bump you can hear and feel at the point it registers.', clicky: 'A sharp click jacket snaps on every press.' };
function setSwitch(id) {
  now3d.sw = id; sound.set({ sw: id }); send('switch', { id }); $('#switch-note').textContent = NOTES[id]; $('#fact-switch').textContent = SWITCHES[id].name; $(`input[name=switch][value=${id}]`).checked = true;
  for (const w of document.querySelectorAll('.wave')) w.querySelector('path').setAttribute('d', wavePath(id, w.dataset.id));
}
function setProfile(id) { sound.set({ profile: id }); $('#profile-note').textContent = `${PROFILES[id].note}.`; $(`input[name=profile][value=${id}]`).checked = true; }
const markView = (id) => { now3d.view = id; document.querySelectorAll('.views button').forEach((b) => b.setAttribute('aria-current', b.dataset.view === id)); };
function view(id, instant) { markView(id); send('view', { id, instant }); }

const demo = () => { sound.unlock(); const k = KEY_BY_CODE.get('KeyG'); kb.down(k.id, 'demo'); setTimeout(() => kb.up(k.id, 'demo'), 90); };
on($('.views'), 'click', (e) => { const b = e.target.closest('button'); if (b) view(b.dataset.view); });
on($('.modes'), 'change', (e) => setMode(e.target.value));
on($('.switches'), 'change', (e) => { setSwitch(e.target.value); demo(); });
on($('.profiles'), 'change', (e) => { setProfile(e.target.value); demo(); });
on($('#color'), 'input', (e) => { document.documentElement.style.setProperty('--pick', e.target.value); setField({ color: e.target.value }); });
on($('#bright'), 'input', (e) => setBright(e.target.value / 100));
on($('#volume'), 'input', (e) => { sound.unlock(); setVolume(e.target.value / 100); });
on($('#sound'), 'change', (e) => { sound.unlock(); setSound(e.target.checked); });
on($('#reset'), 'click', () => view('hero'));
on($('#lift'), 'click', () => setLift(!now3d.lift));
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

// ── Layout ────────────────────────────────────────────────────────────────
/** The window, and the part of it the interface leaves free for the keyboard. */
function screenNow() {
  const W = window.innerWidth, H = window.innerHeight, base = { W, H, dpr: window.devicePixelRatio, calm: calm.matches };
  if (immersive) return { ...base, free: { x: 24, y: 34, w: W - 48, h: H - 34 - 104 } };
  const bar = $('.bar').getBoundingClientRect(), desk = $('.desk').getBoundingClientRect(), docked = getComputedStyle($('#panel-toggle')).display === 'none', pad = 14;
  return { ...base, free: { x: pad, y: bar.bottom, w: W - (docked ? $('#panel').offsetWidth : 0) - pad * 2, h: desk.top - bar.bottom - 10 } };
}
function layout() { send('resize', { screen: screenNow() }); }
let settle; // re-frame the current preset once the window stops changing; a hand-placed camera is left alone
function refit() { clearTimeout(settle); settle = setTimeout(() => { if (now3d.view) view(now3d.view, !immersive); }, 120); }
on(window, 'resize', () => { layout(); refit(); });
on(calm, 'change', layout);

// ── Analytics: after the keyboard is up, so it never competes with it ──
const whenIdle = (fn) => (window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 3000 }) : setTimeout(fn, 200));
setTimeout(() => whenIdle(countVisit), 8000); // slow or failed starts still count

// ── The 3D engine ─────────────────────────────────────────────────────────
const replies = {
  ready() { document.body.classList.add('ready'); $('#loading').classList.add('done'); whenIdle(countVisit); },
  cursor({ c }) { $('#scene').className = c; },
  keydown({ id, bias }) { kb.down(id, 'mouse', { bias }); typing.focus(); },
  keyup({ id, silent }) { kb.up(id, 'mouse', { silent }); },
  commit({ id, repeat }) { commit(KEYS[id], repeat); },
  knobgrab() { replies.from = sound.volume; },
  knobdrag({ by }) { setVolume(replies.from + by); },
  knobclick() { setSound(!sound.on); },
  knobwheel({ by }) { setVolume(sound.volume + by); },
  free() { markView(null); },
  reset() { view('hero'); },
};
const PASS = ['type', 'key', 'button', 'clientX', 'clientY', 'pageX', 'pageY', 'pointerId', 'pointerType', 'ctrlKey', 'metaKey', 'shiftKey', 'deltaY', 'deltaMode'];
const forward = (e) => send('pointer', { e: Object.fromEntries(PASS.map((k) => [k, e[k]])) });
function wire(canvas) {
  on(canvas, 'mousedown', (e) => { if (e.button === 0) e.preventDefault(); }); // keep the caret where it is
  on(canvas, 'pointerdown', (e) => { sound.unlock(); canvas.setPointerCapture(e.pointerId); forward(e); });
  for (const t of ['pointermove', 'pointerup', 'pointercancel', 'pointerleave', 'dblclick']) on(canvas, t, forward);
  on(canvas, 'wheel', (e) => { e.preventDefault(); forward(e); }, { passive: false });
  on(canvas, 'contextmenu', (e) => e.preventDefault());
}
/** Bring a freshly started engine up to date with whatever has been chosen meanwhile. */
function sync() {
  send('field', { props: { mode: now3d.mode, color: now3d.color, brightness: now3d.brightness } });
  send('switch', { id: now3d.sw }); send('knob', { angle: knobAngle() }); send('lift', { v: now3d.lift }); if (kb.caps) send('caps', { v: true });
}
function fail(err) {
  console.error(err); const l = $('#loading'); l.classList.add('failed');
  l.querySelector('p').textContent = /webgl/i.test(String(err)) ? 'This page needs WebGL. Turn on hardware acceleration in your browser settings, then reload.' : 'The keyboard could not be built. Reload the page to try again.';
}
const receive = (m) => replies[m.t]?.(m);
async function startInline() {
  const canvas = $('#scene'), { createEngine } = await import('./engine.js'), early = [];
  engine = { post: (m) => early.push(m), dispose() {} }; wire(canvas); sync();
  const e = await createEngine(canvas, screenNow(), receive);
  engine = { post: e.handle, dispose: e.dispose }; early.forEach(e.handle); layout(); await e.begin();
  if (import.meta.env.DEV) Object.assign(window.__samurai, e.debug);
}
function startWorker() {
  const canvas = $('#scene'), spare = canvas.cloneNode(), off = canvas.transferControlToOffscreen();
  const w = new Worker(new URL('./engine.worker.js', import.meta.url), { type: 'module' });
  const fallback = (why) => { // no WebGL in workers here: start again on the page itself
    console.warn('Running the 3D engine on the main thread.', why); w.terminate(); canvas.replaceWith(spare); startInline().catch(fail);
  };
  w.onmessage = ({ data: m }) => { if (m.t === 'failed') fallback(m.message); else receive(m); };
  w.onerror = (e) => { w.onerror = null; fallback(e.message); };
  engine = { post: (m) => w.postMessage(m), dispose: () => w.terminate() };
  w.postMessage({ t: 'init', canvas: off, screen: screenNow() }, [off]); wire(canvas); sync();
}
on(document, 'visibilitychange', () => send('hidden', { v: document.hidden }));
// WebGL reached workers in Safari 17, which is also when URL.canParse arrived.
const old = navigator.vendor?.startsWith('Apple') && !('canParse' in URL), inline = import.meta.env.DEV && location.search.includes('inline');
if (import.meta.env.DEV) window.__samurai = { kb, sound, typing, view, KEYS, state: now3d };
const start = !inline && !old && window.Worker && 'transferControlToOffscreen' in HTMLCanvasElement.prototype ? startWorker : () => startInline().catch(fail);
// Starting WebGL keeps the graphics process busy, so let the page itself reach the screen first.
requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(start, 0)));

if (matchMedia('(pointer: fine)').matches) typing.focus();
setInterval(() => { const s = typing.speed(), w = $('#wpm'); if (w.textContent !== String(s.wpm)) w.textContent = s.wpm; w.classList.toggle('live', s.live); }, 200);
if (import.meta.hot) import.meta.hot.dispose(() => { life.abort(); typing.dispose(); sound.dispose(); engine?.dispose(); });
