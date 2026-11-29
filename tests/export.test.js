import test from 'node:test';
import assert from 'node:assert/strict';
import { exportConfig, buildBundle, creditsFor, creditLine, licencesText, SNIPPET } from '../src/studio/export.js';
import { resolveConfig } from '../src/core/config.js';
import { listZip, readZip } from '../src/core/zip.js';
import { makePointSet } from '../src/core/pointset.js';
import { decodePts } from '../src/core/pts.js';

test('exportConfig points at the bundled point files and keeps the settings', () => {
  const config = resolveConfig({ glyphs: ['dot'], direction: 'side' });
  const out = exportConfig(config);
  assert.deepEqual(out.subjects, ['subject-a.pts', 'subject-b.pts']);
  assert.deepEqual(out.glyphs, ['dot']);
  assert.equal(out.direction, 'side');
  assert.deepEqual(config.subjects, []);
  assert.equal('credits' in out, false);
});

test('the snippet matches the bundle file names', () => {
  assert.ok(SNIPPET.includes('<script type="module" src="particle-sculpture.js"></script>'));
  assert.ok(SNIPPET.includes('<particle-sculpture config="sculpture.json"></particle-sculpture>'));
});

const LICENCE = { licence: 'CC BY 4.0', licenceUrl: 'https://creativecommons.org/licenses/by/4.0/', changes: 'Sampled to points; textures and colours not used.' };
const CREDITS = [
  { subject: 'brain', title: 'Brain', author: 'Ann', authorUrl: 'https://example.com/ann', source: 'https://example.com/brain', ...LICENCE },
  { subject: 'lightbulb', title: 'Bulb', author: 'Bo', authorUrl: 'https://example.com/bo', source: 'https://example.com/bulb', ...LICENCE },
];
const BRAIN_LINE = '"Brain" by Ann (https://example.com/ann), https://example.com/brain, licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: Sampled to points; textures and colours not used.';
const points = (n, colours) => makePointSet(new Float32Array(n * 3).map((_, i) => ((i % 7) - 3) / 4), colours ? new Uint8Array(n * 3).fill(200) : null);
const stubState = (subjects) => ({ config: resolveConfig({ glyphs: ['ring'] }), a: points(30, true), b: points(20, false), subjects, credits: CREDITS });
const ENGINE = new TextEncoder().encode('/* engine */');

test('creditsFor lists the credited library subjects once each, in slot order', () => {
  assert.deepEqual(creditsFor(stubState(['lightbulb', 'brain'])).map((c) => c.subject), ['lightbulb', 'brain']);
  assert.deepEqual(creditsFor(stubState(['brain', 'brain'])).map((c) => c.subject), ['brain']);
  assert.deepEqual(creditsFor(stubState([null, 'brain'])).map((c) => c.subject), ['brain']);
  assert.deepEqual(creditsFor(stubState(['cube', null])), []);
});

test('creditLine gives title, author, author link, source, licence with its link, and the changes', () => {
  assert.equal(creditLine(CREDITS[0]), BRAIN_LINE);
});

test('exportConfig carries credits only when there are some', () => {
  const config = resolveConfig();
  assert.deepEqual(exportConfig(config, CREDITS).credits, CREDITS);
  assert.equal('credits' in exportConfig(config, []), false);
});

const MIT = 'The MIT License\n\nCopyright three.js authors\n';
const OPTS = { engine: ENGINE, threeLicence: MIT };
const BASE = ['particle-sculpture.js', 'sculpture.json', 'subject-a.pts', 'subject-b.pts'];

test('the bundle holds the engine, config, both point sets taken from the slots and the licences', async () => {
  const state = stubState([null, null]);
  const files = readZip(await buildBundle(state, OPTS));
  assert.deepEqual(files.map((f) => f.name), [...BASE, 'LICENSES.txt']);
  const byName = Object.fromEntries(files.map((f) => [f.name, f.data]));
  assert.equal(new TextDecoder().decode(byName['particle-sculpture.js']), '/* engine */');
  const config = JSON.parse(new TextDecoder().decode(byName['sculpture.json']));
  assert.deepEqual(config.subjects, ['subject-a.pts', 'subject-b.pts']);
  assert.deepEqual(config.glyphs, ['ring']);
  assert.equal('credits' in config, false);
  assert.equal(decodePts(byName['subject-a.pts']).count, 30);
  assert.notEqual(decodePts(byName['subject-a.pts']).colors, null);
  assert.equal(decodePts(byName['subject-b.pts']).count, 20);
});

