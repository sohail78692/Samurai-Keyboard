// Renderer, studio light, lacquered desk, post chain and the camera rig.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { glowUniforms } from './lighting.js';
import { FEET } from './chassis.js';
import { clamp } from './geo.js';
import { VIEWS } from './options.js';

const BG = '#1e1a1e';
export const DETAIL = 1;
const TILT = Math.atan((FEET.rear - FEET.front) / 4.4);
const D2R = Math.PI / 180;

// Highlight roll-off that leaves shadows and hue alone: lacquer keeps its detail, reds stay red.
THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `
vec3 CustomToneMapping( vec3 color ) {
  color *= toneMappingExposure;
  color = 0.42 * pow( max( color, 0.0 ) / 0.42, vec3( 1.16 ) ); // a little contrast around mid-grey
  float peak = max( color.r, max( color.g, color.b ) ), knee = 0.72;
  if ( peak < knee ) return color;
  float d = 1.0 - knee, squashed = 1.0 - d * d / ( peak + d - knee );
  color *= squashed / peak;
  float g = 1.0 - 1.0 / ( 0.02 * ( peak - squashed ) + 1.0 );
  return mix( color, vec3( squashed ), g );
}`);

// Cap stray specular peaks before the MSAA resolve; otherwise thin bevels shimmer.
THREE.ShaderChunk.opaque_fragment += '\ngl_FragColor.rgb = min( gl_FragColor.rgb, vec3( 2.4 ) );';

/** Softboxes for image-based reflections: long highlights across caps and lacquer. */
function studio() {
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.075, 0.07, 0.075), side: THREE.BackSide })));
  const card = (w, h, x, y, z, k, tint = [1, 1, 1]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(tint[0] * k, tint[1] * k, tint[2] * k), side: THREE.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
  };
  card(24, 12, -3, 18, 7, 2.3, [1, 0.965, 0.92]);
  card(28, 4, 0, 8, -19, 3.2, [0.93, 0.96, 1]);
  card(5, 16, -20, 7, 2, 2.4, [1, 0.95, 0.9]);
  card(5, 16, 20, 7, -2, 2.2, [0.92, 0.95, 1]);
  card(26, 4, 0, 5, 20, 1.5, [1, 0.93, 0.88]);
  card(26, 14, 0, -16, -4, 0.45, [1, 0.95, 0.93]);
  return s;
}

