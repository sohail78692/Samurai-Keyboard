// Physical layout, measured from the reference render.
// Unit = 1u (19.05 mm). Origin is the top-left corner of the key field,
// +x to the right, +z toward the typist.

export const U_MM = 19.05;

// Vertical stack (in u, from the underside of the case)
export const DECK_Y = 1.45;
export const PLATE_Y = 0.98;
export const CAP_Y = 1.3;
export const TRAVEL = 4.0 / U_MM; // 4 mm of travel

const ROW_Z = { f: 0.5, num: 1.65, q: 2.65, a: 3.65, z: 4.65, sp: 5.65 };

// Cap sculpt per row: height, front-to-back tilt (positive leans toward the typist)
export const ROW_SCULPT = {
  f: { h: 0.53, tilt: 0.1 },
  num: { h: 0.52, tilt: 0.085 },
  q: { h: 0.475, tilt: 0.045 },
  a: { h: 0.455, tilt: 0.0 },
  z: { h: 0.465, tilt: -0.045 },
  sp: { h: 0.475, tilt: -0.06 },
  ar: { h: 0.465, tilt: -0.02 },
};

const keys = [];

function add(row, x, w, def, extra = {}) {
  const z = extra.z ?? ROW_Z[row];
  const d = extra.d ?? 1;
  keys.push({ row, x: x + w / 2, z, w, d, tone: 'cream', ...def, ...extra, z, d });
  return x + w;
}

const L = (c) => ({ code: `Key${c}`, name: c, lower: c.toLowerCase(), upper: c, letter: true, legend: { t: 'big', s: c } });
const P = (code, lower, upper, name) => ({ code, name: name ?? lower, lower, upper, legend: { t: 'dual', a: upper, b: lower } });

// ── Function row: three wells ────────────────────────────────────────────
{
  const w = 0.915;
  let x = 1.05;
  x = add('f', x, w, { code: 'Escape', name: 'Esc', tone: 'black', legend: { t: 'sakura' } });
  for (let i = 1; i <= 4; i++) x = add('f', x, w, { code: `F${i}`, name: `F${i}`, legend: { t: 'fn', s: `F${i}` } });
  x += 0.13;
  for (let i = 5; i <= 8; i++) x = add('f', x, w, { code: `F${i}`, name: `F${i}`, tone: 'black', legend: { t: 'fnSakura', s: `F${i}` } });
  x += 0.13;
  for (let i = 9; i <= 12; i++) x = add('f', x, w, { code: `F${i}`, name: `F${i}`, legend: { t: 'fn', s: `F${i}` } });
}

// ── Number row ───────────────────────────────────────────────────────────
{
  let x = add('num', 0, 1, P('Backquote', '`', '~'));
  '!@#$%^&*()'.split('').forEach((s, i) => {
    const n = String((i + 1) % 10);
    x = add('num', x, 1, P(`Digit${n}`, n, s));
  });
  x = add('num', x, 1, P('Minus', '-', '_'));
  x = add('num', x, 1, P('Equal', '=', '+'));
  add('num', x, 1.6, { code: 'Backspace', name: 'Backspace', tone: 'black', cls: 'backspace', stab: 0.52, legend: { t: 'icon', icon: 'back', s: 'Backspace' } });
}

// ── QWERTY row ───────────────────────────────────────────────────────────
{
  let x = add('q', 0, 1.45, { code: 'Tab', name: 'Tab', tone: 'black', cls: 'wide', legend: { t: 'tab', s: 'Tab' } });
  for (const c of 'QWERTYUIOP') x = add('q', x, 1, c === 'P' ? { ...L(c), tone: 'artP' } : L(c));
  x = add('q', x, 1, P('BracketLeft', '[', '{'));
  x = add('q', x, 1, P('BracketRight', ']', '}'));
  add('q', x, 1.15, { ...P('Backslash', '\\', '|'), tone: 'black' });
}

// ── Home row ─────────────────────────────────────────────────────────────
{
  let x = add('a', 0, 1.75, { code: 'CapsLock', name: 'Caps Lock', tone: 'black', cls: 'wide', legend: { t: 'text', s: 'Caps Lock' } });
  for (const c of 'ASDFGHJKL') x = add('a', x, 1, c === 'S' ? { ...L(c), tone: 'artS' } : L(c));
  x = add('a', x, 1, P('Semicolon', ';', ':'));
  x = add('a', x, 1, P('Quote', "'", '"'));
  add('a', x, 1.85, { code: 'Enter', name: 'Enter', tone: 'red', cls: 'enter', stab: 0.6, legend: { t: 'icon', icon: 'enter', s: 'Enter' } });
}

