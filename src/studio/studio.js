import { createSculpture } from '../engine/sculpture.js';
import { decodePts } from '../core/pts.js';
import { resolveConfig, GLYPHS, HOVER_MODES } from '../core/config.js';
import { validateUpload } from '../samplers/upload.js';
import { sampleImageFile } from '../samplers/image.js';
import { sampleModelFile } from '../samplers/model.js';
import { initExport, creditsFor } from './export.js';
import { glyphIcon, paletteStrip, shapeThumb } from './icons.js';
import { createPlayback, shouldAutoplay } from './playback.js';

const $ = (selector) => document.querySelector(selector);
const UPLOAD_COUNT = 60000;
// Messages the samplers and validator produce for the user; shown unchanged.
const USER_ERRORS = /^(No shape found in this (image|3D file)\.|Unsupported file\.|Image is too large\.|3D file is too large\.|This (image|3D file) could not be read\.|This 3D file uses compression)/;
const GENERIC_ERROR = 'Something went wrong with this file. Try a different one.';
const WEBGL_ERROR = 'This browser cannot show the preview (WebGL is not available).';
const LIBRARY_ERROR = 'The library could not be loaded.';
const PAIR_ERROR = 'Could not load this pair. Check your connection and try again.';
const SUBJECT_ERROR = 'Could not load this subject. Check your connection and try again.';
const HOVER_LABELS = { repel: 'Repel', magnet: 'Magnet', swirl: 'Swirl', ripple: 'Colour ripple', spin: 'Spin and grow' };
const PALETTES = {
  Ember: ['#ff7a59', '#ffb86b', '#f4f1ea', '#ff5d73'],
  Lagoon: ['#3ddbd9', '#4cc9f0', '#f4f1ea', '#7c9cff'],
  Meadow: ['#9be564', '#2fbf71', '#f4f1ea', '#f9c74f'],
  Mono: ['#f4f1ea', '#c9c5bb', '#8d8a83', '#ffffff'],
};
const SLOTS = ['a', 'b'];
// What the studio opens on. It is not one of the library pairs, so it keeps the default colours.
const START = { a: 'globe', b: 'brain' };
const BAND_FLIP = 6.4; // the Colour band size slider runs the other way to colorScale (0.4 to 6): bigger is wider
const AUTOPLAY_DELAY = 900; // ms the first shape is shown before the morph plays by itself, there and back, once
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

// subjects: the library subject name held by each slot, or null once that slot holds an upload.
// credits: the manifest's credit entries.
export const state = { config: resolveConfig(), a: null, b: null, labels: ['', ''], subjects: [null, null], credits: [] };

let sculpture = null;
let pairList = [];
let exportPanel = null;
// Per slot: how many loads have started, and the highest one that has landed. A finished load
// lands unless a later-started load has already landed in that slot, so the newest start wins,
// and a load that fails never discards anything.
const started = [0, 0];
const landed = [0, 0];
// The message in #error belongs to the slots whose action produced it (none for a page-wide message).
// It is cleared when the user starts a new action in one of those slots, or when a load in one of them
// lands that was started after the message was shown. `clock` orders action starts and messages.
let clock = 0;
const shown = { owners: [], at: 0 };

function showError(message, owners) {
  $('#error').textContent = message;
  shown.owners = owners;
  shown.at = ++clock;
}

function clearError(slots, startedAt = Infinity) {
  if (startedAt > shown.at && shown.owners.some((i) => slots.includes(i))) {
    $('#error').textContent = '';
    shown.owners = [];
  }
}

// The user starts something in these slots: their message goes, and the start is stamped.
function begin(slots) {
  clearError(slots);
  return ++clock;
}

// The settings reach the preview at most once per animation frame: a dragged slider sends input events
// faster than that. flushSettings() sends any that are waiting straight away.
let settingsWaiting = false;

