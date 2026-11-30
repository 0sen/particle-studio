// Demo page: one sculpture, a handful of sliders, and Sanzo Wada's colour combinations as palettes.
import { createSculpture } from '../src/engine/sculpture.js';
import { decodePts } from '../src/core/pts.js';
import { GLYPHS, HOVER_MODES, DEFAULTS, effectiveCount, effectiveFieldCount } from '../src/core/config.js';
import { glyphIcon } from '../src/studio/icons.js';
import { COLOURS, COMBINATIONS } from './wada.js';
import { createPlayback, shouldAutoplay } from '../src/studio/playback.js';

const $ = (selector) => document.querySelector(selector);
const DARK = DEFAULTS.background;
const START_COMBINATION = 232;
const START_FIELD = 260;
// What the page opens on; it is listed first, ahead of the library pairs.
const START_PAIR = { id: 'globe-brain', a: 'globe', b: 'brain', direction: 'side' };
const mobile = matchMedia('(pointer: coarse)').matches || innerWidth < 768;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const state = {
  pair: null,
  combination: START_COMBINATION,
  ground: 'dark', // 'dark', or the position of the background colour within the combination
  glyphs: [...DEFAULTS.glyphs],
};

let sculpture = null;
let manifest = null;
let loadToken = 0;

const hexesOf = (n) => COMBINATIONS[n - 1].map((i) => COLOURS[i][1]);
const namesOf = (n) => COMBINATIONS[n - 1].map((i) => COLOURS[i][0]);

// Relative luminance, to pick readable text over any swatch.
function luminance(hex) {
  const channel = (i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}
const inkOn = (hex) => (luminance(hex) > 0.36 ? '#0b0b0c' : '#eeede8');

function button(label, pressed) {
  const b = document.createElement('button');
  b.type = 'button';
  b.setAttribute('aria-pressed', String(pressed));
  if (label) b.textContent = label;
  return b;
}

function press(container, match) {
  for (const b of container.children) b.setAttribute('aria-pressed', String(match(b)));
}

// Colour ---------------------------------------------------------------------------------------

function applyColour() {
  const hexes = hexesOf(state.combination);
  const names = namesOf(state.combination);
  if (state.ground !== 'dark' && state.ground >= hexes.length) state.ground = 'dark';
  const background = state.ground === 'dark' ? DARK : hexes[state.ground];
  const palette = state.ground === 'dark' ? hexes : hexes.filter((_, i) => i !== state.ground);

  if (sculpture) sculpture.update({ palette, background });
  const stage = $('#stage');
  stage.style.setProperty('--ground', background);
  stage.style.setProperty('--ink', inkOn(background));

  $('#caption-title').textContent = `Combination ${state.combination}`;
  $('#caption-names').replaceChildren(...hexes.map((hex, i) => {
    const li = document.createElement('li');
    const chip = document.createElement('i');
    chip.style.background = hex;
    li.append(chip, `${names[i]} ${hex}`);
    return li;
  }));

  const grounds = $('#grounds');
  const dark = button('Dark', state.ground === 'dark');
  dark.style.setProperty('--swatch', DARK);
  dark.style.setProperty('--swatch-ink', inkOn(DARK));
  dark.addEventListener('click', () => { state.ground = 'dark'; applyColour(); });
  grounds.replaceChildren(dark, ...hexes.map((hex, i) => {
    const b = button('', state.ground === i);
    b.style.setProperty('--swatch', hex);
    b.setAttribute('aria-label', `${names[i]} as background`);
    b.title = names[i];
    b.addEventListener('click', () => { state.ground = i; applyColour(); });
    return b;
  }));

  press($('#combos'), (b) => Number(b.dataset.n) === state.combination);
}

function chooseCombination(n, reveal = false) {
  state.combination = n;
  applyColour();
  if (reveal) {
    const chosen = $(`#combos [data-n="${n}"]`);
    // Scroll the list only (scrollIntoView would also move the page on narrow screens).
    if (chosen) {
      const box = $('#combos');
      box.scrollTop += chosen.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight / 2 + 15;
    }
  }
}

function buildCombinations() {
  const box = $('#combos');
  COMBINATIONS.forEach((indices, i) => {
    const n = i + 1;
    const b = button('', false);
    b.dataset.n = n;
    b.dataset.size = indices.length;
    b.setAttribute('aria-label', `Combination ${n}: ${namesOf(n).join(', ')}`);
    b.title = `Combination ${n}`;
    for (const index of indices) {
      const chip = document.createElement('span');
      chip.style.background = COLOURS[index][1];
      b.append(chip);
    }
    box.append(b);
  });
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (b) chooseCombination(Number(b.dataset.n));
  });

  $('#sizes').addEventListener('click', (e) => {
    const chosen = e.target.closest('button');
    if (!chosen) return;
    press($('#sizes'), (b) => b === chosen);
    const size = chosen.dataset.size;
    for (const b of box.children) b.hidden = size !== '0' && b.dataset.size !== size;
  });

  $('#shuffle').addEventListener('click', () => {
    const shown = [...box.children].filter((b) => !b.hidden && Number(b.dataset.n) !== state.combination);
    if (shown.length) chooseCombination(Number(shown[Math.floor(Math.random() * shown.length)].dataset.n), true);
  });
}

// Shape ----------------------------------------------------------------------------------------

async function loadPts(name) {
  const response = await fetch(`library/${name}.pts`);
  if (!response.ok) throw new Error(`Failed to load ${name}`);
  return decodePts(new Uint8Array(await response.arrayBuffer()));
}