test('LICENSES.txt names three.js and carries its MIT licence text', async () => {
  const files = Object.fromEntries(readZip(await buildBundle(stubState([null, null]), OPTS)).map((f) => [f.name, new TextDecoder().decode(f.data)]));
  assert.equal(files['LICENSES.txt'], licencesText(MIT));
  assert.match(files['LICENSES.txt'], /three\.js/);
  assert.ok(files['LICENSES.txt'].endsWith(MIT));
});

test('the bundle carries CREDITS.txt and a credits field when a library subject is credited', async () => {
  const files = readZip(await buildBundle(stubState(['brain', null]), OPTS));
  assert.deepEqual(files.map((f) => f.name), [...BASE, 'CREDITS.txt', 'LICENSES.txt']);
  const byName = Object.fromEntries(files.map((f) => [f.name, new TextDecoder().decode(f.data)]));
  assert.equal(byName['CREDITS.txt'], `${BRAIN_LINE}\n`);
  assert.ok(byName['CREDITS.txt'].includes('https://creativecommons.org/licenses/by/4.0/'));
  assert.ok(byName['CREDITS.txt'].includes('Changes: Sampled to points; textures and colours not used.'));
  const credits = JSON.parse(byName['sculpture.json']).credits;
  assert.deepEqual(credits, [CREDITS[0]]);
  assert.equal(credits[0].licenceUrl, 'https://creativecommons.org/licenses/by/4.0/');
  assert.equal(credits[0].changes, 'Sampled to points; textures and colours not used.');
});

test('the bundle is built from the state as it was at call time, even if it changes while the engine is fetched', async (t) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const original = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(url);
    await gate;
    const body = url.endsWith('LICENSE') ? new TextEncoder().encode(MIT) : ENGINE;
    return { ok: true, arrayBuffer: async () => body.slice().buffer };
  };
  t.after(() => { globalThis.fetch = original; });

  const state = stubState(['brain', null]);
  const pending = buildBundle(state); // nothing given: the engine and the licence are fetched, and held
  assert.deepEqual(asked, ['dist/particle-sculpture.js', 'vendor/three/LICENSE']); // both started at once
  // A load lands and a setting changes while the engine is still being fetched.
  state.a = points(5, false);
  state.b = points(7, false);
  state.subjects = [null, 'lightbulb'];
  state.config = resolveConfig({ glyphs: ['dot'] });
  release();

  const files = Object.fromEntries(readZip(await pending).map((f) => [f.name, f.data]));
  const config = JSON.parse(new TextDecoder().decode(files['sculpture.json']));
  assert.deepEqual(config.glyphs, ['ring']);
  assert.deepEqual(config.credits, [CREDITS[0]]);
  assert.equal(new TextDecoder().decode(files['CREDITS.txt']), `${BRAIN_LINE}\n`);
  assert.equal(decodePts(files['subject-a.pts']).count, 30);
  assert.notEqual(decodePts(files['subject-a.pts']).colors, null);
  assert.equal(decodePts(files['subject-b.pts']).count, 20);
  assert.equal(new TextDecoder().decode(files['particle-sculpture.js']), '/* engine */');
  assert.equal(new TextDecoder().decode(files['LICENSES.txt']), licencesText(MIT));
});

test('listZip and readZip agree', async () => {
  const zip = await buildBundle(stubState(['brain', 'lightbulb']), OPTS);
  assert.deepEqual(listZip(zip), readZip(zip).map((f) => ({ name: f.name, size: f.data.length })));
});

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

test('with a poster, the bundle holds poster.png and the config names it with alt text from the subjects', async () => {
  const state = { ...stubState([null, null]), labels: ['brain', 'circle.svg'] };
  let taken = 0;
  const pending = buildBundle(state, { ...OPTS, poster: () => { taken++; return PNG; } });
  assert.equal(taken, 1); // taken at once, with the rest of the snapshot
  state.labels = ['changed', 'later'];
  const files = readZip(await pending);
  assert.deepEqual(files.map((f) => f.name), [...BASE, 'poster.png', 'LICENSES.txt']);
  const byName = Object.fromEntries(files.map((f) => [f.name, f.data]));
  assert.deepEqual([...byName['poster.png'].slice(0, 8)], PNG_SIGNATURE);
  const config = JSON.parse(new TextDecoder().decode(byName['sculpture.json']));
  assert.equal(config.poster, 'poster.png');
  assert.equal(config.posterAlt, 'Particle sculpture: brain to circle.svg');
});

test('without a poster (no preview) the config keeps no poster', async () => {
  const state = { ...stubState([null, null]), labels: ['a', 'b'] };
  const files = readZip(await buildBundle(state, { ...OPTS, poster: () => null }));
  assert.deepEqual(files.map((f) => f.name), [...BASE, 'LICENSES.txt']);
  const config = JSON.parse(new TextDecoder().decode(files[1].data));
  assert.equal(config.poster, null);
});
