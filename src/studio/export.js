import { encodePts } from '../core/pts.js';
import { makeZip } from '../core/zip.js';

export const SNIPPET = [
  '<script type="module" src="particle-sculpture.js"></script>',
  '<particle-sculpture config="sculpture.json"></particle-sculpture>',
].join('\n');

// The bundle's config: the studio settings, pointing at the bundled point files. `credits` is only
// present when a current subject has one. The embed ignores it; it travels so the attribution does.
export function exportConfig(config, credits = []) {
  const out = { ...config, subjects: ['subject-a.pts', 'subject-b.pts'] };
  if (credits.length) out.credits = credits.map((c) => ({ ...c }));
  return out;
}

// Credit entries for the library subjects currently in the two slots, once each, in slot order.
export function creditsFor(state) {
  const found = [];
  for (const id of state.subjects) {
    const credit = id && state.credits.find((c) => c.subject === id);
    if (credit && !found.includes(credit)) found.push(credit);
  }
  return found;
}

// The CC BY attribution: title, author, source, licence with its link, and the changes made.
export const creditLine = (c) => `"${c.title}" by ${c.author} (${c.authorUrl}), ${c.source}, licensed under ${c.licence} (${c.licenceUrl}). Changes: ${c.changes}`;

async function fetchBytes(url, missing) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(missing);
  return new Uint8Array(await response.arrayBuffer());
}

const fetchEngine = () => fetchBytes('dist/particle-sculpture.js', 'Engine bundle is missing. Run "npm run embed".');
const fetchThreeLicence = () => fetchBytes('vendor/three/LICENSE', 'The three.js licence is missing. Run "npm run vendor".');

// LICENSES.txt: the licence of the third-party code built into particle-sculpture.js.
export function licencesText(threeLicence) {
  return 'particle-sculpture.js includes three.js (https://threejs.org), which is distributed under the MIT licence below.\n\n'
    + `${threeLicence.replace(/\r\n/g, '\n').trimEnd()}\n`;
}

// The bytes of a base64 data: URL, such as a canvas's toDataURL().
function dataUrlBytes(url) {
  const binary = atob(url.slice(url.indexOf(',') + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// options.engine is the built embed and options.threeLicence the text of three.js's LICENSE (bytes, or
// promises of them); each is fetched from the site when not given. options.poster, when given, returns
// the current preview as a PNG data: URL (or null when there is none); it becomes poster.png, shown by
// the embed where the sculpture cannot be drawn. The poster is taken, both fetches start, and every other
// file is encoded, before the first await, so the bundle is the studio exactly as it was when the export
// started, even if a load lands or a setting changes while they are fetched.
export async function buildBundle(state, { engine, threeLicence, poster } = {}) {
  const credits = creditsFor(state);
  const encoder = new TextEncoder();
  const posterUrl = poster ? poster() : null;
  const config = posterUrl
    ? { ...state.config, poster: 'poster.png', posterAlt: `Particle sculpture: ${state.labels[0]} to ${state.labels[1]}` }
    : state.config;
  const files = [
    { name: 'sculpture.json', data: encoder.encode(`${JSON.stringify(exportConfig(config, credits), null, 2)}\n`) },
    { name: 'subject-a.pts', data: encodePts(state.a) },
    { name: 'subject-b.pts', data: encodePts(state.b) },
  ];
  if (posterUrl) files.push({ name: 'poster.png', data: dataUrlBytes(posterUrl) });
  if (credits.length) files.push({ name: 'CREDITS.txt', data: encoder.encode(`${credits.map(creditLine).join('\n')}\n`) });
  const [bytes, licence] = await Promise.all([engine || fetchEngine(), threeLicence || fetchThreeLicence()]);
  const licenceText = typeof licence === 'string' ? licence : new TextDecoder().decode(licence);
  files.push({ name: 'LICENSES.txt', data: encoder.encode(licencesText(licenceText)) });
  return makeZip([{ name: 'particle-sculpture.js', data: bytes }, ...files]);
}

const NOT_READY = 'Choose two subjects before exporting.';

// options.poster: returns the preview as a PNG data: URL for the bundle's poster.png, or null (see buildBundle).
export function initExport(state, { poster } = {}) {
  const $ = (selector) => document.querySelector(selector);
  const panel = $('#export-panel');
  const download = $('#download');
  const error = $('#export-error');
  const creditsBox = $('#export-credits');
  $('#snippet').textContent = SNIPPET;

  // Whether there is anything to export. Without two subjects the panel says why; once there are two,
  // that reason goes, but an error from a copy or a download stays.
  function showReadiness() {
    download.disabled = !state.a || !state.b;
    if (download.disabled) error.textContent = NOT_READY;
    else if (error.textContent === NOT_READY) error.textContent = '';
  }

  // The credits and the readiness of the bundle follow whatever the studio holds: when the panel opens,
  // and again whenever a load lands while it is open.
  function refreshPanel() {
    showReadiness();
    const credits = creditsFor(state);
    creditsBox.replaceChildren();
    creditsBox.hidden = credits.length === 0;
    if (!credits.length) return;
    const sentence = document.createElement('p');
    sentence.textContent = credits.length === 1
      ? 'The model credit below must be shown wherever you publish this sculpture. It is also in the bundle as CREDITS.txt.'
      : 'The model credits below must be shown wherever you publish this sculpture. They are also in the bundle as CREDITS.txt.';
    const list = document.createElement('ul');
    for (const credit of credits) {
      const item = document.createElement('li');
      item.textContent = creditLine(credit);
      list.append(item);
    }
    creditsBox.append(sentence, list);
  }

  $('#export').addEventListener('click', () => {
    error.textContent = '';
    refreshPanel();
    panel.showModal();
  });
  $('#close-export').addEventListener('click', () => panel.close());

  const copy = $('#copy');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(SNIPPET);
      error.textContent = '';
      showReadiness();
      copy.textContent = 'Copied';
      setTimeout(() => { copy.textContent = 'Copy embed snippet'; }, 1500);
    } catch {
      error.textContent = 'Could not copy. Select the snippet and copy it by hand.';
    }
  });

  download.addEventListener('click', async () => {
    error.textContent = '';
    try {
      const blob = new Blob([await buildBundle(state, { poster })], { type: 'application/zip' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'particle-sculpture.zip';
      link.hidden = true;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 0); // the download holds its own reference by the next task
      error.textContent = '';
    } catch (e) {
      console.error(e);
      error.textContent = 'Could not build the bundle. Try again.';
    }
  });

  return {
    refresh() { if (panel.open) refreshPanel(); },
  };
}
