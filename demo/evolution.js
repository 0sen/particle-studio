// Five figures in a row, and one set of particles that walks along it.
//
// Two sculptures share the stage. The one behind draws all five figures at once as faint dots (the row).
// The one in front holds a few thousand glyphs that form the figure at the current stop and fly to the
// next stop's figure, so the shape changes as it travels. The engine morphs between two point sets, so
// the walk is a chain of pairs: between stops 2 and 3 the front sculpture holds (2, 3), then (3, 4).
import { createSculpture } from '../src/engine/sculpture.js';
import { sampleImageFile } from '../src/samplers/image.js';
import { makePointSet } from '../src/core/pointset.js';
import { createPlaybackClock, shouldAutoplay } from './walk.js';

// height: share of the tallest figure's height. The source drawings face left, so each is mirrored.
export const STEPS = [
  { name: 'Gorilla', short: 'Gorilla', file: '1-gorilla.svg', height: 0.62,
    when: 'Living today', note: 'A cousin, not an ancestor. Our lines split roughly 8 to 10 million years ago.' },
  { name: 'Ardipithecus ramidus', short: 'Ardipithecus', file: '2-ardipithecus.svg', height: 0.72,
    when: 'About 4.4 million years ago', note: 'Walked upright on the ground and still climbed, with a grasping big toe.' },
  { name: 'Australopithecus afarensis', short: 'Australopithecus', file: '3-australopithecus.svg', height: 0.8,
    when: 'About 3.9 to 2.9 million years ago', note: 'The species of the skeleton known as Lucy. Fully upright, with a small brain.' },
  { name: 'Homo ergaster', short: 'H. ergaster', file: '4-homo-ergaster.svg', height: 0.95,
    when: 'About 1.9 to 1.4 million years ago', note: 'Tall and long-legged, with body proportions close to ours.' },
  { name: 'Homo sapiens', short: 'H. sapiens', file: '5-homo-sapiens.svg', height: 1,
    when: 'From about 300,000 years ago', note: 'Us.' },
];

// ground: the stage colour. glyphs: the walking figure's palette. row: the faint figures behind.
export const THEMES = [
  { name: 'Ember', ground: '#121010', glyphs: ['#f1e9dc', '#e0703a', '#f1e9dc', '#f1e9dc'], row: '#6a5f55' },
  { name: 'Tide', ground: '#0b1418', glyphs: ['#e6f0ee', '#35c2b1', '#e6f0ee', '#e6f0ee'], row: '#46606a' },
  { name: 'Moss', ground: '#10140f', glyphs: ['#ecefdf', '#9ccc5a', '#ecefdf', '#ecefdf'], row: '#566350' },
  { name: 'Paper', ground: '#ebe6da', glyphs: ['#1b1a17', '#c2452d', '#1b1a17', '#1b1a17'], row: '#a39b8c' },
];

// How many points the walking figure and each faint figure in the row get. A phone shows the row much
// smaller, so it takes fewer, or the glyphs would merge into solid shapes.
export const pointCounts = (mobile) => (mobile ? { walker: 1400, row: 350 } : { walker: 3200, row: 900 });
const DEPTH = 0.05; // a silhouette is flat; a little thickness lets the tilt read as a solid
const HALF_VIEW = 1.32; // half the height the camera sees at the sculpture, in sculpture units
const LIFT = -0.04; // the row sits a little below centre: the caption is above it, the rail below

const hash = (n) => { const x = Math.sin(n * 78.233) * 43758.5453; return x - Math.floor(x); };

// Where the row goes for a stage of this aspect ratio (width / height): the x of each stop, the height of
// the tallest figure, and the half-width the camera sees (to place the labels under the figures).
export function rowLayout(aspect, stops = STEPS.length) {
  const halfWidth = HALF_VIEW * Math.max(1, aspect);
  const reach = Math.min(2.3, halfWidth * 0.8); // the outer stops, left and right of centre
  const spacing = (2 * reach) / (stops - 1);
  const tall = Math.max(0.7, Math.min(1.55, spacing * 1.9));
  return { xs: Array.from({ length: stops }, (_, i) => -reach + i * spacing), tall, halfWidth };
}

