// Five shapes in a row. The engine morphs between two point sets, so a longer sequence is played as a
// chain of pairs: on the way from shape 2 to shape 3 the sculpture holds (2, 3), then (3, 4), and so on.
// Every shape has the same number of points, so point k of one pair's end is point k of the next
// pair's start and the hand-over between pairs is seamless.
import { createSculpture } from '../src/engine/sculpture.js';
import { sampleImageFile } from '../src/samplers/image.js';
import { makePointSet } from '../src/core/pointset.js';
import { HOVER_MODES, DEFAULTS, effectiveCount } from '../src/core/config.js';
import { COLOURS, COMBINATIONS } from './wada.js';

// height: share of the tallest figure's height. flip: mirror so every figure walks to the right.
export const STEPS = [
  { name: 'Gorilla', file: '1-gorilla.svg', height: 0.6, flip: true },
  { name: 'Ardipithecus ramidus', file: '2-ardipithecus.svg', height: 0.72, flip: true },
  { name: 'Australopithecus afarensis', file: '3-australopithecus.svg', height: 0.8, flip: true },
  { name: 'Homo ergaster', file: '4-homo-ergaster.svg', height: 0.95, flip: true },
  { name: 'Homo sapiens', file: '5-homo-sapiens.svg', height: 1, flip: true },
];
const SAMPLES = 20000;
const FULL_HEIGHT = 2; // the tallest figure, in sculpture units (the view fits a sphere of radius 1)
const DEPTH = 0.07; // a silhouette is flat; a little thickness lets the tilt read as a solid
const START_COMBINATION = 232;

const $ = (selector) => document.querySelector(selector);
const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 768;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const hash = (n) => { const x = Math.sin(n * 78.233) * 43758.5453; return x - Math.floor(x); };

let sculpture = null;
let shapes = [];
let segment = -1;
let combination = START_COMBINATION;
let ground = 0;

// Stand every figure on one ground line at its relative height, centred left to right.
export function place(ps, { height, flip }) {
  const src = ps.positions;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < src.length; i += 3) {
    minX = Math.min(minX, src[i]); maxX = Math.max(maxX, src[i]);
    minY = Math.min(minY, src[i + 1]); maxY = Math.max(maxY, src[i + 1]);
  }
  const scale = (FULL_HEIGHT * height) / (maxY - minY || 1);
  const midX = (minX + maxX) / 2;
  const out = new Float32Array(src.length);
  for (let i = 0; i < src.length; i += 3) {
    out[i] = (src[i] - midX) * scale * (flip ? -1 : 1);
    out[i + 1] = (src[i + 1] - minY) * scale - FULL_HEIGHT / 2;
    out[i + 2] = (hash(i / 3 + 1) - 0.5) * DEPTH;
  }
  return makePointSet(out, null);
}

async function loadShape(step) {
  const response = await fetch(`demo/evolution/${step.file}`);
  if (!response.ok) throw new Error(`Failed to load ${step.file}`);
  const file = new File([await response.blob()], step.file, { type: 'image/svg+xml' });
  return place(await sampleImageFile(file, SAMPLES), step);
}

// Timeline ---------------------------------------------------------------------------------------

function setPosition(t) {
  if (shapes.length !== STEPS.length) return; // nothing to show until every shape has loaded
  const last = STEPS.length - 1;
  const position = Math.max(0, Math.min(last, t));
  const next = Math.min(last - 1, Math.floor(position));
  if (next !== segment) {
    segment = next;
    sculpture.setSubjects(shapes[segment], shapes[segment + 1]);
  }
  sculpture.setProgress(position - segment);
  $('#timeline').value = position;
  const nearest = Math.round(position);
  $('#timeline-out').textContent = `${(position + 1).toFixed(1)} of ${STEPS.length}`;
  $('#caption-title').textContent = STEPS[nearest].name;
  for (const b of $('#steps').children) b.setAttribute('aria-pressed', String(Number(b.dataset.step) === nearest));
}

let playing = 0;
function glide(to, msPerStep = 1900) {
  cancelAnimationFrame(playing);
  const from = Number($('#timeline').value);
  if (reduced || from === to) { setPosition(to); return; }
  const duration = msPerStep * Math.abs(to - from);
  const started = performance.now();
  const frame = (now) => {
    const t = Math.min(1, (now - started) / duration);
    const eased = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
    setPosition(from + (to - from) * eased);
    if (t < 1) playing = requestAnimationFrame(frame);
  };
  playing = requestAnimationFrame(frame);
}

