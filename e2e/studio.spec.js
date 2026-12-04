import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { PAIRS } from '../src/library/pairs.js';
import { GLYPHS } from '../src/core/config.js';
import { SVG, makeGlb, makeGlbWithExternalBuffer } from './fixtures.js';

const manifest = JSON.parse(readFileSync(new URL('../library/manifest.json', import.meta.url), 'utf8'));
const credited = new Set(manifest.credits.map((c) => c.subject));

// The Fine-tune sections start folded; these tests work the controls inside them, so unfold them all.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { for (const d of document.querySelectorAll('details')) d.open = true; }));
});

// The studio as it opens: globe to brain.
async function start(page, url = '/') {
  await page.goto(url);
  await expect(page.locator('#status')).toContainText('particles', { timeout: 20000 });
}

// The studio on the first library pair, brain to lightbulb (both from credited models).
async function open(page) {
  await start(page);
  await page.locator('#pairs [data-pair="brain-lightbulb"]').click();
  await expect(page.locator('#status')).toContainText('brain → lightbulb', { timeout: 20000 });
}
const coverage = (page) => page.evaluate(() => window.__sculpture.coverage());

test('opens on globe to brain and renders', async ({ page }) => {
  await start(page);
  await expect(page.locator('#status')).toContainText('globe → brain');
  expect(await coverage(page)).toBeGreaterThan(0.005);
});

test('each library pair renders', async ({ page }) => {
  test.setTimeout(180000); // ten software-rendered loads
  await open(page);
  await page.locator('#count').fill('5000'); // keep software rendering light
  for (const pair of PAIRS) {
    await page.locator(`#pairs [data-pair="${pair.id}"]`).click();
    await expect(page.locator('#status')).toContainText(`${pair.a} → ${pair.b}`, { timeout: 20000 });
    await expect(page.locator(`input[name="direction"][value="${pair.direction}"]`)).toBeChecked();
    expect(await coverage(page), pair.id).toBeGreaterThan(0.005);
  }
});

test('there are 10 glyph toggles and the last one cannot be switched off', async ({ page }) => {
  await open(page);
  await expect(page.locator('#glyphs [data-glyph]')).toHaveCount(GLYPHS.length);
  const triangle = page.locator('#glyphs [data-glyph="triangle"]');
  await expect(triangle).toHaveAttribute('aria-pressed', 'true');
  await triangle.click();
  await expect(triangle).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#glyphs [data-glyph="dot"]').click();
  await triangle.click();
  await expect(triangle).toHaveAttribute('aria-pressed', 'false');
});

test('the progress slider changes the picture', async ({ page }) => {
  await open(page);
  const before = await page.evaluate(() => window.__sculpture.snapshot());
  await page.locator('#progress').fill('1');
  expect(await page.evaluate(() => window.__sculpture.progress)).toBe(1);
  expect(await page.evaluate(() => window.__sculpture.snapshot())).not.toBe(before);
});

test('an image upload replaces the first subject and enables image colours', async ({ page }) => {
  await open(page);
  await expect(page.locator('#use-colors')).toBeDisabled();
  await page.locator('#upload-a').setInputFiles({ name: 'circle.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await expect(page.locator('#status')).toContainText('circle.svg → lightbulb', { timeout: 20000 });
  await expect(page.locator('#use-colors')).toBeEnabled();
  expect(await coverage(page)).toBeGreaterThan(0.005);
});

test('a GLB upload replaces the second subject', async ({ page }) => {
  await open(page);
  await page.locator('#upload-b').setInputFiles({ name: 'tri.glb', mimeType: 'model/gltf-binary', buffer: makeGlb() });
  await expect(page.locator('#status')).toContainText('brain → tri.glb', { timeout: 20000 });
});

test('a bad upload shows a message and keeps the current sculpture', async ({ page }) => {
  await open(page);
  await page.locator('#upload-a').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.locator('#error')).toHaveText('Unsupported file. Use PNG, JPG or SVG (up to 10 MB), or GLB or OBJ (up to 25 MB).');
  await expect(page.locator('#status')).toContainText('brain → lightbulb');
  await page.locator('#upload-a').setInputFiles({ name: 'empty.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>') });
  await expect(page.locator('#error')).toHaveText('No shape found in this image.', { timeout: 20000 });
  await expect(page.locator('#status')).toContainText('brain → lightbulb');
});

