// The option lists, written into index.html when the page is built, so it paints complete and nothing shifts.
import { MODES, VIEWS, SWITCH_COLORS } from './options.js';
import { SWITCHES, PROFILES, renderStroke } from './dsp.js';
import { KEYS, TRAVEL, U_MM } from './layout.js';

const opt = (group, value, inner, on) => `<label class="opt"><input type="radio" name="${group}" value="${value}"${on ? ' checked' : ''}>${inner}</label>`;
const name = (t) => `<span class="name">${t}</span>`;
const svg = (cls, box, inner, attrs = '') => `<span class="${cls}"${attrs}><svg viewBox="${box}" aria-hidden="true">${inner}</svg></span>`;

/** A profile's shape: the first 80 ms of its real key press on the given switch. */
export function wavePath(sw, profile) {
  const sr = 24000, bins = 52, step = Math.floor((sr * 0.08) / bins), pcm = renderStroke({ sw, profile, sr });
  const peaks = Array.from({ length: bins }, (_, i) => pcm.subarray(i * step, (i + 1) * step).reduce((m, v) => Math.max(m, Math.abs(v)), 0)), top = Math.max(...peaks);
  return peaks.map((p, i) => { const h = Math.max(0.5, (p / top) ** 0.75 * 10); return `M${i * 3 + 1} ${(11 - h).toFixed(1)}v${(h * 2).toFixed(1)}`; }).join('');
}

// A lighting mode is shown as the strip of light it makes.
const STRIPS = {
  samurai: 'var(--cinnabar)', static: 'var(--pick)', wave: 'linear-gradient(90deg,#e33,#ec3,#3c6,#39f,#a4e)', reactive: 'linear-gradient(90deg,#3d353b 34%,var(--pick) 44% 56%,#3d353b 66%)',
  breathing: 'linear-gradient(90deg,#3d353b,var(--pick),#3d353b)', cycle: 'linear-gradient(90deg,#e33 20%,#ec3 0 40%,#3c6 0 60%,#39f 0 80%,#a4e 0)', ripple: 'repeating-linear-gradient(90deg,var(--pick) 0 9px,#3d353b 9px 16px)', blossom: 'linear-gradient(90deg,#f9dcdc,#e2607a)',
};
// An MX-style switch seen from above.
const switchArt = (color) => `<path fill="#0a080a" d="M5 0h38l5 5v38l-5 5H5l-5-5V5z"/><path fill="#2b262b" d="M8 5h32l3 3v32l-3 3H8l-3-3V8z"/><path class="led" d="M17 37h14v3H17z"/><path fill="#151215" d="M12 10h24v23H12z"/><path fill="${color}" d="M21 12h6v7h7v6h-7v7h-6v-7h-7v-6h7z"/>`;

export const markup = () => ({
  views: Object.entries(VIEWS).map(([id, v]) => `<button type="button" data-view="${id}" aria-current="${id === 'hero'}">${v.label}</button>`).join(''),
  modes: MODES.map((m, i) => opt('mode', m.id, `${name(m.name)}<span class="strip" style="--light:${STRIPS[m.id]}"></span>`, !i)).join(''),
  switches: Object.entries(SWITCHES).map(([id, s], i) => opt('switch', id, svg('switch', '0 0 48 48', switchArt(SWITCH_COLORS[id])) + name(s.name), !i)).join(''),
  profiles: Object.entries(PROFILES).map(([id, p], i) => opt('profile', id, name(p.name) + svg('wave', '0 0 156 22', `<path d="${wavePath('linear', id)}"/>`, ` data-id="${id}"`), !i)).join(''),
  facts: Object.entries({
    Layout: `75%, ${KEYS.length} keys`, Switches: SWITCHES.linear.name, 'Key travel': `${(TRAVEL * U_MM).toFixed(1)} mm`, Stabilizers: `${KEYS.filter((k) => k.stab).length} keys`, Connection: 'USB-C', Lighting: `${MODES.length} modes, per key`,
  }).map(([k, v]) => `<dt>${k}</dt><dd${k === 'Switches' ? ' id="fact-switch"' : ''}>${v}</dd>`).join(''),
});