function showCredits() {
  const box = $('#model-credits');
  box.replaceChildren();
  const link = (href, text) => Object.assign(document.createElement('a'), { href, textContent: text, target: '_blank', rel: 'noopener' });
  for (const credit of manifest.credits || []) {
    if (credit.subject !== state.pair.a && credit.subject !== state.pair.b) continue;
    const line = document.createElement('p');
    line.append(
      link(credit.source, credit.title), ' by ', link(credit.authorUrl, credit.author), ', ',
      link(credit.licenceUrl, credit.licence), `. ${credit.changes}`,
    );
    box.append(line);
  }
}

async function choosePair(pair) {
  const token = ++loadToken;
  state.pair = pair;
  showCredits();
  try {
    const [a, b] = await Promise.all([loadPts(pair.a), loadPts(pair.b)]);
    if (token !== loadToken) return;
    sculpture.update({ direction: pair.direction });
    sculpture.setSubjects(a, b);
    $('#note').textContent = '';
  } catch (error) {
    if (token !== loadToken) return;
    console.error(error);
    $('#note').textContent = 'This shape could not be loaded.';
  }
}

function setProgress(value) {
  $('#progress').value = value;
  $('#progress-out').textContent = `${Math.round(value * 100)}%`;
  if (sculpture) sculpture.setProgress(value);
}

const playback = createPlayback({
  getProgress: () => Number($('#progress').value),
  setProgress,
  getDuration: () => Number($('#duration').value) * 1000,
  reduced,
  onState(playing) { $('#play').textContent = playing ? 'Pause' : 'Play'; },
});

// Controls -------------------------------------------------------------------------------------

function slider(id, format, apply, { live = true } = {}) {
  const input = $(`#${id}`);
  const out = $(`#${id}-out`);
  const show = () => { out.textContent = format(Number(input.value)); };
  input.addEventListener('input', () => { show(); if (live) apply(Number(input.value)); });
  if (!live) input.addEventListener('change', () => apply(Number(input.value)));
  show();
}

function buildControls() {
  const pairs = [START_PAIR, ...manifest.pairs];
  const select = $('#pair');
  for (const pair of pairs) {
    select.append(Object.assign(document.createElement('option'), { value: pair.id, textContent: `${pair.a} → ${pair.b}` }));
  }
  select.addEventListener('change', () => choosePair(pairs.find((p) => p.id === select.value)));

  $('#progress').addEventListener('input', (e) => { playback.stop(); setProgress(Number(e.target.value)); });
  $('#play').addEventListener('click', () => playback.toggle());
  setProgress(0);
  slider('duration', (v) => `${v.toFixed(1)} s`, () => {});

  if (mobile) $('#count').max = 8000;
  $('#count').value = effectiveCount(DEFAULTS.count, { mobile });
  // Rebuilding tens of thousands of particles on every pixel of drag would stutter, so count applies on release.
  slider('count', (v) => v.toLocaleString('en'), (count) => sculpture.update({ count }), { live: false });
  slider('size', (v) => v.toFixed(3), (glyphSize) => sculpture.update({ glyphSize }));
  slider('radius', (v) => v.toFixed(2), (radius) => sculpture.update({ hover: { radius } }));
  // These rebuild the particles, so like the count they apply on release.
  slider('grouping', (v) => `${Math.round(v * 100)}%`, (colorGrouping) => sculpture.update({ colorGrouping }), { live: false });
  slider('bands', (v) => v.toFixed(1), (colorScale) => sculpture.update({ colorScale }), { live: false });
  if (mobile) $('#backdrop').max = effectiveFieldCount(2000, { mobile });
  $('#backdrop').value = effectiveFieldCount(START_FIELD, { mobile });
  slider('backdrop', (v) => String(v), (fieldCount) => sculpture.update({ fieldCount }), { live: false });

  const glyphs = $('#glyphs');
  for (const name of GLYPHS) {
    const b = button('', state.glyphs.includes(name));
    b.setAttribute('aria-label', name);
    b.title = name;
    b.append(glyphIcon(name));
    b.addEventListener('click', () => {
      const on = state.glyphs.includes(name);
      if (on && state.glyphs.length === 1) return; // at least one glyph stays
      state.glyphs = on ? state.glyphs.filter((g) => g !== name) : [...state.glyphs, name];
      b.setAttribute('aria-pressed', String(!on));
      sculpture.update({ glyphs: state.glyphs });
    });
    glyphs.append(b);
  }

  const hover = $('#hover');
  for (const mode of HOVER_MODES) {
    const b = button(mode, mode === DEFAULTS.hover.mode);
    b.addEventListener('click', () => {
      press(hover, (other) => other === b);
      sculpture.update({ hover: { mode } });
    });
    hover.append(b);
  }

  $('#rotate').addEventListener('change', (e) => sculpture.update({ idleRotation: e.target.checked }));
}

async function start() {
  buildCombinations();
  try {
    sculpture = createSculpture($('#canvas'), { count: effectiveCount(DEFAULTS.count, { mobile }), fieldCount: START_FIELD });
    window.__sculpture = sculpture;
  } catch {
    applyColour();
    $('#note').textContent = 'This browser cannot show the sculpture (WebGL is not available).';
    return;
  }
  try {
    const response = await fetch('library/manifest.json');
    if (!response.ok) throw new Error(`manifest ${response.status}`);
    manifest = await response.json();
  } catch (error) {
    console.error(error);
    applyColour();
    $('#note').textContent = 'The library could not be loaded.';
    return;
  }
  buildControls();
  // Open on the combination's darkest colour as the background.
  const tones = hexesOf(state.combination).map(luminance);
  state.ground = tones.indexOf(Math.min(...tones));
  chooseCombination(state.combination, true);
  await choosePair(START_PAIR);
  if (shouldAutoplay({ reduced })) setTimeout(() => { if (!playback.playing && Number($('#progress').value) === 0) playback.play(); }, 900);
}

start();