test('the count slider changes the particle count', async ({ page }) => {
  await open(page);
  await page.locator('#count').fill('5000');
  await expect.poll(() => page.evaluate(() => window.__sculpture.count)).toBe(5000);
  await expect(page.locator('#status')).toContainText('5,000 particles');
});

test('credits list the model-sourced subjects of the current pair', async ({ page }) => {
  await open(page);
  const credits = page.locator('#credits');
  await expect(credits).toContainText('Brain');
  await expect(credits).toContainText('Incandescent Light Bulb');
  // per credit: the title links to the source, the author to their page, the licence to its text
  await expect(credits.locator('a')).toHaveCount(6);
  const brain = manifest.credits.find((c) => c.subject === 'brain');
  const line = credits.locator('p').first();
  await expect(line.locator('a').nth(0)).toHaveAttribute('href', brain.source);
  await expect(line.locator('a').nth(0)).toHaveText(brain.title);
  await expect(line.locator('a').nth(1)).toHaveAttribute('href', brain.authorUrl);
  await expect(line.locator('a').nth(1)).toHaveText(brain.author);
  await expect(line.locator('a').nth(2)).toHaveAttribute('href', 'https://creativecommons.org/licenses/by/4.0/');
  await expect(line.locator('a').nth(2)).toHaveText('CC BY 4.0');
  await expect(line).toContainText('Sampled to points; textures and colours not used.');
  for (const a of await credits.locator('a').all()) {
    await expect(a).toHaveAttribute('rel', 'noopener');
    await expect(a).toHaveAttribute('target', '_blank');
  }
});

test('credits are empty for a pair with no model-sourced subject', async ({ page }) => {
  const plain = manifest.pairs.find((p) => !credited.has(p.a) && !credited.has(p.b));
  expect(plain, 'manifest has a pair without credits').toBeTruthy();
  await open(page);
  await page.locator(`#pairs [data-pair="${plain.id}"]`).click();
  await expect(page.locator('#status')).toContainText(`${plain.a} → ${plain.b}`, { timeout: 20000 });
  await expect(page.locator('#credits')).toBeEmpty();
});