// A sampled silhouette, mirrored, scaled to its share of the tallest height, standing on the row's ground
// line at x. `limit` keeps only the first points (they are evenly spread, see src/core/spacing.js).
export function place(raw, step, x, tall, limit = raw.count) {
  const src = raw.positions;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < src.length; i += 3) {
    minX = Math.min(minX, src[i]); maxX = Math.max(maxX, src[i]);
    minY = Math.min(minY, src[i + 1]); maxY = Math.max(maxY, src[i + 1]);
  }
  const scale = (tall * step.height) / (maxY - minY || 1);
  const midX = (minX + maxX) / 2;
  const n = Math.min(limit, raw.count);
  const out = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) {
    out[k * 3] = x - (src[k * 3] - midX) * scale;
    out[k * 3 + 1] = (src[k * 3 + 1] - minY) * scale - tall / 2 + LIFT;
    out[k * 3 + 2] = (hash(k + 1) - 0.5) * DEPTH;
  }
  return out;
}

if (typeof document !== 'undefined') start();

async function start() {
  const $ = (selector) => document.querySelector(selector);
  const stage = $('#stage');
  const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 768;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const last = STEPS.length - 1;
  const { walker: WALKER_POINTS, row: ROW_POINTS } = pointCounts(mobile);

  let walker = null;
  let row = null;
  try {
    // A flat silhouette turned edge-on would vanish, so the slow rotation is off; both still tilt to the pointer.
    row = createSculpture($('#row'), { count: ROW_POINTS * STEPS.length, glyphs: ['dot'], glyphSize: 0.004, idleRotation: false, colorGrouping: 0, hover: { radius: 0.05 }, fieldCount: mobile ? 60 : 140 });
    walker = createSculpture($('#walker'), { count: WALKER_POINTS, glyphs: ['triangle', 'ring'], glyphSize: 0.0055, idleRotation: false, direction: 'side', colorGrouping: 0.55, colorScale: 2.2, hover: { mode: 'repel', radius: 0.3 } });
    window.__sculpture = walker;
  } catch {
    $('#note').textContent = 'This browser cannot show the sculpture (WebGL is not available).';
    return;
  }

  let raw = [];
  let shapes = [];
  let layout = null;
  let segment = -1;
  let position = 0;

  // Theme --------------------------------------------------------------------------------------
  function applyTheme(theme) {
    walker.update({ palette: theme.glyphs, background: theme.ground });
    row.update({ palette: [theme.row], background: theme.ground });
    const light = theme.name === 'Paper';
    document.documentElement.style.setProperty('--ground', theme.ground);
    document.documentElement.style.setProperty('--ink', light ? '#1b1a17' : '#f1eee8');
    document.documentElement.style.setProperty('--soft', light ? '#5d574c' : '#a9a49b');
    document.documentElement.style.setProperty('--line', light ? '#c9c2b3' : '#2c2a28');
    document.documentElement.style.setProperty('--accent', theme.glyphs[1]);
    document.querySelector('meta[name="theme-color"]').content = theme.ground;
    for (const b of $('#themes').children) b.setAttribute('aria-pressed', String(b.dataset.theme === theme.name));
  }
  for (const theme of THEMES) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.theme = theme.name;
    b.setAttribute('aria-label', `${theme.name} colours`);
    b.title = theme.name;
    b.style.setProperty('--a', theme.ground);
    b.style.setProperty('--b', theme.glyphs[1]);
    b.addEventListener('click', () => applyTheme(theme));
    $('#themes').append(b);
  }
  applyTheme(THEMES[0]);

  // Walk ---------------------------------------------------------------------------------------
  function show(t) {
    position = Math.max(0, Math.min(last, t));
    $('#timeline').value = position;
    const nearest = Math.round(position);
    const step = STEPS[nearest];
    if ($('#name').textContent !== step.name) {
      $('#index').textContent = `${String(nearest + 1).padStart(2, '0')} / ${String(STEPS.length).padStart(2, '0')}`;
      $('#name').textContent = step.name;
      $('#when').textContent = step.when;
      $('#fact').textContent = step.note;
    }
    for (const b of $('#stops').children) b.setAttribute('aria-current', String(Number(b.dataset.step) === nearest));
    $('#rail-fill').style.width = `${(position / last) * 100}%`;
    if (!shapes.length) return;
    const next = Math.min(last - 1, Math.floor(position));
    if (next !== segment) {
      segment = next;
      walker.setSubjects(shapes[segment], shapes[segment + 1]);
    }
    walker.setProgress(position - segment);
  }

  const clock = createPlaybackClock({
    stops: STEPS.length,
    getPosition: () => position,
    setPosition: show,
    reduced,
    onState(playing) {
      $('#play').toggleAttribute('data-playing', playing);
      $('#play').setAttribute('aria-label', playing ? 'Pause' : 'Play');
    },
  });

  STEPS.forEach((step, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.step = i;
    b.innerHTML = '<i></i><span></span>';
    b.querySelector('span').textContent = step.short;
    b.setAttribute('aria-label', `${i + 1}. ${step.name}`);
    b.addEventListener('click', () => clock.goTo(i));
    $('#stops').append(b);
  });
  $('#timeline').addEventListener('input', (e) => { clock.stop(); show(Number(e.target.value)); });
  $('#play').addEventListener('click', () => clock.toggle());
  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement) return;
    if (e.key === 'ArrowRight') clock.goTo(Math.min(last, Math.round(position) + 1));
    if (e.key === 'ArrowLeft') clock.goTo(Math.max(0, Math.round(position) - 1));
  });

  // The row behind tilts with the pointer too: it hears the same pointer moves as the canvas in front.
  $('#walker').addEventListener('pointermove', (e) => $('#row').dispatchEvent(new PointerEvent('pointermove', e)));
  $('#walker').addEventListener('pointerleave', (e) => $('#row').dispatchEvent(new PointerEvent('pointerleave', e)));

  // Layout: the row is as wide as the stage allows, and the labels sit under the figures.
  function arrange() {
    if (!raw.length) return;
    layout = rowLayout(stage.clientWidth / Math.max(1, stage.clientHeight));
    shapes = STEPS.map((step, i) => makePointSet(place(raw[i], step, layout.xs[i], layout.tall), null));
    const all = new Float32Array(ROW_POINTS * 3 * STEPS.length);
    STEPS.forEach((step, i) => all.set(place(raw[i], step, layout.xs[i], layout.tall, ROW_POINTS), i * ROW_POINTS * 3));
    const figures = makePointSet(all, null);
    row.setSubjects(figures, figures);
    const reachPercent = (layout.xs[last] / layout.halfWidth) * 50;
    $('#rail').style.setProperty('--inset', `${50 - reachPercent}%`);
    segment = -1;
    show(position);
  }
  let resizeTimer = 0;
  new ResizeObserver(() => { clearTimeout(resizeTimer); resizeTimer = setTimeout(arrange, 150); }).observe(stage);

  show(0);
  try {
    // One at a time, each with a second try: five small files, and a slow file server can drop a parallel burst.
    for (const step of STEPS) {
      const load = async () => {
        const response = await fetch(`demo/evolution/${step.file}`);
        if (!response.ok) throw new Error(`Failed to load ${step.file}`);
        return sampleImageFile(new File([await response.blob()], step.file, { type: 'image/svg+xml' }), WALKER_POINTS);
      };
      raw.push(await load().catch(load));
    }
  } catch (error) {
    console.error(error);
    raw = [];
    $('#note').textContent = 'The shapes could not be loaded.';
    return;
  }
  $('#note').textContent = '';
  arrange();
  if (shouldAutoplay({ reduced })) setTimeout(() => { if (!clock.playing && position === 0) clock.play(); }, 1200);
}