// ── Shift row ────────────────────────────────────────────────────────────
{
  let x = add('z', 0, 2.25, { code: 'ShiftLeft', name: 'Shift', tone: 'black', cls: 'stab', stab: 0.62, legend: { t: 'icon', icon: 'shift', s: 'Shift' } });
  for (const c of 'ZXCVBNM') x = add('z', x, 1, L(c));
  x = add('z', x, 1, P('Comma', ',', '<'));
  x = add('z', x, 1, P('Period', '.', '>'));
  x = add('z', x, 1, P('Slash', '/', '?'));
  // Lower-right corner is cut away for the raised Up arrow, as in the reference.
  add('z', x, 2.35, { code: 'ShiftRight', name: 'Shift', tone: 'black', cls: 'stab', stab: 0.62, notch: { x: 13.8, z: 4.86 }, legend: { t: 'icon', icon: 'shift', s: 'Shift', dx: -0.22, dz: -0.05 } });
}

// ── Bottom row ───────────────────────────────────────────────────────────
{
  let x = add('sp', 0, 1.25, { code: 'ControlLeft', name: 'Ctrl', tone: 'black', legend: { t: 'text', s: 'Ctrl' } });
  x = add('sp', x, 1.25, { code: 'MetaLeft', name: 'Win', tone: 'black', legend: { t: 'win' } });
  x = add('sp', x, 1.25, { code: 'AltLeft', name: 'Alt', tone: 'black', legend: { t: 'text', s: 'Alt' } });
  x = add('sp', x, 6.25, { code: 'Space', name: 'Space', lower: ' ', upper: ' ', tone: 'artSpace', cls: 'space', stab: 2.6 });
  x = add('sp', x, 0.88, { code: 'AltRight', name: 'Alt', tone: 'black', legend: { t: 'text', s: 'Alt' } });
  x = add('sp', x, 0.88, { code: 'Fn', name: 'Fn', tone: 'black', legend: { t: 'text', s: 'Fn' } });
  x = add('sp', x, 0.88, { code: 'ContextMenu', name: 'Menu', tone: 'black', legend: { t: 'menu' } });
  // Unlabelled L-shaped cap that wraps the arrow cluster. It sits where right Ctrl lives.
  add('sp', x, 1.17, { code: 'ControlRight', name: 'Ctrl', tone: 'black', notch: { x: 13.02, z: 5.7 } });
}

// ── Arrow cluster ────────────────────────────────────────────────────────
{
  const w = 0.8, d = 0.82;
  const a = (x, z, code, name, icon) => add('ar', x, w, { code, name, tone: 'red', legend: { t: 'arrow', dir: icon } }, { z, d });
  a(13.84, 5.3, 'ArrowUp', 'Up', 0);
  a(13.04, 6.14, 'ArrowLeft', 'Left', 3);
  a(13.84, 6.14, 'ArrowDown', 'Down', 2);
  a(14.64, 6.14, 'ArrowRight', 'Right', 1);
}

keys.forEach((k, i) => { k.id = i; k.cls ??= 'normal'; });

export const KEYS = keys;
export const KEY_BY_CODE = new Map(keys.map((k) => [k.code, k]));

// Physical keys that have no cap of their own but a clear equivalent on this board.
export const CODE_ALIAS = {
  MetaRight: 'MetaLeft', OSLeft: 'MetaLeft', OSRight: 'MetaLeft',
  NumpadEnter: 'Enter', NumpadDecimal: 'Period', NumpadDivide: 'Slash', NumpadSubtract: 'Minus',
  NumpadAdd: 'Equal', NumpadMultiply: 'Digit8',
  ...Object.fromEntries([...Array(10)].map((_, i) => [`Numpad${i}`, `Digit${i}`])),
};

export const KNOB = { x: 15.0, z: 0.32, r: 0.74 };

// Case outline seen from above (x, z)
export const OUTLINE = [
  [-0.78, 0.3], [-0.35, -0.42], [13.85, -0.42], [14.15, -0.7], [15.6, -0.7], [15.98, -0.15],
  [16.15, 6.5], [15.7, 7.18], [12.75, 7.18], [12.4, 6.98], [-0.25, 6.98], [-0.78, 6.4],
];

// Openings in the top frame
export const WELLS = [
  [[1.0, -0.04], [5.68, -0.04], [5.68, 1.02], [1.0, 1.02]],
  [[5.72 + 0.03, -0.04], [9.44, -0.04], [9.44, 1.02], [5.75, 1.02]],
  [[9.51, -0.04], [13.25, -0.04], [13.25, 1.02], [9.51, 1.02]],
  [[-0.07, 1.12], [14.7, 1.12], [14.7, 5.66], [15.52, 5.66], [15.52, 6.62], [12.94, 6.62], [12.94, 6.22], [-0.07, 6.22]],
];

export const CENTER = { x: 7.68, z: 3.25 };
export const FIELD = { x0: -2.2, z0: -1.8, w: 20.2, h: 10.2 }; // area covered by the light field