const deskShader = {
  name: 'LacquerDesk',
  uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uBg: { value: new THREE.Color(BG) }, uTexel: { value: new THREE.Vector2(1 / 800, 1 / 500) }, uMirror: { value: 1 } },
  vertexShader: `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vW;
    void main() { vUv = textureMatrix * vec4(position, 1.0); vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
  fragmentShader: `uniform vec3 color, uBg; uniform sampler2D tDiffuse, uGlow; uniform vec4 uG; uniform vec2 uTexel; uniform float uMirror; varying vec4 vUv; varying vec3 vW;
    float box(vec2 p, vec2 b) { vec2 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0); }
    void main() {
      vec2 p = vW.xz, half2 = vec2(8.1, 3.55);
      float r = length(p * vec2(0.62, 1.0));
      vec3 col = uBg + vec3(0.020, 0.0175, 0.0182) * exp(-r * r / 90.0);
      float d = box(p - vec2(0.05, 0.1), half2);
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      vec3 V = normalize(cameraPosition - vW);
      float fres = mix(0.10, 0.75, pow(1.0 - clamp(V.y, 0.0, 1.0), 2.6));
      if (uMirror > 0.5) {
        // blur grows away from the contact line
        vec2 uv = vUv.xy / vUv.w; float s = 1.5 + clamp(d, 0.0, 4.0) * 5.0; vec3 acc = vec3(0.0);
        for (int i = 0; i < 14; i++) { // golden-angle disc, turned per pixel so the blur never bands
          float a = float(i) * 2.39996 + n * 6.2832, q = sqrt((float(i) + 0.5) / 14.0);
          acc += min(texture2D(tDiffuse, uv + vec2(cos(a) * 0.7, sin(a)) * q * uTexel * s).rgb, vec3(1.2));
        }
        col += max(acc / 14.0 - uBg, 0.0) * fres * exp(-max(d, 0.0) * 0.34);
      }
      col *= 1.0 - 0.8 * exp(-max(d, 0.0) * 1.3);
      // underglow: nearest point of the case footprint, falling off across the desk
      vec2 c = clamp(p, -half2, half2);
      vec3 g = texture2D(uGlow, (c - uG.xy) / uG.zw).rgb;
      col += g * (0.17 * exp(-max(d, 0.0) * 1.9) + 0.012 * exp(-max(d, 0.0) * 0.5));
      gl_FragColor = vec4(mix(uBg, col, smoothstep(46.0, 16.0, length(p))) + (n - 0.5) * 0.0012, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

/** surface receives pointer events for the camera; screen is { W, H, dpr, calm, free }. */
export function createStage(canvas, surface, screen) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(BG);
  scene.environmentIntensity = 0.85; let envRT = null;

  // ── Start-up without stalls ───────────────────────────────────────────
  // Shaders compile in parallel, and the GPU gets its work in small steps, so the page stays fluid meanwhile.
  const gl = renderer.getContext(), nap = (ms) => new Promise((r) => setTimeout(r, ms));
  async function drained() { const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); do await nap(2); while (gl.getSyncParameter(f, gl.SYNC_STATUS) !== gl.SIGNALED); gl.deleteSync(f); }
  const compile = (list) => { const s = new THREE.Scene(), g = new THREE.PlaneGeometry(); g.deleteAttribute('normal'); s.add(...list.map((m) => new THREE.Mesh(g, m))); return renderer.compileAsync(s, new THREE.OrthographicCamera()); };
  // The reflection filter is by far the slowest shader: start it now, use it once the model is built.
  const pmrem = new THREE.PMREMGenerator(renderer); let filters = null, stand = null; const softboxes = studio();
  if (pmrem._setSize && pmrem._allocateTargets) { // internal to three, hence the check; without them it only compiles later
    pmrem._setSize(256); stand = pmrem._allocateTargets(); renderer.setRenderTarget(stand);
    const backdrop = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ name: 'PMREM.Background', side: THREE.BackSide })); softboxes.add(backdrop);
    filters = Promise.all([compile([pmrem._ggxMaterial, pmrem._blurMaterial]), renderer.compileAsync(softboxes, new THREE.PerspectiveCamera())]);
    softboxes.remove(backdrop); renderer.setRenderTarget(null);
  }

  const board = new THREE.Group(); // everything that belongs to the keyboard
  board.rotation.x = TILT; board.position.y = FEET.front * Math.cos(TILT) + 2.5 * Math.sin(TILT);
  scene.add(board); board.updateMatrixWorld(true);
  glowUniforms.uKbInv.value.copy(board.matrixWorld).invert();

  // ── Lights ────────────────────────────────────────────────────────────
  const key = new THREE.DirectionalLight('#fff1e2', 2.35);
  key.position.set(-7, 14, 6.5); key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -11, right: 11, top: 7.5, bottom: -7.5, near: 4, far: 30 });
  key.shadow.mapSize.set(3072, 2048); key.shadow.normalBias = 0.018; key.shadow.bias = -0.0004; key.shadow.radius = 3.2;
  const under = new THREE.DirectionalLight('#fff0e6', 0); under.position.set(4, -12, -7); // on only while the camera is below the desk
  scene.add(key, under);

  // ── Desk ──────────────────────────────────────────────────────────────
  const desk = new Reflector(new THREE.CircleGeometry(60, 64), { textureWidth: 900, textureHeight: 560, clipBias: 0.002, multisample: 0, shader: deskShader, color: 0xffffff });
  desk.rotation.x = -Math.PI / 2; desk.name = 'desk';
  Object.assign(desk.material.uniforms, { uGlow: glowUniforms.uGlow, uG: glowUniforms.uG });
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(40, 26), new THREE.ShadowMaterial({ opacity: 0.5 }));
  shade.rotation.x = -Math.PI / 2; shade.position.y = 0.002; shade.receiveShadow = true; shade.renderOrder = 1;
  scene.add(desk, shade);

  // ── Camera ────────────────────────────────────────────────────────────
  const camera = new THREE.PerspectiveCamera(28, 1, 0.08, 140);
  camera.layers.enable(DETAIL); // small parts the desk mirror can skip
  const controls = new OrbitControls(camera, surface);
  Object.assign(controls, { enableDamping: true, dampingFactor: 0.085, rotateSpeed: 0.62, zoomSpeed: 0.85, panSpeed: 0.8, zoomToCursor: true, minDistance: 2.1, maxDistance: 80, minPolarAngle: 0.01, maxPolarAngle: Math.PI - 0.08 });
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN };
  controls.listenToKeyEvents = () => {};

  // Boxes the camera may not enter (board space): case + caps, ornament, knob, cord
  const solids = [
    [[-8.85, -0.5, -4.2], [8.85, 2.25, 4.35]], [[-9.0, 0, -5.4], [-6.0, 3.35, -1.5]], [[6.1, 0, -4.3], [8.75, 2.7, -1.7]], [[-9.9, -0.6, -4.2], [-8.0, 1.5, 4.2]],
  ].map(([a, b]) => new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b)));
  const MARGIN = 0.28, inv = board.matrixWorld.clone().invert(), p = new THREE.Vector3(), dir = new THREE.Vector3();
  const blocked = (v) => { p.copy(v).applyMatrix4(inv); return solids.some((b) => b.distanceToPoint(p) < MARGIN); };
  function keepOutside() {
    // the look-at point stays on the product so the push-out direction is always valid
    controls.target.set(clamp(controls.target.x, -8.6, 8.4), clamp(controls.target.y, 0, 1.9), clamp(controls.target.z, -4.2, 4.2));
    if (!blocked(camera.position)) return;
    dir.subVectors(camera.position, controls.target);
    if (dir.lengthSq() < 1e-4) dir.set(0, 1, 0.4);
    dir.normalize();
    for (let i = 0; i < 80 && blocked(camera.position); i++) camera.position.addScaledVector(dir, 0.12);
    camera.lookAt(controls.target);
  }

  const free = { x: 0, y: 0, w: 1, h: 1 }; let W = 1, H = 1, dpr = 1, hidden = false;
  const bounds = new THREE.Box3(new THREE.Vector3(-9.35, 0, -4.7), new THREE.Vector3(8.6, 2.2, 4.1));
  /** Distance and centre that frame the board inside the unobstructed part of the window. */
  function frameFor(v) {
    const az = v.az * D2R, el = v.el * D2R;
    const back = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    if (v.dist) return { back, target: new THREE.Vector3(...v.target), dist: v.dist * Math.max(1, (free.h / free.w) * 1.5) };
    const right = new THREE.Vector3(Math.cos(az), 0, -Math.sin(az)), up = new THREE.Vector3().crossVectors(back, right);
    const tv = Math.tan((camera.fov * D2R) / 2) * (free.h / H), th = Math.tan((camera.fov * D2R) / 2) * (free.w / H);
    const target = bounds.getCenter(new THREE.Vector3()); let dist = 0;
    for (let k = 0; k < 3; k++) { // recentre on the projected silhouette, then refit
      dist = 0; let l = 9, r = -9, t = -9, b = 9; const pts = [];
      for (let i = 0; i < 8; i++) {
        const c = new THREE.Vector3(i & 1 ? bounds.max.x : bounds.min.x, i & 2 ? bounds.max.y : bounds.min.y, i & 4 ? bounds.max.z : bounds.min.z).sub(target);
        const x = c.dot(right), y = c.dot(up), f = c.dot(back); pts.push([x, y, f]); dist = Math.max(dist, f + Math.max(Math.abs(x) / th, Math.abs(y) / tv));
      }
      for (const [x, y, f] of pts) { const s = 1 / (dist - f); l = Math.min(l, x * s); r = Math.max(r, x * s); b = Math.min(b, y * s); t = Math.max(t, y * s); }
      target.addScaledVector(right, ((l + r) / 2) * dist).addScaledVector(up, ((b + t) / 2) * dist);
    }
    return { back, target, dist: dist * 1.05 };
  }

  let tween = null, current = 'hero';
  const sph = new THREE.Spherical();
  function goTo(name, instant = false) {
    current = name;
    { // drop leftover drag inertia, otherwise it nudges the camera once the move ends
      const at = camera.position.clone(), look = controls.target.clone(); controls.enableDamping = false; controls.update(); controls.enableDamping = true;
      camera.position.copy(at); controls.target.copy(look); camera.lookAt(look);
    }
    const f = frameFor(VIEWS[name]);
    const to = new THREE.Spherical().setFromVector3(f.back.clone().multiplyScalar(f.dist));
    to.phi = clamp(to.phi, 0.012, Math.PI - 0.09);
    if (Math.abs(VIEWS[name].az) < 1 && to.phi < 0.05) to.theta = 0;
    if (instant || screen.calm) { controls.target.copy(f.target); camera.position.setFromSpherical(to).add(f.target); camera.lookAt(f.target); controls.update(); tween = null; return; }
    sph.setFromVector3(camera.position.clone().sub(controls.target));
    let dth = (to.theta - sph.theta) % (2 * Math.PI); if (dth > Math.PI) dth -= 2 * Math.PI; if (dth < -Math.PI) dth += 2 * Math.PI;
    tween = { t: 0, dur: 0.95 + Math.min(0.5, Math.abs(dth) * 0.16), from: { theta: sph.theta, phi: sph.phi, r: sph.radius, target: controls.target.clone() }, dth, to, target: f.target };
  }
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  function stepCamera(dt) {
    under.intensity = 2.2 * clamp(-camera.position.y / 2, 0, 1);
    if (tween) {
      tween.t = Math.min(1, tween.t + dt / tween.dur); const e = ease(tween.t), { from, to } = tween;
      controls.target.lerpVectors(from.target, tween.target, e);
      // pull back slightly mid-move so long swings clear the ornament
      const arc = 1 + 0.16 * Math.sin(Math.PI * e) * Math.min(1, Math.abs(tween.dth) / 1.5);
      camera.position.setFromSphericalCoords((from.r + (to.radius - from.r) * e) * arc, from.phi + (to.phi - from.phi) * e, from.theta + tween.dth * e).add(controls.target);
      camera.lookAt(controls.target); keepOutside();
      if (tween.t >= 1) { tween = null; controls.update(); }
      return true;
    }
    controls.update(dt);
    if (!changed) return false; // wheel events move the camera between frames, so listen rather than poll
    changed = false; keepOutside();
    return true;
  }
  let changed = false;
  controls.addEventListener('change', () => { changed = true; });
  controls.addEventListener('start', () => { tween = null; });
  surface.addEventListener('wheel', () => { tween = null; });

  // ── Post ──────────────────────────────────────────────────────────────
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.5, 1.0);
  // Bloom keys on saturated light sources; plain white highlights stay crisp.
  bloom.materialHighPassFilter.fragmentShader = `uniform sampler2D tDiffuse; varying vec2 vUv;
    void main() { vec3 c = min(texture2D(tDiffuse, vUv).rgb, vec3(3.0)); float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
      gl_FragColor = vec4(c * smoothstep(1.15, 2.1, hi * mix(0.2, 1.0, pow((hi - lo) / max(hi, 1e-4), 6.0))), 1.0); }`;
  composer.addPass(new RenderPass(scene, camera)); composer.addPass(bloom); composer.addPass(new OutputPass());

  let quality = 1;
  function resize(s) {
    if (s) { Object.assign(screen, s); Object.assign(free, s.free); ({ W, H, dpr } = s); surface.clientWidth = W; surface.clientHeight = H; }
    const pr = clamp(Math.min(dpr, 2) * quality, 0.6, 2);
    renderer.setPixelRatio(pr); renderer.setSize(W, H, false);
    composer.setPixelRatio(pr); composer.setSize(W, H);
    bloom.setSize((W * pr) / 2, (H * pr) / 2);
    const mw = Math.round(W * 0.6), mh = Math.round(H * 0.6);
    desk.getRenderTarget().setSize(mw, mh); desk.material.uniforms.uTexel.value.set(1 / mw, 1 / mh);
    camera.aspect = W / H;
    camera.setViewOffset(W, H, W / 2 - (free.x + free.w / 2), H / 2 - (free.y + free.h / 2), W, H);
    camera.updateProjectionMatrix();
  }

  // Hold a smooth frame rate: ease resolution down when the GPU falls behind (dropping the
  // desk mirror before going any softer than 85%), and restore it once there is headroom.
  const mirror = desk.onBeforeRender;
  let acc = 0, n = 0, raises = 0;
  function setMirror(v) { desk.material.uniforms.uMirror.value = v ? 1 : 0; desk.onBeforeRender = v ? mirror : () => {}; }
  function adapt(ms) {
    if (hidden || ms > 120) { acc = n = 0; return false; } // hitches are not a trend
    acc += ms; if (++n < 90) return false;
    const avg = acc / n, mirrored = desk.material.uniforms.uMirror.value > 0; acc = n = 0;
    if (avg > 24) {
      if (quality > 0.85) { quality = 0.85; resize(); } else if (mirrored) setMirror(false); else if (quality > 0.72) { quality = 0.72; resize(); } else return false;
      return true;
    }
    if (avg < 17.5 && raises < 3 && (quality < 1 || !mirrored)) { raises++; if (quality < 0.85) { quality = 0.85; resize(); } else if (!mirrored) setMirror(true); else { quality = 1; resize(); } return true; }
    return false;
  }

  async function warmUp() {
    // Materials only need an environment of the right size to compile, so they need not wait for the real one.
    const light = () => { envRT = pmrem.fromScene(softboxes, 0.035); scene.environment = envRT.texture; softboxes.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); };
    if (stand) scene.environment = stand.texture; else light();
    renderer.setRenderTarget(composer.renderTarget1);
    const post = compile([bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, bloom.blendMaterial]);
    const all = renderer.compileAsync(scene, camera); renderer.setRenderTarget(null);
    await filters; if (stand) { light(); await drained(); }
    await Promise.all([all, post]);
    const meshes = [], maps = new Set(); scene.traverse((o) => { if (o.isMesh && o.visible) { meshes.push(o); for (const k of ['map', 'bumpMap']) if (o.material[k]) maps.add(o.material[k]); } });
    for (const t of maps) { renderer.initTexture(t); await drained(); }
    // First draws, one material at a time, into a thumbnail nobody sees.
    const tiny = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 }), batches = Map.groupBy ? Map.groupBy(meshes, (m) => m.material) : new Map([[null, meshes]]);
    for (const m of meshes) m.visible = false;
    renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(tiny);
    for (const list of batches.values()) { for (const m of list) m.visible = true; renderer.setRenderTarget(tiny); renderer.render(scene, camera); for (const m of list) m.visible = false; await drained(); }
    for (const m of meshes) m.visible = true;
    renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(tiny); renderer.render(scene, camera); await drained();
    renderer.setRenderTarget(null); tiny.dispose(); stand?.dispose(); pmrem.dispose();
  }

  resize(screen);

  function dispose() { controls.dispose(); composer.dispose(); bloom.dispose(); desk.dispose(); envRT?.dispose(); scene.traverse((o) => { o.geometry?.dispose(); [].concat(o.material ?? []).forEach((m) => { m.map?.dispose(); m.dispose(); }); }); renderer.dispose(); }

  return { renderer, scene, board, camera, controls, composer, resize, setHidden(v) { hidden = v; }, goTo, stepCamera, adapt, warmUp, blocked, dispose, get view() { return current; }, get quality() { return quality; }, get moving() { return !!tween; } };
}
