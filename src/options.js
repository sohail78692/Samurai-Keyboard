// Choices the interface and the 3D engine both need. No Three.js here, so the page itself stays light.
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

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

export const VIEWS = {
  hero: { label: 'Three-quarter', az: -13, el: 50 },
  top: { label: 'Top', az: 0, el: 89.2 },
  front: { label: 'Front', az: 0, el: 11 },
  rear: { label: 'Rear', az: 180, el: 14 },
  left: { label: 'Left', az: -90, el: 14 },
  right: { label: 'Right', az: 90, el: 14 },
  close: { label: 'Close-up', az: -14, el: 42, target: [-4.6, 1.4, -0.5], dist: 6.4 },
  under: { label: 'Underside', az: 180, el: -66 },
};

export const SWITCH_COLORS = { linear: '#c4181f', tactile: '#7d4a2c', clicky: '#1f63b8' };