test('credits drop an uploaded subject but keep the other', async ({ page }) => {
  await open(page);
  await page.locator('#upload-a').setInputFiles({ name: 'circle.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await expect(page.locator('#status')).toContainText('circle.svg → lightbulb', { timeout: 20000 });
  await expect(page.locator('#credits p')).toHaveCount(1);
  await expect(page.locator('#credits')).toContainText('Incandescent Light Bulb');
});

// ---- load guards, startup errors and per-slot subject pickers ----

const upload = (page, slot, file) => page.locator(`#upload-${slot}`).setInputFiles(file);
const svgFile = (name = 'circle.svg') => ({ name, mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });

test('a subject chosen for one slot keeps an upload in the other slot', async ({ page }) => {
  await open(page);
  await upload(page, 'a', svgFile());
  await expect(page.locator('#status')).toContainText('circle.svg → lightbulb', { timeout: 20000 });
  await expect(page.locator('#subject-a')).toHaveValue('');
  await expect(page.locator('#subject-a option').first()).toHaveText('Uploaded file');
  await page.locator('#subject-b').selectOption('trophy');
  await expect(page.locator('#status')).toContainText('circle.svg → trophy', { timeout: 20000 });
  await expect(page.locator('#subject-a')).toHaveValue('');
  await expect(page.locator('#subject-b')).toHaveValue('trophy');
  await expect(page.locator('#credits a')).toHaveCount(0); // neither an upload nor trophy is credited
  expect(await coverage(page)).toBeGreaterThan(0.005);
});

test('both subject pickers list every library subject and follow the pair buttons', async ({ page }) => {
  const subjects = [...new Set(manifest.pairs.flatMap((p) => [p.a, p.b]))].sort();
  await open(page);
  for (const id of ['#subject-a', '#subject-b']) {
    const values = await page.locator(`${id} option`).evaluateAll((os) => os.map((o) => o.value));
    expect(values.filter(Boolean).sort()).toEqual(subjects);
    expect(values).not.toContain('');
  }
  const pair = manifest.pairs[2];
  await page.locator(`#pairs [data-pair="${pair.id}"]`).click();
  await expect(page.locator('#status')).toContainText(`${pair.a} → ${pair.b}`, { timeout: 20000 });
  await expect(page.locator('#subject-a')).toHaveValue(pair.a);
  await expect(page.locator('#subject-b')).toHaveValue(pair.b);
  await page.locator('#subject-a').selectOption('brain');
  await expect(page.locator('#status')).toContainText(`brain → ${pair.b}`, { timeout: 20000 });
  await expect(page.locator('#credits')).toContainText('Brain');
  await expect(page.locator(`#pairs [data-pair="${pair.id}"]`)).toHaveAttribute('aria-pressed', 'false');
});

// Fires several UI actions in one task, so nothing can finish between them.
const sameTick = (page, steps) => page.evaluate((list) => {
  for (const step of list) {
    if (step.click) { document.querySelector(step.click).click(); continue; }
    const transfer = new DataTransfer();
    transfer.items.add(new File([step.content], step.name, { type: step.type }));
    const input = document.querySelector(step.input);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }
}, steps);
const SVG_STEP = (input, name) => ({ input, name, type: 'image/svg+xml', content: SVG });

test('an unsupported upload issued right after clicking a pair does not stop the pair loading', async ({ page }) => {
  await open(page);
  await sameTick(page, [
    { click: '#pairs [data-pair="seed-tree"]' },
    { input: '#upload-a', name: 'notes.txt', type: 'text/plain', content: 'hello' },
  ]);
  await expect(page.locator('#status')).toContainText('seed → tree', { timeout: 20000 });
});

test('uploads to both slots started in the same instant both land', async ({ page }) => {
  await open(page);
  await sameTick(page, [SVG_STEP('#upload-a', 'first.svg'), SVG_STEP('#upload-b', 'second.svg')]);
  await expect(page.locator('#status')).toContainText('first.svg → second.svg', { timeout: 20000 });
});

// Holds every request for `pattern` until the returned release() is called.
async function hold(page, pattern) {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route(pattern, async (route) => { await gate; await route.continue(); });
  return release;
}
const glbFile = (name) => ({ name, mimeType: 'model/gltf-binary', buffer: makeGlb() });

test('within one slot the most recently started upload wins', async ({ page }) => {
  await open(page);
  // The first 3D upload in a page loads the glTF loader, so holding that request holds the older upload.
  const release = await hold(page, '**/GLTFLoader.js');
  await upload(page, 'a', glbFile('older.glb'));
  await upload(page, 'a', svgFile('newer.svg'));
  await expect(page.locator('#status')).toContainText('newer.svg → lightbulb', { timeout: 20000 });
  // A later 3D upload to the other slot waits on the same loader, behind the older upload, so once it
  // lands the older upload has finished too.
  await upload(page, 'b', glbFile('other.glb'));
  release();
  await expect(page.locator('#status')).toContainText('newer.svg → other.glb', { timeout: 20000 });
  await expect(page.locator('#subject-a option').first()).toHaveText('Uploaded file');
});

test('an oversize image and an oversize model show their limits', async ({ page }) => {
  await open(page);
  // setInputFiles takes the real buffers, so the 10 MB and 25 MB limits are tested through the upload control
  await upload(page, 'a', { name: 'big.png', mimeType: 'image/png', buffer: Buffer.alloc(10 * 1024 * 1024 + 1) });
  await expect(page.locator('#error')).toHaveText('Image is too large. The limit is 10 MB.');
  await upload(page, 'b', { name: 'big.glb', mimeType: 'model/gltf-binary', buffer: Buffer.alloc(25 * 1024 * 1024 + 1) });
  await expect(page.locator('#error')).toHaveText('3D file is too large. The limit is 25 MB.');
  await expect(page.locator('#status')).toContainText('brain → lightbulb');
});

test('a corrupt PNG shows that it could not be read and keeps the sculpture', async ({ page }) => {
  await open(page);
  await upload(page, 'a', { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('this is not a png') });
  await expect(page.locator('#error')).toHaveText('This image could not be read.', { timeout: 20000 });
  await expect(page.locator('#status')).toContainText('brain → lightbulb');
});

test('a manifest that cannot be loaded shows one message and the other controls still work', async ({ page }) => {
  await page.route('**/library/manifest.json', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#error')).toHaveText('The library could not be loaded.', { timeout: 20000 });
  await expect(page.locator('#glyphs [data-glyph]')).toHaveCount(GLYPHS.length);
  await expect(page.locator('#hover-mode option')).not.toHaveCount(0);
  await expect(page.locator('#palettes button')).not.toHaveCount(0);
  await page.locator('#glyphs [data-glyph="dot"]').click();
  await expect(page.locator('#glyphs [data-glyph="dot"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => typeof window.__sculpture.setSubjects)).toBe('function');
});

test('a manifest that is not valid JSON shows the same message', async ({ page }) => {
  await page.route('**/library/manifest.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: '{ nope' }));
  await page.goto('/');
  await expect(page.locator('#error')).toHaveText('The library could not be loaded.', { timeout: 20000 });
  await expect(page.locator('#glyphs [data-glyph]')).toHaveCount(GLYPHS.length);
});

test('a pair whose point file fails shows one message and keeps the previous sculpture', async ({ page }) => {
  await open(page);
  await page.route('**/library/car.pts', (route) => route.abort());
  await page.locator('#pairs [data-pair="car-trophy"]').click();
  await expect(page.locator('#error')).toHaveText('Could not load this pair. Check your connection and try again.', { timeout: 20000 });
  await expect(page.locator('#status')).toContainText('brain → lightbulb');
  await expect(page.locator('#subject-a')).toHaveValue('brain');
});

// Counts, per file name, the page's fetches that have settled (resolved or failed).
const countFetches = (page) => page.addInitScript(() => {
  const original = window.fetch;
  window.__fetched = {};
  window.fetch = (...args) => {
    const name = String(args[0]).split('/').pop();
    const settle = () => { window.__fetched[name] = (window.__fetched[name] || 0) + 1; };
    return original(...args).then((r) => { settle(); return r; }, (e) => { settle(); throw e; });
  };
});

test('a failure that arrives after a newer load for the same slot started is not shown', async ({ page }) => {
  await countFetches(page);
  await open(page);
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/library/car.pts', async (route) => { await gate; await route.abort(); });
  await page.locator('#pairs [data-pair="car-trophy"]').click();
  await page.locator('#pairs [data-pair="seed-tree"]').click();
  await expect(page.locator('#status')).toContainText('seed → tree', { timeout: 20000 });
  release();
  // The studio handles a failed fetch in promise reactions only, so once the page has seen the failure,
  // any message it was going to show is already there.
  await expect.poll(() => page.evaluate(() => window.__fetched['car.pts'] || 0)).toBe(1);
  await expect(page.locator('#error')).toHaveText('');
  await expect(page.locator('#status')).toContainText('seed → tree');
});

test('a rejected upload to one slot leaves the other slot alone', async ({ page }) => {
  await open(page);
  await upload(page, 'a', svgFile('keep.svg'));
  await upload(page, 'b', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') });
  await expect(page.locator('#status')).toContainText('keep.svg → lightbulb', { timeout: 20000 });
});

// ---- error ownership ----

const UNSUPPORTED = 'Unsupported file. Use PNG, JPG or SVG (up to 10 MB), or GLB or OBJ (up to 25 MB).';

test('a pair that lands does not erase the error of an upload rejected after the pair was clicked', async ({ page }) => {
  await open(page);
  await sameTick(page, [
    { click: '#pairs [data-pair="seed-tree"]' },
    { input: '#upload-a', name: 'notes.txt', type: 'text/plain', content: 'hello' },
  ]);
  await expect(page.locator('#error')).toHaveText(UNSUPPORTED);
  await expect(page.locator('#status')).toContainText('seed → tree', { timeout: 20000 });
  await expect(page.locator('#error')).toHaveText(UNSUPPORTED);
});

test('a load landing in one slot does not erase the error of the other slot', async ({ page }) => {
  await open(page);
  const release = await hold(page, '**/GLTFLoader.js'); // keeps slot B loading until slot A has failed
  await upload(page, 'a', { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('this is not a png') });
  await upload(page, 'b', glbFile('tri.glb'));
  await expect(page.locator('#error')).toHaveText('This image could not be read.', { timeout: 20000 });
  release();
  await expect(page.locator('#status')).toContainText('brain → tri.glb', { timeout: 20000 });
  await expect(page.locator('#error')).toHaveText('This image could not be read.');
  await upload(page, 'a', svgFile());
  await expect(page.locator('#status')).toContainText('circle.svg → tri.glb', { timeout: 20000 });
  await expect(page.locator('#error')).toHaveText('');
});

test('a subject whose point file fails shows one message, keeps the sculpture and reverts the picker', async ({ page }) => {
  await open(page);
  await page.route('**/library/trophy.pts', (route) => route.abort());
  await page.locator('#subject-b').selectOption('trophy');
  await expect(page.locator('#error')).toHaveText('Could not load this subject. Check your connection and try again.', { timeout: 20000 });
  await expect(page.locator('#status')).toContainText('brain → lightbulb');
  await expect(page.locator('#subject-b')).toHaveValue('lightbulb');
});

test('the same credited subject in both slots is credited once', async ({ page }) => {
  await open(page);
  await page.locator('#subject-b').selectOption('brain');
  await expect(page.locator('#status')).toContainText('brain → brain', { timeout: 20000 });
  await expect(page.locator('#credits p')).toHaveCount(1);
  await expect(page.locator('#credits')).toContainText('Brain');
});

test('both subject pickers show the opening shapes while they are still loading', async ({ page }) => {
  const release = await hold(page, '**/library/*.pts');
  await page.goto('/');
  await expect(page.locator('#subject-b option')).not.toHaveCount(0);
  await expect(page.locator('#subject-a')).toHaveValue('globe');
  await expect(page.locator('#subject-b')).toHaveValue('brain');
  release();
  await expect(page.locator('#status')).toContainText('globe → brain', { timeout: 20000 });
  await expect(page.locator('#subject-b')).toHaveValue('brain');
});

// ---- settings reach the preview without needless rebuilds ----

// Counts the WebGL buffers the page creates; the preview creates them when it builds its particles.
const countBuffers = (page) => page.addInitScript(() => {
  window.__buffers = 0;
  const create = WebGL2RenderingContext.prototype.createBuffer;
  WebGL2RenderingContext.prototype.createBuffer = function () { window.__buffers++; return create.call(this); };
});
const buffers = (page) => page.evaluate(() => { window.__sculpture.snapshot(); return window.__buffers; });

test('choosing a pair builds the particles once, though it brings new subjects and a palette', async ({ page }) => {
  await countBuffers(page);
  await open(page);
  let before = await buffers(page);
  await page.locator('#count').fill('5000');
  await expect.poll(() => page.evaluate(() => window.__sculpture.count)).toBe(5000);
  const oneBuild = (await buffers(page)) - before;
  expect(oneBuild).toBeGreaterThan(0);
  before = await buffers(page);
  await page.locator('#pairs [data-pair="seed-tree"]').click();
  await expect(page.locator('#status')).toContainText('seed → tree', { timeout: 20000 });
  expect((await buffers(page)) - before).toBe(oneBuild);
});

test('a dragged slider updates the preview at most once per frame', async ({ page }) => {
  await open(page);
  const calls = await page.evaluate(async () => {
    const s = window.__sculpture;
    let n = 0;
    const update = s.update.bind(s);
    s.update = (p) => { n++; update(p); };
    const size = document.querySelector('#size');
    for (let i = 0; i < 20; i++) {
      size.value = String(0.01 + i * 0.001);
      size.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return n;
  });
  expect(calls).toBe(1);
  expect(await page.evaluate(() => document.querySelector('#size').value)).toBe('0.029');
});

// ---- uploads: feedback while reading, and nothing leaves the page ----

test('an upload says it is being read until the sample lands', async ({ page }) => {
  // Holds the image decode, which is where sampling an image starts.
  await page.addInitScript(() => {
    window.__held = new Promise((resolve) => { window.__release = resolve; });
    const decode = HTMLImageElement.prototype.decode;
    HTMLImageElement.prototype.decode = async function () { await window.__held; return decode.call(this); };
  });
  await open(page);
  await page.locator('#upload-a').setInputFiles({ name: 'circle.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await expect(page.locator('#status')).toHaveText('Reading circle.svg…');
  await page.evaluate(() => window.__release());
  await expect(page.locator('#status')).toContainText('circle.svg → lightbulb', { timeout: 20000 });
  await expect(page.locator('#status')).not.toContainText('Reading');
});

test('a failed upload puts the status back', async ({ page }) => {
  await open(page);
  const before = await page.locator('#status').textContent();
  await page.locator('#upload-a').setInputFiles({ name: 'empty.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>') });
  await expect(page.locator('#error')).toHaveText('No shape found in this image.', { timeout: 20000 });
  await expect(page.locator('#status')).toHaveText(before);
});

test('a GLB that names an external buffer makes no request and is reported as unreadable', async ({ page }) => {
  const outside = [];
  page.on('request', (r) => { if (r.url().includes('example.invalid')) outside.push(r.url()); });
  await page.route('**/*example.invalid*/**', (route) => { outside.push(route.request().url()); return route.abort(); });
  await open(page);
  await page.locator('#upload-b').setInputFiles({ name: 'ext.glb', mimeType: 'model/gltf-binary', buffer: makeGlbWithExternalBuffer('https://example.invalid/x.bin') });
  await expect(page.locator('#error')).toHaveText('This 3D file could not be read.', { timeout: 20000 });
  await expect(page.locator('#status')).toContainText('brain → lightbulb');
  expect(outside).toEqual([]);
});

const progress = (page) => page.evaluate(() => window.__sculpture.progress);

test('the stage controls jump between the two shapes and play and pause the morph', async ({ page }) => {
  await start(page);
  await expect(page.locator('#transport')).toBeVisible();
  await expect(page.locator('#show-a')).toHaveText('globe');
  await expect(page.locator('#show-b')).toHaveText('brain');
  await expect(page.locator('#show-a')).toHaveAttribute('aria-pressed', 'true');

  await page.locator('#show-b').click();
  await expect.poll(() => progress(page), { timeout: 20000 }).toBe(1);
  await expect(page.locator('#show-b')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#progress')).toHaveValue('1');

  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause transition');
  await expect.poll(() => progress(page), { timeout: 20000 }).toBeLessThan(1);
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play transition');
  const held = await progress(page);
  await page.waitForTimeout(400);
  expect(await progress(page)).toBe(held);
});

test('dragging the Preview slider stops playback', async ({ page }) => {
  await start(page);
  await page.locator('#play').click();
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause transition');
  await page.locator('#progress').fill('0.25');
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play transition');
  expect(await progress(page)).toBe(0.25);
});

test('the first load plays by itself when asked to, and holds still under automation otherwise', async ({ page }) => {
  await start(page, '/?autoplay=1');
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause transition', { timeout: 30000 });
  await expect.poll(() => progress(page), { timeout: 20000 }).toBeGreaterThan(0);

  await start(page);
  await page.waitForTimeout(1500);
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play transition');
  expect(await progress(page)).toBe(0);
});

test('with reduced motion nothing plays by itself, and Play cross-fades to the other shape once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page, '/?autoplay=1');
  await page.waitForTimeout(1500);
  expect(await progress(page)).toBe(0);
  await page.locator('#duration').fill('2');
  await page.locator('#play').click();
  await page.waitForTimeout(500);
  const part = await progress(page);
  expect(part).toBeGreaterThan(0);
  expect(part).toBeLessThan(1); // fading across, not jumping
  await expect.poll(() => progress(page), { timeout: 20000 }).toBe(1);
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play transition');
});

test('the transition time slider starts at 5 seconds and sets how long Play takes', async ({ page }) => {
  await start(page);
  await expect(page.locator('#duration')).toHaveValue('5');
  await expect(page.locator('output[for="duration"]')).toHaveText('5.0 s');
  await page.locator('#duration').fill('2');
  await expect(page.locator('output[for="duration"]')).toHaveText('2.0 s');
  await page.locator('#show-b').click();
  await page.waitForTimeout(700);
  const part = await progress(page);
  expect(part).toBeGreaterThan(0);
  expect(part).toBeLessThan(1); // a 2 second morph is under way, not finished
  await expect.poll(() => progress(page), { timeout: 20000 }).toBe(1);
});

// The tests run without a GPU (software WebGL), which is exactly where still mode applies.
test('without a GPU the preview goes still when left alone and draws again when the morph moves', async ({ page }) => {
  await start(page);
  const load = () => page.evaluate(() => window.__sculpture.load);
  expect((await load()).still).toBe(true);
  await page.waitForTimeout(1500);
  const idle = (await load()).frames;
  await page.waitForTimeout(1500);
  expect((await load()).frames).toBe(idle);
  await page.locator('#progress').fill('0.5');
  await expect.poll(async () => (await load()).frames, { timeout: 10000 }).toBeGreaterThan(idle);
});