function flushSettings() {
  if (!settingsWaiting) return;
  settingsWaiting = false;
  if (sculpture) sculpture.update(state.config);
  showStatus();
}

function set(patch) {
  const hover = { ...state.config.hover, ...(patch.hover || {}) };
  state.config = resolveConfig({ ...state.config, ...patch, hover });
  if (!settingsWaiting) {
    settingsWaiting = true;
    requestAnimationFrame(flushSettings);
  }
  syncControls();
}

// Moves the morph and the Preview slider together. The slider's own listener does the work, so a
// position set from code and one dragged by hand take the same path; `moving` tells them apart.
let moving = false;
function moveTo(p) {
  const slider = $('#progress');
  slider.value = p;
  moving = true;
  slider.dispatchEvent(new Event('input'));
  moving = false;
}

const playback = createPlayback({
  getProgress: () => (sculpture ? sculpture.progress : 0),
  setProgress: moveTo,
  getDuration: () => state.config.transitionSeconds * 1000,
  reduced,
  onState(playing) {
    const button = $('#play');
    button.toggleAttribute('data-playing', playing);
    button.setAttribute('aria-label', playing ? 'Pause transition' : 'Play transition');
  },
});

// The two shape buttons show which shape the morph is nearer to.
function showPosition(p) {
  $('#show-a').setAttribute('aria-pressed', String(p < 0.5));
  $('#show-b').setAttribute('aria-pressed', String(p >= 0.5));
}

function showStatus() {
  if (!sculpture || !state.a || !state.b) return;
  $('#show-a span').textContent = state.labels[0];
  $('#show-b span').textContent = state.labels[1];
  $('#show-a').title = `Show ${state.labels[0]}`;
  $('#show-b').title = `Show ${state.labels[1]}`;
  $('#transport').hidden = false;
  $('#status').textContent = `${state.labels[0]} → ${state.labels[1]} · ${sculpture.count.toLocaleString('en')} particles`;
}

function showCredits() {
  const box = $('#credits');
  box.replaceChildren();
  const link = (href, text) => {
    const a = document.createElement('a');
    a.href = href;
    a.textContent = text;
    a.rel = 'noopener';
    a.target = '_blank';
    return a;
  };
  // Title (to the source), author (to their page), licence (to its text) and the changes made.
  for (const credit of creditsFor(state)) {
    const line = document.createElement('p');
    line.append(
      link(credit.source, credit.title), ' by ', link(credit.authorUrl, credit.author), ', ',
      link(credit.licenceUrl, credit.licence), `. ${credit.changes}`,
    );
    box.append(line);
  }
}

function syncControls() {
  const c = state.config;
  for (const button of document.querySelectorAll('#glyphs [data-glyph]')) {
    button.setAttribute('aria-pressed', String(c.glyphs.includes(button.dataset.glyph)));
  }
  for (let i = 0; i < 4; i++) $(`#c${i}`).value = c.palette[i] || c.palette[0];
  $('#bg').value = c.background;
  $('#use-colors').checked = c.useSubjectColors;
  $('#count').value = c.count;
  $('#size').value = c.glyphSize;
  $('#grouping').value = c.colorGrouping;
  $('#bands').value = Math.round((BAND_FLIP - c.colorScale) * 10) / 10;
  $('#backdrop').value = c.fieldCount;
  $(`input[name="direction"][value="${c.direction}"]`).checked = true;
  $('#duration').value = c.transitionSeconds;
  $('#hover-mode').value = c.hover.mode;
  $('#hover-radius').value = c.hover.radius;
  $('#idle').checked = c.idleRotation;
}

