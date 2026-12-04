import { test, expect } from '@playwright/test';

test.use({ launchOptions: { args: ['--disable-3d-apis'] } });

// The Fine-tune sections start folded; these tests work the controls inside them, so unfold them all.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { for (const d of document.querySelectorAll('details')) d.open = true; }));
});

test('without WebGL the element shows the poster, logs one error and does not throw', async ({ page }) => {
  const pageErrors = [];
  const errors = [];
  page.on('pageerror', (e) => pageErrors.push(e));
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('[particle-sculpture]')) errors.push(m.text()); });
  await page.goto('/e2e/host-broken.html');
  expect(await page.locator('particle-sculpture').evaluate((n) => n.ready)).toBe(false);
  await expect(page.locator('particle-sculpture canvas')).toBeHidden();
  const img = page.locator('particle-sculpture img');
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  expect(errors.length).toBe(1);
  expect(pageErrors).toEqual([]);
});

test('the studio without WebGL says so and still builds its controls', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#error')).toHaveText('This browser cannot show the preview (WebGL is not available).');
  await expect(page.locator('#glyphs [data-glyph]')).toHaveCount(10);
  await expect(page.locator('#palettes button')).not.toHaveCount(0);
  await expect(page.locator('#hover-mode option')).not.toHaveCount(0);
});
