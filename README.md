# Samurai Keyboard

An interactive 3D mechanical keyboard you can type on, built with Three.js. Click the keys or use your own keyboard: each one moves, lights up and makes a sound.

**Try it: [samurai3dkeyboard.pages.dev](https://samurai3dkeyboard.pages.dev)**

Every mesh, painted texture and key sound is generated in code. There are no imported 3D models, image textures or audio samples.

[![Preview: the keyboard turns from wireframe to solid, is typed on, and cycles through its lighting modes](docs/preview.webp)](https://samurai3dkeyboard.pages.dev)

![The Samurai keyboard with cream and black keycaps, red underglow and a samurai mask](docs/hero.jpg)

## Features

- **A complete 75% keyboard:** 78 sculpted keys, switches, stabilizers, a volume knob, USB-C port, underside, and a horned samurai mask with a braided cord and tassel.
- **Real typing:** clicked keys and your physical keyboard edit the same text field, with live words per minute, character and word counts.
- **Eight lighting modes:** Samurai red, static color, rainbow wave, reactive typing, breathing, color cycle, ripple and cherry blossom.
- **Synthesized sound:** linear, tactile and clicky switches, each with four sound profiles (Thock, Clack, Creamy, Hollow) drawn as their real waveforms.
- **Free camera:** eight preset views plus rotate, zoom and pan. The camera cannot pass through the keyboard.
- **Lift keycaps:** raise the caps to see the switches underneath.
- **Fullscreen:** hides the settings so only the keyboard and your text remain.

| | |
| --- | --- |
| ![Typing panel, live stats and settings](docs/interface.jpg) | ![Rainbow wave lighting](docs/rainbow.jpg) |
| ![Close-up of the painted S key](docs/close-up.jpg) | ![Keycaps lifted to show the switches](docs/switches.jpg) |
| ![Top view](docs/top.jpg) | ![Underside with the samurai crest and maker's name](docs/underside.jpg) |

## Getting started

You need [Node.js](https://nodejs.org) 22.12 or newer and a desktop browser with WebGL 2.

```bash
git clone https://github.com/sohail78692/Samurai-Keyboard.git
cd Samurai-Keyboard
npm install
npm run dev
```

Open http://localhost:5173. The controls appear at once; the keyboard follows after a few seconds while the graphics compile.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the development server on port 5173 |
| `npm run build` | Builds the static site into `dist/` |
| `npm run preview` | Serves the built site locally |
| `npm test` | Runs the layout and sound synthesis tests |

The build uses relative paths, so `dist/` can be hosted from any folder on a static web server. The live site runs on Cloudflare Pages, which rebuilds it on every push to `main`.

## Controls

### Mouse

| Action | Result |
| --- | --- |
| Click a key | Types it. Hold to repeat |
| Click Shift, Ctrl, Alt or Fn | Stays down for the next keystroke |
| Drag | Rotates the camera |
| Scroll | Zooms toward the pointer |
| Right-drag | Pans |
| Double-click away from the keys | Resets the camera |
| Drag or scroll the knob | Changes the volume |
| Click the knob | Mutes or unmutes |

### Fn shortcuts

Click **Fn** on the 3D keyboard, then press or click:

| Key | Result |
| --- | --- |
| F1 to F8 | Lighting mode |
| F9 | Mute |
| F10, F11 | Volume |
| F12 | Lift or lower the keycaps |
| Up, Down | Brightness |

Tab types a tab in the text field. Press Esc first to move through the page controls with Tab.

## How it works

- **Geometry:** keycaps, case and ornaments are lofted and beveled from 2D outlines in JavaScript.
- **Artwork:** blossoms, pagodas, ink strokes and key legends are painted onto canvases when the page loads.
- **Lighting:** the RGB engine writes a small light map that the caps, plate, case and desk all sample, so key light spills onto nearby surfaces.
- **Sound:** each keystroke is modeled from decaying resonances and noise, then played through the Web Audio API.
- **Performance:** the 3D engine runs in a web worker, so the page stays responsive while the keyboard is built. Shaders compile in parallel, rendering pauses when nothing is moving, and quality adapts if the frame rate drops. Browsers without WebGL in workers run the same engine on the page.

### Project structure

| Path | Contents |
| --- | --- |
| `src/layout.js` | Key positions and sizes, case outline |
| `src/geo.js` | Shared geometry builders |
| `src/keycaps.js` | Caps, legends, switches, stabilizers, LEDs |
| `src/chassis.js` | Case, plate, panels, light strips, USB-C, underside |
| `src/ornament.js` | Helmet, mask, cord, tassel |
| `src/knob.js` | Volume knob |
| `src/art.js` | Painted artwork and the legend atlas |
| `src/lighting.js` | Lighting modes and shader hooks |
| `src/dsp.js`, `src/audio.js` | Sound synthesis and playback |
| `src/keyboard.js` | Held keys, modifiers, Caps Lock |
| `src/motion.js` | Key movement physics |
| `src/typing.js` | Text field, cursor and statistics |
| `src/stage.js` | Renderer, lights, desk, camera, post-processing |
| `src/engine.js`, `src/engine.worker.js` | 3D engine: builds, draws and handles the pointer, in a worker |
| `src/options.js`, `src/markup.js` | Shared settings; option lists written into the page at build time |
| `src/analytics.js` | Google Analytics, on the live site only |
| `src/main.js` | Typing, settings and interface wiring |
| `tests/` | Layout and sound tests |

## Credits

Made by Sohail Akhtar.

Built with [Three.js](https://threejs.org) and [Vite](https://vite.dev). The key legends and controls use [Figtree](https://github.com/erikdkennedy/figtree), headings and typed text use Zen Antique, and the 侍 character uses a small subset of Yuji Boku. All three fonts are under the SIL Open Font License; the Yuji Boku licence is in [src/assets](src/assets/yuji-boku-LICENSE.txt).