// Keeps the two subject selects and the pair buttons in step with what the slots hold.
function syncPickers() {
  SLOTS.forEach((slot, i) => {
    const select = $(`#subject-${slot}`);
    const uploaded = select.querySelector('option[value=""]');
    if (state.subjects[i] === null && state[slot]) {
      if (!uploaded) {
        const option = document.createElement('option');
        option.value = '';
        option.textContent = 'Uploaded file';
        select.prepend(option);
      }
    } else if (uploaded) {
      uploaded.remove();
    }
    select.value = state.subjects[i] ?? '';
  });
  for (const button of document.querySelectorAll('#pairs [data-pair]')) {
    const pair = pairList.find((p) => p.id === button.dataset.pair);
    button.setAttribute('aria-pressed', String(!!pair && pair.a === state.subjects[0] && pair.b === state.subjects[1]));
  }
}

function refresh() {
  showCredits();
  if (exportPanel) exportPanel.refresh();
  if (!state.a || !state.b) return;
  const hasColours = !!(state.a.colors || state.b.colors);
  $('#use-colors').disabled = !hasColours;
  if (!hasColours && state.config.useSubjectColors) set({ useSubjectColors: false });
  // Settings and subjects reach the preview together, so its particles are built once for both
  // (a pair brings its own palette).
  flushSettings();
  sculpture.setSubjects(state.a, state.b);
  showStatus();
}

async function loadPts(name) {
  const response = await fetch(`library/${name}.pts`);
  if (!response.ok) throw new Error(`Failed to load ${name}`);
  return decodePts(new Uint8Array(await response.arrayBuffer()));
}

function showLoadError(error, fallback, owners) {
  const message = (error && error.message) || '';
  const known = USER_ERRORS.test(message);
  if (!known) console.error(error);
  showError(known ? message : fallback, owners);
}

// Puts a finished load into a slot unless a later-started load has already landed there.
function land(index, seq, ps, label, subject) {
  if (seq <= landed[index]) return false;
  landed[index] = seq;
  state[SLOTS[index]] = ps;
  state.labels[index] = label;
  state.subjects[index] = subject;
  return true;
}

async function loadSlot(index, load, fallback, at = begin([index])) {
  const seq = ++started[index];
  try {
    const { ps, label, subject } = await load();
    if (land(index, seq, ps, label, subject)) {
      clearError([index], at);
      refresh();
    }
  } catch (error) {
    if (seq === started[index]) showLoadError(error, fallback, [index]);
  }
  syncPickers();
}

async function choosePair(pair) {
  const at = begin([0, 1]); // a pair addresses both slots
  const seqs = [++started[0], ++started[1]];
  let loaded;
  try {
    loaded = await Promise.all([loadPts(pair.a), loadPts(pair.b)]);
  } catch (error) {
    const current = [0, 1].filter((i) => seqs[i] === started[i]);
    if (current.length) showLoadError(error, PAIR_ERROR, current);
    syncPickers();
    return;
  }
  const names = [pair.a, pair.b];
  const landedSlots = [0, 1].filter((i) => land(i, seqs[i], loaded[i], names[i], names[i]));
  if (landedSlots.length) {
    clearError(landedSlots, at);
    set({ direction: pair.direction, palette: pair.palette });
    refresh();
  }
  syncPickers();
}

async function upload(slot, file) {
  const index = SLOTS.indexOf(slot);
  const at = begin([index]);
  let kind;
  try {
    kind = validateUpload(file); // a rejected file never starts a load, so it cannot cancel one
  } catch (error) {
    showLoadError(error, GENERIC_ERROR, [index]);
    return;
  }
  // Sampling a large file holds the page for a moment, so say so first and let that paint.
  const status = $('#status');
  const previous = status.textContent;
  const reading = `Reading ${file.name}…`;
  status.textContent = reading;
  await new Promise((resolve) => { requestAnimationFrame(() => setTimeout(resolve, 0)); });
  try {
    await loadSlot(index, async () => ({
      ps: kind === 'image' ? await sampleImageFile(file, UPLOAD_COUNT) : await sampleModelFile(file, UPLOAD_COUNT),
      label: file.name,
      subject: null,
    }), GENERIC_ERROR, at);
  } finally {
    if (status.textContent === reading) status.textContent = previous; // the load failed or did not land
    showStatus();
  }
}