// Colour -----------------------------------------------------------------------------------------

function luminance(hex) {
  const channel = (i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
const inkOn = (hex) => (luminance(hex) > 0.36 ? '#0b0b0c' : '#eeede8');

function applyColour() {
  const indices = COMBINATIONS[combination - 1];
  const hexes = indices.map((i) => COLOURS[i][1]);
  const background = hexes[ground];
  sculpture.update({ palette: hexes.filter((_, i) => i !== ground), background });
  const stage = $('#stage');
  stage.style.setProperty('--ground', background);
  stage.style.setProperty('--ink', inkOn(background));
  $('#caption-names').replaceChildren(Object.assign(document.createElement('li'), {
    textContent: `Combination ${combination}: ${indices.map((i) => COLOURS[i][0]).join(', ')}`,
  }));
  $('#grounds').replaceChildren(...hexes.map((hex, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.setProperty('--swatch', hex);
    b.setAttribute('aria-pressed', String(i === ground));
    b.setAttribute('aria-label', `${COLOURS[indices[i]][0]} as background`);
    b.title = COLOURS[indices[i]][0];
    b.addEventListener('click', () => { ground = i; applyColour(); });
    return b;
  }));
}

function chooseCombination(n) {
  combination = n;
  const tones = COMBINATIONS[n - 1].map((i) => luminance(COLOURS[i][1]));
  ground = tones.indexOf(Math.min(...tones)); // darkest colour behind, the rest on the particles
  applyColour();
}

// Controls ---------------------------------------------------------------------------------------

function slider(id, format, apply, live) {
  const input = $(`#${id}`);
  const show = () => { $(`#${id}-out`).textContent = format(Number(input.value)); };
  input.addEventListener(live ? 'input' : 'change', () => apply(Number(input.value)));
  input.addEventListener('input', show);
  show();
}

function buildControls() {
  STEPS.forEach((step, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.step = i;
    b.textContent = step.name;
    b.addEventListener('click', () => glide(i, 1100));
    $('#steps').append(b);
  });
  $('#timeline').addEventListener('input', (e) => { cancelAnimationFrame(playing); setPosition(Number(e.target.value)); });
  $('#play').addEventListener('click', () => glide(Number($('#timeline').value) >= STEPS.length - 1 ? 0 : STEPS.length - 1));

  $('#shuffle').addEventListener('click', () => {
    let n = combination;
    while (n === combination) n = 1 + Math.floor(Math.random() * COMBINATIONS.length);
    chooseCombination(n);
  });

  if (mobile) $('#count').max = 8000;
  $('#count').value = effectiveCount(DEFAULTS.count, { mobile });
  slider('count', (v) => v.toLocaleString('en'), (count) => sculpture.update({ count }), false);
  slider('size', (v) => v.toFixed(3), (glyphSize) => sculpture.update({ glyphSize }), true);

  for (const mode of HOVER_MODES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = mode;
    b.setAttribute('aria-pressed', String(mode === DEFAULTS.hover.mode));
    b.addEventListener('click', () => {
      for (const other of $('#hover').children) other.setAttribute('aria-pressed', String(other === b));
      sculpture.update({ hover: { mode } });
    });
    $('#hover').append(b);
  }
}

async function start() {
  try {
    // A flat silhouette turned edge-on would vanish, so the slow rotation is off; it still tilts to the pointer.
    sculpture = createSculpture($('#canvas'), {
      count: effectiveCount(DEFAULTS.count, { mobile }), direction: 'side', idleRotation: false, fieldCount: 220,
    });
    window.__sculpture = sculpture;
  } catch {
    $('#note').textContent = 'This browser cannot show the sculpture (WebGL is not available).';
    return;
  }
  buildControls();
  chooseCombination(START_COMBINATION);
  try {
    // One at a time, each with a second try: five small files, and a slow file server can drop a parallel burst.
    const loaded = [];
    for (const step of STEPS) loaded.push(await loadShape(step).catch(() => loadShape(step)));
    shapes = loaded;
  } catch (error) {
    console.error(error);
    $('#note').textContent = 'The shapes could not be loaded.';
    return;
  }
  $('#note').textContent = '';
  setPosition(0);
}

if (typeof document !== 'undefined') start();
