import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { listZip, readZip } from '../src/core/zip.js';
import { decodePts } from '../src/core/pts.js';
import { SVG } from './fixtures.js';

const manifest = JSON.parse(readFileSync(new URL('../library/manifest.json', import.meta.url), 'utf8'));
const credited = new Set(manifest.credits.map((c) => c.subject));
const THREE_LICENCE = readFileSync(new URL('../vendor/three/LICENSE', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';
const CHANGES = 'Sampled to points; textures and colours not used.';
const TYPES = { js: 'text/javascript', json: 'application/json', html: 'text/html', pts: 'application/octet-stream', txt: 'text/plain' };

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

async function download(page) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#download').click()]);
  expect(file.suggestedFilename()).toBe('particle-sculpture.zip');
  return new Uint8Array(readFileSync(await file.path()));
}

const text = (bytes) => new TextDecoder().decode(bytes);

test('the export panel shows the snippet and downloads a complete bundle', async ({ page }) => {
  await open(page);
  await page.locator('#upload-a').setInputFiles({ name: 'circle.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await expect(page.locator('#status')).toContainText('circle.svg', { timeout: 20000 });
  await page.locator('#glyphs [data-glyph="ring"]').click();

  await page.locator('#export').click();
  await expect(page.locator('#export-panel')).toBeVisible();
  await expect(page.locator('#snippet')).toContainText('<particle-sculpture config="sculpture.json">');

  const bytes = await download(page);
  const entries = listZip(bytes);
  // slot A is an upload (no credit), slot B is the credited lightbulb
  expect(entries.map((e) => e.name)).toEqual(['particle-sculpture.js', 'sculpture.json', 'subject-a.pts', 'subject-b.pts', 'poster.png', 'CREDITS.txt', 'LICENSES.txt']);
  const data = Object.fromEntries(readZip(bytes).map((f) => [f.name, f.data]));
  const config = JSON.parse(text(data['sculpture.json']));
  expect(config.subjects).toEqual(['subject-a.pts', 'subject-b.pts']);
  expect(config.glyphs).toEqual(['triangle', 'ring']);
  expect(config.credits.map((c) => c.subject)).toEqual(['lightbulb']);
  expect(decodePts(data['subject-a.pts']).count).toBe(60000);
  expect(decodePts(data['subject-a.pts']).colors).not.toBeNull();
  expect(decodePts(data['subject-b.pts']).count).toBe(20000);
  // the poster the config names is in the zip, and is a PNG
  expect(config.poster).toBe('poster.png');
  expect(config.posterAlt).toBe('Particle sculpture: circle.svg to lightbulb');
  expect([...data[config.poster].slice(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const bulb = manifest.credits.find((c) => c.subject === 'lightbulb');
  expect(text(data['CREDITS.txt'])).toBe(`"${bulb.title}" by ${bulb.author} (${bulb.authorUrl}), ${bulb.source}, licensed under CC BY 4.0 (${LICENCE_URL}). Changes: ${CHANGES}\n`);
  expect(text(data['LICENSES.txt'])).toContain(THREE_LICENCE.trimEnd());
  expect(text(data['LICENSES.txt'])).toContain('three.js');

  await page.locator('#close-export').click();
  await expect(page.locator('#export-panel')).toBeHidden();
  await expect(page.locator('#export')).toBeFocused();
});

test('the panel is a modal dialog: Escape closes it and focus returns to the Export button', async ({ page }) => {
  await open(page);
  await page.locator('#export').focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#export-panel')).toBeVisible();
  expect(await page.locator('#export-panel').evaluate((d) => d.matches(':modal'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#export-panel')).toBeHidden();
  await expect(page.locator('#export')).toBeFocused();
});

test('credits are shown in the panel and travel with the bundle', async ({ page }) => {
  await open(page); // brain and lightbulb, both credited
  await page.locator('#export').click();
  const box = page.locator('#export-credits');
  await expect(box).toBeVisible();
  await expect(box).toContainText('must be shown wherever');
  await expect(box.locator('li')).toHaveCount(2);
  await expect(box).toContainText('"Human brain, Cerebrum & Brainstem" by FrankJohansson (https://sketchfab.com/pranktoy)');
  await expect(box).toContainText(`licensed under CC BY 4.0 (${LICENCE_URL}). Changes: ${CHANGES}`);
  await expect(page.locator('#export-panel')).toContainText('LICENSES.txt');

  const files = Object.fromEntries(readZip(await download(page)).map((f) => [f.name, f.data]));
  const lines = text(files['CREDITS.txt']).trimEnd().split('\n');
  expect(lines).toHaveLength(2);
  expect(lines[0]).toContain('"Human brain, Cerebrum & Brainstem" by FrankJohansson (https://sketchfab.com/pranktoy), https://sketchfab.com/');
  for (const line of lines) {
    expect(line).toContain(`(${LICENCE_URL})`);
    expect(line).toContain(`Changes: ${CHANGES}`);
  }
  const config = JSON.parse(text(files['sculpture.json']));
  expect(config.credits).toEqual(manifest.credits.filter((c) => ['brain', 'lightbulb'].includes(c.subject)));
  for (const c of config.credits) {
    expect(c.licenceUrl).toBe(LICENCE_URL);
    expect(c.changes).toBe(CHANGES);
  }
});

test('with no credited subject there is no CREDITS.txt, no credits field and no credit text', async ({ page }) => {
  const plain = manifest.pairs.find((p) => !credited.has(p.a) && !credited.has(p.b));
  await open(page);
  await page.locator(`#pairs [data-pair="${plain.id}"]`).click();
  await expect(page.locator('#status')).toContainText(`${plain.a} → ${plain.b}`, { timeout: 20000 });
  await page.locator('#export').click();
  await expect(page.locator('#export-credits')).toBeHidden();
  await expect(page.locator('#export-credits')).toBeEmpty();
  const bytes = await download(page);
  expect(listZip(bytes).map((e) => e.name)).toEqual(['particle-sculpture.js', 'sculpture.json', 'subject-a.pts', 'subject-b.pts', 'poster.png', 'LICENSES.txt']);
  expect('credits' in JSON.parse(text(readZip(bytes)[1].data))).toBe(false);
});

test('credits follow a mixed pair: one library subject, one upload', async ({ page }) => {
  await open(page);
  await page.locator('#upload-b').setInputFiles({ name: 'circle.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await expect(page.locator('#status')).toContainText('brain → circle.svg', { timeout: 20000 });
  await page.locator('#export').click();
  await expect(page.locator('#export-credits li')).toHaveCount(1);
  await expect(page.locator('#export-credits')).toContainText('Brain');
});

test('the copy button puts the snippet on the clipboard', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.locator('#export').click();
  await page.locator('#copy').click();
  await expect(page.locator('#copy')).toHaveText('Copied');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  // the Windows clipboard turns line feeds into CR LF
  expect(copied.replaceAll('\r\n', '\n')).toBe(await page.locator('#snippet').textContent());
});

test('the downloaded bundle works on a blank host page that holds only the snippet', async ({ page }) => {
  await open(page);
  await page.locator('#upload-a').setInputFiles({ name: 'circle.svg', mimeType: 'image/svg+xml', buffer: Buffer.from(SVG) });
  await expect(page.locator('#status')).toContainText('circle.svg', { timeout: 20000 });
  await page.locator('#glyphs [data-glyph="ring"]').click();
  await page.locator('#export').click();
  const snippet = await page.locator('#snippet').textContent();
  const bytes = await download(page);

  // Serve the unpacked zip, and nothing from the repo, under /exported/.
  const files = Object.fromEntries(readZip(bytes).map((f) => [f.name, f.data]));
  files['index.html'] = new TextEncoder().encode(
    `<!doctype html><meta charset="utf-8"><style>body{margin:0}particle-sculpture{display:block;height:100vh}</style>\n${snippet}\n`,
  );
  const requested = [];
  await page.route('**/exported/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop() || 'index.html';
    requested.push(name);
    const body = files[name];
    if (!body) return route.fulfill({ status: 404, body: 'not in the bundle' });
    return route.fulfill({ status: 200, contentType: TYPES[name.split('.').pop()], body: Buffer.from(body) });
  });

  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/exported/index.html');
  const element = page.locator('particle-sculpture');
  expect(await element.evaluate((n) => n.ready)).toBe(true);
  await expect.poll(() => element.evaluate((n) => n.sculpture.coverage()), { timeout: 20000 }).toBeGreaterThan(0.005);
  expect(new Set(requested)).toEqual(new Set(['index.html', 'particle-sculpture.js', 'sculpture.json', 'subject-a.pts', 'subject-b.pts']));
  expect(errors).toEqual([]);
});

test('the download button is disabled and the panel says why when there is nothing to export', async ({ page }) => {
  await page.route('**/library/manifest.json', (route) => route.abort());
  await page.goto('/');
  await expect(page.locator('#error')).toHaveText('The library could not be loaded.', { timeout: 20000 });
  await page.locator('#export').click();
  await expect(page.locator('#download')).toBeDisabled();
  await expect(page.locator('#export-error')).toHaveText('Choose two subjects before exporting.');
});

// ---- the panel follows loads that land while it is open ----

// The dialog is modal, so the subject picker behind it is driven from the page.
const choose = (page, id, value) => page.evaluate(([sel, v]) => {
  const select = document.querySelector(sel);
  select.value = v;
  select.dispatchEvent(new Event('change', { bubbles: true }));
}, [id, value]);

test('the credit list follows a subject chosen while the panel is open', async ({ page }) => {
  await open(page);
  await page.locator('#export').click();
  const box = page.locator('#export-credits');
  await expect(box.locator('li')).toHaveCount(2);
  await expect(box).toContainText('credits below must be shown');
  await choose(page, '#subject-a', 'car');
  await expect(page.locator('#status')).toContainText('car → lightbulb', { timeout: 20000 });
  const car = manifest.credits.find((c) => c.subject === 'car');
  await expect(box).toContainText(car.title);
  await expect(box).not.toContainText('Brain by');
  await choose(page, '#subject-b', 'trophy');
  await expect(page.locator('#status')).toContainText('car → trophy', { timeout: 20000 });
  await expect(box.locator('li')).toHaveCount(1);
  await expect(box).toContainText('The model credit below must be shown');
  await expect(box).toContainText('It is also in the bundle');
});

test('the download button enables when the first pair lands while the panel is open', async ({ page }) => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  await page.route('**/library/*.pts', async (route) => { await gate; await route.continue(); });
  await page.goto('/');
  await expect(page.locator('#subject-b option')).not.toHaveCount(0);
  await page.locator('#export').click();
  await expect(page.locator('#download')).toBeDisabled();
  await expect(page.locator('#export-error')).toHaveText('Choose two subjects before exporting.');
  await expect(page.locator('#export-credits')).toBeHidden();
  release();
  await expect(page.locator('#download')).toBeEnabled({ timeout: 20000 });
  await expect(page.locator('#export-error')).toHaveText('');
  await expect(page.locator('#export-credits li')).toHaveCount(1);
});

test('a successful copy or download clears an earlier export error', async ({ page }) => {
  // The system clipboard is shared with the other worker, so this test copies into a stand-in.
  await page.addInitScript(() => {
    window.__copied = [];
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied.push(t); } } });
  });
  await open(page);
  await page.locator('#export').click();
  const error = page.locator('#export-error');
  const fail = () => page.evaluate(() => { document.querySelector('#export-error').textContent = 'Earlier failure.'; });
  await fail();
  await page.locator('#copy').click();
  await expect.poll(() => page.evaluate(() => window.__copied.length)).toBe(1);
  await expect(error).toHaveText('');
  await fail();
  await download(page);
  await expect(error).toHaveText('');
});

test('the download link is in the document when clicked, then removed, and its URL is revoked', async ({ page }) => {
  await page.addInitScript(() => {
    window.__links = { connected: [], created: [], revoked: [] };
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { window.__links.connected.push(this.isConnected); return click.call(this); };
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => { const url = create(blob); window.__links.created.push(url); return url; };
    const revoke = URL.revokeObjectURL;
    URL.revokeObjectURL = (url) => { window.__links.revoked.push(url); return revoke(url); };
  });
  await open(page);
  await page.locator('#export').click();
  await download(page);
  expect(await page.evaluate(() => window.__links.connected)).toEqual([true]);
  await expect.poll(() => page.evaluate(() => window.__links.revoked)).toEqual(await page.evaluate(() => window.__links.created));
  expect(await page.evaluate(() => window.__links.created.length)).toBe(1);
  expect(await page.locator('a[download]').count()).toBe(0);
});