// Controls that need neither the manifest nor the preview.
function buildControls() {
  $('#glyphs').replaceChildren(...GLYPHS.map((g) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.glyph = g;
    button.setAttribute('aria-pressed', 'false');
    button.title = g;
    const name = document.createElement('span');
    name.className = 'visually-hidden';
    name.textContent = g;
    button.append(glyphIcon(g), name);
    return button;
  }));
  $('#palettes').replaceChildren(...Object.keys(PALETTES).map((name) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.palette = name;
    button.append(paletteStrip(PALETTES[name]), name);
    return button;
  }));
  $('#hover-mode').replaceChildren(...HOVER_MODES.map((m) => {
    const option = document.createElement('option');
    option.value = m;
    option.textContent = HOVER_LABELS[m];
    return option;
  }));

  $('#glyphs').addEventListener('click', (e) => {
    const button = e.target.closest('[data-glyph]');
    if (!button) return;
    const glyph = button.dataset.glyph;
    const current = state.config.glyphs;
    const next = current.includes(glyph) ? current.filter((g) => g !== glyph) : [...current, glyph];
    if (next.length) set({ glyphs: next });
  });
  $('#palettes').addEventListener('click', (e) => {
    const button = e.target.closest('[data-palette]');
    if (button) set({ palette: PALETTES[button.dataset.palette] });
  });
  for (let i = 0; i < 4; i++) {
    $(`#c${i}`).addEventListener('input', () => set({ palette: [0, 1, 2, 3].map((k) => $(`#c${k}`).value) }));
  }
  $('#bg').addEventListener('input', (e) => set({ background: e.target.value }));
  $('#use-colors').addEventListener('change', (e) => set({ useSubjectColors: e.target.checked }));
  $('#count').addEventListener('input', (e) => set({ count: Number(e.target.value) }));
  $('#size').addEventListener('input', (e) => set({ glyphSize: Number(e.target.value) }));
  $('#grouping').addEventListener('input', (e) => set({ colorGrouping: Number(e.target.value) }));
  $('#bands').addEventListener('input', (e) => set({ colorScale: Math.round((BAND_FLIP - Number(e.target.value)) * 10) / 10 }));
  $('#backdrop').addEventListener('input', (e) => set({ fieldCount: Number(e.target.value) }));
  for (const radio of document.querySelectorAll('input[name="direction"]')) {
    radio.addEventListener('change', (e) => set({ direction: e.target.value }));
  }
  $('#duration').addEventListener('input', (e) => set({ transitionSeconds: Number(e.target.value) }));
  $('#progress').addEventListener('input', (e) => {
    if (!moving) playback.stop(); // dragged by hand
    const p = Number(e.target.value);
    if (sculpture) sculpture.setProgress(p);
    showPosition(p);
  });
  $('#play').addEventListener('click', () => playback.toggle());
  $('#show-a').addEventListener('click', () => playback.goTo(0));
  $('#show-b').addEventListener('click', () => playback.goTo(1));
  $('#hover-mode').addEventListener('change', (e) => set({ hover: { mode: e.target.value } }));
  $('#hover-radius').addEventListener('input', (e) => set({ hover: { radius: Number(e.target.value) } }));
  $('#idle').addEventListener('change', (e) => set({ idleRotation: e.target.checked }));
  for (const [id, slot] of [['#upload-a', 'a'], ['#upload-b', 'b']]) {
    $(id).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (!file) return;
      await upload(slot, file);
      e.target.value = '';
    });
  }
}

