import { test, expect } from '@playwright/test';

// The front page as a visitor first meets it: the introduction over the preview, the folded panel,
// the phone sheet, the keyboard, and a clean network log.
async function start(page, url = '/') {
  await page.goto(url);
  await expect(page.locator('#status')).toContainText('particles', { timeout: 20000 });
}
const progress = (page) => page.evaluate(() => window.__sculpture.progress);

test('the page loads without failed requests, console errors or requests to other sites', async ({ page }) => {
  const failed = [];
  const errors = [];
  const elsewhere = [];
  page.on('response', (r) => { if (r.status() >= 400) failed.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => failed.push(`failed ${r.url()}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { if (!r.url().startsWith('http://localhost') && !r.url().startsWith('http://127.0.0.1') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) elsewhere.push(r.url()); });
  await start(page);
  await expect(page.locator('#pairs .thumb').first()).toBeVisible();
  expect((await page.request.get('/favicon.svg')).status()).toBe(200);
  expect(failed).toEqual([]);
  expect(errors).toEqual([]);
  expect(elsewhere).toEqual([]);
});

test('the introduction shows the title, tagline and two buttons, and goes on the first interaction', async ({ page }) => {
  await start(page);
  const hero = page.locator('#hero');
  await expect(hero).toBeVisible();
  await expect(hero.locator('.hero-title')).toHaveText('Particle Studio');
  await expect(hero.locator('.hero-tagline')).toHaveText('Morph any two shapes into a scroll-driven particle sculpture, then export it for your site.');
  await expect(hero.getByRole('button')).toHaveText(['Try a preset', 'Export bundle']);
  await page.locator('#preview').click({ position: { x: 300, y: 400 } });
  await expect(hero).toBeHidden();
});

test('Try a preset moves to the presets and Export bundle opens the export dialog', async ({ page }) => {
  await start(page);
  await page.locator('#hero-preset').click();
  await expect(page.locator('#pairs button').first()).toBeFocused();
  await expect(page.locator('#hero')).toBeHidden();

  await start(page);
  await page.locator('#hero-export').click();
  await expect(page.locator('#export-panel')).toBeVisible();
  await expect(page.locator('#copy')).toHaveText('Copy embed snippet');
  await expect(page.locator('.bundle-note')).toContainText('In the bundle:');
});

test('the panel opens on Start here with the fine-tune sections folded, and each unfolds', async ({ page }) => {
  await start(page);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Start here', 'Fine-tune']);
  await expect(page.locator('.fold > summary')).toHaveText(['Glyph', 'Colour', 'Density and size', 'Transition', 'Interaction']);
  for (const id of ['#glyphs', '#grouping', '#count', '#duration', '#hover-mode']) await expect(page.locator(id)).toBeHidden();
  await page.locator('.fold > summary', { hasText: 'Colour' }).click();
  await expect(page.locator('#grouping')).toBeVisible();
  await expect(page.getByText('Colour band size')).toBeVisible();
  await expect(page.getByText('Band detail')).toHaveCount(0);
});

test('a wider colour band size means a lower colour scale', async ({ page }) => {
  await start(page);
  await page.locator('.fold > summary', { hasText: 'Colour' }).click();
  await expect(page.locator('#bands')).toHaveValue('4.8'); // the default colour scale, 1.6, seen from the other end
  await page.locator('#bands').fill('6');
  const scale = () => page.evaluate(async () => (await import('/src/studio/studio.js')).state.config.colorScale);
  await expect.poll(scale).toBe(0.4);
  await page.locator('#bands').fill('0.4');
  await expect.poll(scale).toBe(6);
});

test('each preset tile carries two thumbnails and its name', async ({ page }) => {
  await start(page);
  const tile = page.locator('#pairs [data-pair="seed-tree"]');
  await expect(tile.locator('canvas.thumb')).toHaveCount(2);
  await expect(tile.locator('.pair-route')).toHaveText('seed → tree');
  expect(await tile.locator('.pair-route').evaluate((n) => parseFloat(getComputedStyle(n).fontSize))).toBeGreaterThanOrEqual(14);
});

test('no text on the page is smaller than 12px', async ({ page }) => {
  await start(page);
  await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
  await page.locator('#export').click();
  const small = await page.evaluate(() => {
    const found = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement;
      if (!node.textContent.trim() || el.closest('script, style, .visually-hidden, option')) continue;
      const size = parseFloat(getComputedStyle(el).fontSize);
      if (size < 12) found.push(`${size}px "${node.textContent.trim().slice(0, 30)}"`);
    }
    return found;
  });
  expect(small).toEqual([]);
});

test('the credit links to Shirlaw AI and to booking a chat', async ({ page }) => {
  await start(page);
  await expect(page.getByRole('link', { name: 'Shirlaw AI' })).toHaveAttribute('href', 'https://shirlaw.com.au');
  await expect(page.getByRole('link', { name: 'Book a free chat' })).toHaveAttribute('href', /^https:\/\/shirlaw\.com\.au\//);
});

test('the opening morph plays there and back once, then stops by itself', async ({ page }) => {
  await page.goto('/?autoplay=1');
  await expect(page.locator('#status')).toContainText('particles', { timeout: 20000 });
  await page.evaluate(() => { const d = document.querySelector('#duration'); d.value = '2'; d.dispatchEvent(new Event('input')); });
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Pause transition', { timeout: 30000 });
  await expect.poll(() => progress(page), { timeout: 30000 }).toBe(1);
  await expect(page.locator('#play')).toHaveAttribute('aria-label', 'Play transition', { timeout: 30000 });
  expect(await progress(page)).toBe(0);
  await page.waitForTimeout(2000);
  expect(await progress(page)).toBe(0); // it does not start again
  await expect(page.locator('#hero')).toBeVisible(); // playing by itself is not an interaction
});

test('the keyboard reaches the introduction, the stage controls, the presets and the folded sections in order', async ({ page }) => {
  await start(page);
  const focused = () => page.evaluate(() => {
    const el = document.activeElement;
    return el.id || el.dataset.pair || el.textContent.trim();
  });
  const seen = [];
  for (let i = 0; i < 8; i++) { await page.keyboard.press('Tab'); seen.push(await focused()); }
  expect(seen).toEqual(['hero-preset', 'hero-export', 'play', 'show-a', 'show-b', 'Guide', 'brain-lightbulb', 'seed-tree']);
  await expect(page.locator('#hero')).toBeVisible(); // Tab alone does not dismiss it

  const summary = page.locator('.fold > summary', { hasText: 'Glyph' });
  await summary.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('#glyphs')).toBeVisible();
  await page.keyboard.press('Tab');
  expect(await page.evaluate(() => document.activeElement.dataset.glyph)).toBe('triangle');
});

test('with reduced motion the introduction goes at once and the slow rotation holds still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await start(page);
  const before = await page.evaluate(() => window.__sculpture.snapshot());
  await page.waitForTimeout(1200);
  expect(await page.evaluate(() => window.__sculpture.snapshot())).toBe(before);
  await page.locator('#preview').click({ position: { x: 300, y: 400 } });
  await expect(page.locator('#hero')).toBeHidden({ timeout: 300 });
});

test.describe('on a 390px phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test('the introduction fits the preview, and the sheet opens from Try a preset', async ({ page }) => {
    await start(page);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    const stage = await page.locator('.stage').boundingBox();
    for (const id of ['#hero-preset', '#hero-export', '#play']) {
      const box = await page.locator(id).boundingBox();
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
      expect(box.y + box.height).toBeLessThanOrEqual(stage.y + stage.height);
      expect(box.height).toBeGreaterThanOrEqual(44);
    }
    const actions = await page.locator('.hero-actions').boundingBox();
    const transport = await page.locator('#transport').boundingBox();
    expect(actions.y + actions.height).toBeLessThanOrEqual(transport.y); // the two do not overlap

    await expect(page.locator('#studio')).toHaveAttribute('data-sheet', 'peek');
    await page.locator('#hero-preset').tap();
    await expect(page.locator('#studio')).toHaveAttribute('data-sheet', 'open');
    await expect(page.locator('#pairs button').first()).toBeInViewport();
    await page.locator('#sheet-toggle').tap();
    await expect(page.locator('#studio')).toHaveAttribute('data-sheet', 'peek');
    await expect(page.locator('#export')).toBeInViewport();
    await expect(page.getByRole('link', { name: 'Book a free chat' })).toBeInViewport();
  });
});
