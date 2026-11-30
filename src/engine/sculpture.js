import * as THREE from 'three';
import { resolveConfig, effectiveCount, effectiveFieldCount, HOVER_MODES } from '../core/config.js';
import { buildAttributes, hexToRgb } from './attributes.js';
import { VERTEX, FRAGMENT } from './shaders.js';

// Whether WebGL is drawn on the processor rather than a GPU, going by the renderer's name.
function softwareRendered(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

// Probed once per page: the probe's context is released straight away, as browsers cap live contexts.
let webgl = null;
export function isWebGLAvailable() {
  if (webgl === null) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      webgl = !!gl;
      if (gl) {
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      }
    } catch {
      webgl = false;
    }
  }
  return webgl;
}

// options.still forces still mode on or off; left out, it follows whether the browser has a GPU (see below).
export function createSculpture(canvas, configInput = {}, options = {}) {
  if (!isWebGLAvailable()) throw new Error('WebGL unavailable');

  let config = resolveConfig(configInput);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 768;

  // No multisampling: every glyph is a quad whose edges the fragment shader already smooths.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 50);
  const group = new THREE.Group();
  scene.add(group);

  const uniforms = {
    uProgress: { value: 0 },
    uTime: { value: 0 },
    uSize: { value: config.glyphSize },
    uCount: { value: 20000 },
    uViewHeight: { value: 150 },
    uPixelRatio: { value: 1 },
    uSweepAxis: { value: 1 },
    uHoverMode: { value: 0 },
    uHoverRadius: { value: config.hover.radius },
    uHoverStrength: { value: 0 },
    uScatter: { value: 0 },
    uMotion: { value: reduced ? 0 : 1 },
    uCrossfade: { value: reduced ? 1 : 0 },
    uRayOrigin: { value: new THREE.Vector3(0, 0, 99) },
    uRayDir: { value: new THREE.Vector3(0, 0, -1) },
    uAccent: { value: new THREE.Vector3(1, 1, 1) },
  };
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT,
    transparent: true, depthWrite: false, depthTest: false,
  });

  const quad = new THREE.PlaneGeometry(2, 2);
  let mesh = null;
  let subjects = null;
  let count = 0;

  function applyConfig() {
    uniforms.uSize.value = config.glyphSize;
    uniforms.uSweepAxis.value = config.direction === 'side' ? 0 : 1;
    uniforms.uHoverMode.value = HOVER_MODES.indexOf(config.hover.mode);
    uniforms.uHoverRadius.value = config.hover.radius;
    // the colour ripple's ring takes the palette's second colour, which stands out from its neutrals
    uniforms.uAccent.value.fromArray(hexToRgb(config.palette[1] || config.palette[0]));
    canvas.style.background = config.background;
  }

  // What the particle buffers are built from, besides the subjects.
  const attributeKey = () => JSON.stringify([
    effectiveCount(config.count, { mobile }), config.glyphs, config.palette, config.useSubjectColors,
    config.colorGrouping, config.colorScale, effectiveFieldCount(config.fieldCount, { mobile }),
  ]);

  // The buffers are rebuilt at the next render, so changes made together (new subjects and a new palette,
  // say) build them once. `count` is current straight away.
  let stale = false;
  function invalidate() {
    if (!subjects) return;
    count = effectiveCount(config.count, { mobile });
    stale = true;
  }

  function rebuild() {
    stale = false;
    const at = buildAttributes(subjects[0], subjects[1], config, count, effectiveFieldCount(config.fieldCount, { mobile }));
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(quad.index);
    geometry.setAttribute('position', quad.attributes.position);
    geometry.setAttribute('uv', quad.attributes.uv);
    const inst = (array, size) => new THREE.InstancedBufferAttribute(array, size);
    geometry.setAttribute('aPosA', inst(at.posA, 3));
    geometry.setAttribute('aPosB', inst(at.posB, 3));
    geometry.setAttribute('aColA', inst(at.colA, 3));
    geometry.setAttribute('aColB', inst(at.colB, 3));
    geometry.setAttribute('aSeed', inst(at.seed, 1));
    geometry.setAttribute('aGlyph', inst(at.glyph, 1));
    geometry.setAttribute('aField', inst(at.field, 1));
    geometry.instanceCount = at.total;
    uniforms.uCount.value = count;
    if (mesh) { group.remove(mesh); mesh.geometry.dispose(); }
    mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    group.add(mesh);
  }

  function resize() {
    const w = canvas.clientWidth || 300;
    const h = canvas.clientHeight || 150;
    renderer.setSize(w, h, false);
    uniforms.uPixelRatio.value = renderer.getPixelRatio();
    uniforms.uViewHeight.value = h * renderer.getPixelRatio();
    camera.aspect = w / h;
    camera.position.set(0, 0, 4.2 / Math.min(1, camera.aspect));
    camera.updateProjectionMatrix();
  }

  // ndc: where the hover ray points; it stays at the last pointer position after the pointer leaves, so a
  // fading hover fades where it was. tilt: where the tilt heads; it returns to the centre on leave.
  const pointer = { ndc: new THREE.Vector2(0, 0), tilt: new THREE.Vector2(0, 0), target: 0, down: null };
  const raycaster = new THREE.Raycaster();
  const inverse = new THREE.Matrix4();
  let angle = 0;
  let tiltX = 0;
  let tiltY = 0;
  let last = performance.now();
  let raf = 0;
  let running = false;
  let visible = true;
  let disposed = false;

  // Still mode. A browser with no GPU (a headless or remote one, or one with hardware acceleration off)
  // draws every pixel on the processor, and a sculpture animating all the time keeps every core busy.
  // There the engine draws only while something is changing (the morph, a setting, the pointer over the
  // canvas), rests between those frames, and stops drawing when left alone, so its slow drift and
  // rotation pause. It is decided once, from the renderer's name: timing frames instead would mistake a
  // throttled background tab for a slow device.
  const still = options.still ?? softwareRendered(renderer.getContext());
  const STILL_REST_MS = 150; // the rest between frames in still mode (about 6 frames a second)
  if (still) renderer.setPixelRatio(1);
  let timer = 0; // the rest before the next animation frame is requested
  let dirty = true; // something changed since the last drawn frame
  let drawn = 0; // frames drawn by the loop

  const moving = () => dirty || pointer.target > 0 || uniforms.uHoverStrength.value > 0.01 || uniforms.uScatter.value > 0.01;

  function render() {
    if (stale) rebuild();
    group.updateMatrixWorld();
    raycaster.setFromCamera(pointer.ndc, camera);
    inverse.copy(group.matrixWorld).invert();
    uniforms.uRayOrigin.value.copy(raycaster.ray.origin).applyMatrix4(inverse);
    uniforms.uRayDir.value.copy(raycaster.ray.direction).transformDirection(inverse);
    renderer.render(scene, camera);
  }

  function frame(now) {
    raf = 0;
    if (disposed) return;
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1));
    last = now;
    if (!reduced) {
      uniforms.uTime.value += dt;
      if (config.idleRotation) angle += dt * 0.15;
      tiltX += (-pointer.tilt.y * 0.15 - tiltX) * 0.05;
      tiltY += (pointer.tilt.x * 0.25 - tiltY) * 0.05;
      group.rotation.set(tiltX, angle + tiltY, 0);
      uniforms.uHoverStrength.value += (pointer.target - uniforms.uHoverStrength.value) * 0.1;
      uniforms.uScatter.value *= Math.exp(-dt * 3.5);
    }
    render();
    drawn += 1;
    dirty = false;
    schedule();
    if (!raf && !timer) running = false;
  }

  function schedule() {
    if (raf || timer || !visible || document.hidden || disposed) return;
    if (still && !moving()) return; // nothing to draw
    if (!running) { last = performance.now(); running = true; }
    const request = () => { timer = 0; raf = requestAnimationFrame(frame); };
    if (still && drawn > 0) timer = setTimeout(request, STILL_REST_MS);
    else request();
  }

  // Something changed that the next frame must show.
  function touch() {
    dirty = true;
    schedule();
  }

  function onMove(e) {
    const r = canvas.getBoundingClientRect();
    pointer.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
    pointer.tilt.copy(pointer.ndc);
    pointer.target = 1;
    touch();
  }
  const onLeave = () => { pointer.target = 0; pointer.tilt.set(0, 0); touch(); };
  const onDown = (e) => { pointer.down = [e.clientX, e.clientY]; };
  const onCancel = () => { pointer.down = null; };
  function onUp(e) {
    if (!pointer.down) return;
    const moved = Math.hypot(e.clientX - pointer.down[0], e.clientY - pointer.down[1]);
    pointer.down = null;
    if (moved < 5 && !reduced) { uniforms.uScatter.value = 1; touch(); }
  }

  canvas.style.touchAction = 'pan-y';
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  document.addEventListener('visibilitychange', schedule);
  const resizeObserver = new ResizeObserver(() => { resize(); touch(); });
  resizeObserver.observe(canvas);
  const intersectionObserver = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    schedule();
  });
  intersectionObserver.observe(canvas);

  applyConfig();
  resize();
  schedule();

  return {
    setSubjects(a, b) { subjects = [a, b]; invalidate(); touch(); },
    setProgress(p) {
      const next = Math.max(0, Math.min(1, p));
      if (next === uniforms.uProgress.value) return;
      uniforms.uProgress.value = next;
      touch();
    },
    get progress() { return uniforms.uProgress.value; },
    get count() { return count; },
    // Whether the engine is in still mode (no GPU), and how many frames its loop has drawn.
    get load() { return { still, frames: drawn }; },
    // Only a change to what the particle buffers hold (count, glyphs, palette, subject colours) rebuilds
    // them; everything else is a uniform or the canvas background.
    update(patch = {}) {
      const before = attributeKey();
      const hover = { ...config.hover, ...(patch.hover || {}) };
      config = resolveConfig({ ...config, ...patch, hover });
      applyConfig();
      if (attributeKey() !== before) invalidate();
      touch();
    },
    snapshot() { render(); return canvas.toDataURL(); },
    coverage() {
      render();
      const gl = renderer.getContext();
      const w = gl.drawingBufferWidth;
      const h = gl.drawingBufferHeight;
      const px = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let filled = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 0) filled++;
      return filled / (w * h);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      document.removeEventListener('visibilitychange', schedule);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      if (mesh) mesh.geometry.dispose();
      quad.dispose();
      material.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