// Controls built from the manifest: the pair buttons and the two subject selects.
function buildLibraryControls(pairs, thumbs) {
  pairList = pairs;
  $('#pairs').replaceChildren(...pairs.map((p) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.pair = p.id;
    button.setAttribute('aria-pressed', 'false');
    if (thumbs && thumbs.subjects[p.a] && thumbs.subjects[p.b]) {
      const row = document.createElement('span');
      row.className = 'pair-thumbs';
      const arrow = document.createElement('span');
      arrow.className = 'pair-arrow';
      arrow.setAttribute('aria-hidden', 'true');
      row.append(shapeThumb(thumbs.subjects[p.a], thumbs.size), arrow, shapeThumb(thumbs.subjects[p.b], thumbs.size));
      button.append(row);
    }
    const route = document.createElement('span');
    route.className = 'pair-route';
    route.textContent = `${p.a} → ${p.b}`;
    const meaning = document.createElement('span');
    meaning.className = 'pair-meaning';
    meaning.textContent = p.meaning;
    button.append(route, meaning);
    return button;
  }));
  const subjects = [...new Set(pairs.flatMap((p) => [p.a, p.b]))];
  SLOTS.forEach((slot, i) => {
    const select = $(`#subject-${slot}`);
    select.replaceChildren(...subjects.map((name) => {
      const option = document.createElement('option');
      option.value = name;
      option.textContent = name;
      return option;
    }));
    select.value = i === 0 ? START.a : START.b; // what loads on start
    select.addEventListener('change', (e) => {
      const name = e.target.value;
      if (name) loadSlot(i, async () => ({ ps: await loadPts(name), label: name, subject: name }), SUBJECT_ERROR);
    });
  });
  $('#pairs').addEventListener('click', (e) => {
    const button = e.target.closest('[data-pair]');
    if (button) choosePair(pairs.find((p) => p.id === button.dataset.pair));
  });
}

// The preview as the export's poster: the current frame (via snapshot(), which renders it) over the
// background colour, so the poster looks like the sculpture on any page. Null when there is no preview.
function posterImage() {
  if (!sculpture) return null;
  flushSettings();
  sculpture.snapshot(); // renders the frame; the drawing buffer can be copied until this task ends
  const preview = $('#preview');
  const canvas = document.createElement('canvas');
  canvas.width = preview.width;
  canvas.height = preview.height;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = state.config.background;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(preview, 0, 0);
  return canvas.toDataURL('image/png');
}

async function start() {
  buildControls();
  syncControls();
  exportPanel = initExport(state, { poster: posterImage });
  try {
    sculpture = createSculpture($('#preview'), state.config);
    window.__sculpture = sculpture;
  } catch {
    sculpture = null;
  }

  let manifest = null;
  try {
    const response = await fetch('library/manifest.json');
    if (!response.ok) throw new Error(`manifest ${response.status}`);
    manifest = await response.json();
    if (!manifest || !Array.isArray(manifest.pairs) || !manifest.pairs.length) throw new Error('manifest has no pairs');
  } catch (error) {
    console.error(error);
    manifest = null;
  }

  if (manifest) {
    state.credits = Array.isArray(manifest.credits) ? manifest.credits : [];
    // The tiles' thumbnails are a nicety: without the file the tiles show their names alone.
    let thumbs = null;
    try {
      const response = await fetch('library/thumbs.json');
      const data = response.ok ? await response.json() : null;
      if (data && Number.isInteger(data.size) && data.subjects) thumbs = data;
    } catch { /* no thumbnails */ }
    buildLibraryControls(manifest.pairs, thumbs);
  }
  if (!sculpture) {
    showError(WEBGL_ERROR, []);
    for (const el of document.querySelectorAll('#pairs button, #subject-a, #subject-b, #upload-a, #upload-b')) el.disabled = true;
    return;
  }
  if (!manifest) {
    showError(LIBRARY_ERROR, []);
    return;
  }
  await choosePair({ ...START, direction: state.config.direction, palette: state.config.palette });
  if (state.a && state.b && shouldAutoplay({ reduced })) {
    setTimeout(() => { if (!playback.playing && sculpture.progress === 0) playback.play(2); }, AUTOPLAY_DELAY);
  }
}

start();
