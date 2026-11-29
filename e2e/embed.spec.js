import { test, expect } from '@playwright/test';

const el = 'particle-sculpture';

test('down mode renders and scrubs with scroll', async ({ page }) => {
  await page.goto('/e2e/host-down.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  expect(await page.locator(el).evaluate((n) => n.sculpture.coverage())).toBeGreaterThan(0.005);
  expect(await page.locator(el).evaluate((n) => n.progress)).toBe(0);
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => page.locator(el).evaluate((n) => n.progress)).toBe(1);
  await expect(page.locator(`${el} .nav`)).toBeHidden();
});

test('side mode moves with the arrow buttons', async ({ page }) => {
  await page.goto('/e2e/host-side.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  await page.locator(`${el} button[data-go="1"]`).click();
  await expect.poll(() => page.locator(el).evaluate((n) => n.progress), { timeout: 20000 }).toBe(1);
  await page.locator(`${el} button[data-go="0"]`).click();
  await expect.poll(() => page.locator(el).evaluate((n) => n.progress), { timeout: 20000 }).toBe(0);
});

test('the progress property drives the sculpture', async ({ page }) => {
  await page.goto('/e2e/host-side.html');
  await page.locator(el).evaluate((n) => n.ready);
  expect(await page.locator(el).evaluate((n) => { n.progress = 0.4; return n.sculpture.progress; })).toBeCloseTo(0.4);
});

test('a missing point file shows the poster and logs one error', async ({ page }) => {
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' && m.text().includes('[particle-sculpture]')) errors.push(m.text()); });
  await page.goto('/e2e/host-broken.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(false);
  await expect(page.locator(`${el} img`)).toBeVisible();
  await expect(page.locator(`${el} canvas`)).toBeHidden();
  expect(errors.length).toBe(1);
});

// ---- helpers for pages that start with no element (host-blank.html) ----

const ours = (errors) => (m) => { if (m.type() === 'error' && m.text().includes('[particle-sculpture]')) errors.push(m.text()); };

async function mount(page, config) {
  await page.goto('/e2e/host-blank.html');
  await page.evaluate((c) => {
    const n = document.createElement('particle-sculpture');
    n.setAttribute('config', c);
    n.style.height = '100vh';
    document.body.append(n);
  }, config);
}

for (const [name, config] of [
  ['the config URL returns 404', 'fixtures/does-not-exist.json'],
  ['the config is invalid JSON', 'fixtures/invalid.json'],
  ['a subject file is corrupt', 'fixtures/corrupt.json'],
]) {
  test(`error path: ${name}`, async ({ page }) => {
    const errors = [];
    page.on('console', ours(errors));
    await mount(page, config);
    expect(await page.locator(el).evaluate((n) => n.ready)).toBe(false);
    await expect(page.locator(`${el} canvas`)).toBeHidden();
    expect(errors.length).toBe(1);
  });
}

test('the poster loads and is resolved relative to the config file, with its alt text', async ({ page }) => {
  await page.goto('/e2e/host-broken.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(false);
  const img = page.locator(`${el} img`);
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((i) => i.naturalWidth)).toBeGreaterThan(0);
  expect(await img.evaluate((i) => i.src)).toMatch(/\/e2e\/fixtures\/poster\.svg$/);
  await expect(img).toHaveAttribute('alt', 'A red circle');
});

test('down mode: mid-scroll progress is strictly between 0.2 and 0.8 and the stage stays pinned', async ({ page }) => {
  await page.goto('/e2e/host-down.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  // host starts at 50vh and is 300vh tall: scrolling to 150vh is the middle of its track
  await page.evaluate(() => scrollTo(0, innerHeight * 1.5));
  await expect.poll(() => page.locator(el).evaluate((n) => n.progress)).toBeGreaterThan(0.2);
  expect(await page.locator(el).evaluate((n) => n.progress)).toBeLessThan(0.8);
  const top = await page.locator(el).evaluate((n) => n.shadowRoot.querySelector('.stage').getBoundingClientRect().top);
  expect(Math.abs(top)).toBeLessThanOrEqual(1);
});

test('lifecycle: removing the element before the load finishes leaves no sculpture', async ({ page }) => {
  const errors = [];
  const pageErrors = [];
  page.on('console', ours(errors));
  page.on('pageerror', (e) => pageErrors.push(e));
  await page.goto('/e2e/host-blank.html');
  await page.evaluate(() => {
    const n = document.createElement('particle-sculpture');
    n.setAttribute('config', 'fixtures/side.json');
    n.style.height = '100vh';
    document.body.append(n);
    n.remove();
    window.__removed = n;
  });
  // a second element loading the same files gives the aborted one ample time to misbehave
  await page.evaluate(() => {
    const n = document.createElement('particle-sculpture');
    n.setAttribute('config', 'fixtures/side.json');
    n.style.height = '100vh';
    document.body.append(n);
  });
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  expect(await page.evaluate(() => window.__removed.sculpture)).toBeNull();
  expect(errors).toEqual([]);
  expect(pageErrors).toEqual([]);
});

test('lifecycle: reconnecting after a disconnect loads once and works', async ({ page }) => {
  await mount(page, 'fixtures/side.json');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  await page.locator(el).evaluate((n) => { window.__n = n; n.remove(); document.body.append(n); });
  expect(await page.evaluate(() => window.__n.ready)).toBe(true);
  expect(await page.evaluate(() => window.__n.sculpture.coverage())).toBeGreaterThan(0.005);
});

test('lifecycle: changing the config attribute reloads, and ready follows the latest load', async ({ page }) => {
  await page.goto('/e2e/host-down.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  await expect(page.locator(`${el} .nav`)).toBeHidden();
  await page.locator(el).evaluate((n) => n.setAttribute('config', 'fixtures/side.json'));
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  await expect(page.locator(`${el} .nav`)).toBeVisible();
  expect(await page.locator(el).evaluate((n) => n.sculpture.coverage())).toBeGreaterThan(0.005);
  await page.locator(el).evaluate((n) => n.setAttribute('config', 'fixtures/down.json'));
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  await expect(page.locator(`${el} .nav`)).toBeHidden();
});

test('lifecycle: a progress set before the sculpture exists is applied once it loads', async ({ page }) => {
  await mount(page, 'fixtures/down.json');
  await page.locator(el).evaluate((n) => { n.progress = 1; });
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  expect(await page.locator(el).evaluate((n) => n.progress)).toBe(1);
});

test('side mode: setting progress updates the buttons and the next click starts from it', async ({ page }) => {
  await page.goto('/e2e/host-side.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  const prev = page.locator(`${el} button[data-go="0"]`);
  const next = page.locator(`${el} button[data-go="1"]`);
  await expect(prev).toBeDisabled();
  await expect(next).toBeEnabled();
  await page.locator(el).evaluate((n) => { n.progress = 1; });
  await expect(next).toBeDisabled();
  await expect(prev).toBeEnabled();
  await page.locator(el).evaluate((n) => {
    window.__seen = [];
    const s = n.sculpture;
    const orig = s.setProgress.bind(s);
    s.setProgress = (p) => { window.__seen.push(p); orig(p); };
  });
  await prev.click();
  await expect.poll(() => page.locator(el).evaluate((n) => n.progress), { timeout: 20000 }).toBe(0);
  const seen = await page.evaluate(() => window.__seen);
  expect(seen.length).toBeGreaterThan(1);
  expect(seen[0]).toBeGreaterThan(0.5);
  await expect(prev).toBeDisabled();
});

test('side mode: arrow keys on the focused host go to the two subjects; stage allows vertical pan', async ({ page }) => {
  await page.goto('/e2e/host-side.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  expect(await page.locator(el).getAttribute('tabindex')).toBe('0');
  expect(await page.locator(el).evaluate((n) => getComputedStyle(n.shadowRoot.querySelector('.stage')).touchAction)).toBe('pan-y');
  await page.locator(el).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => page.locator(el).evaluate((n) => n.progress), { timeout: 20000 }).toBe(1);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(() => page.locator(el).evaluate((n) => n.progress), { timeout: 20000 }).toBe(0);
});

test('down mode host is not made focusable', async ({ page }) => {
  await page.goto('/e2e/host-down.html');
  expect(await page.locator(el).evaluate((n) => n.ready)).toBe(true);
  expect(await page.locator(el).getAttribute('tabindex')).toBeNull();
});

// ---- strict CSP, several elements on one page, and the WebGL probe ----

test('under a strict CSP the element is styled, fills its container and loads', async ({ page }) => {
  const violations = [];
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) violations.push(m.text()); });
  await page.goto('/e2e/host-csp.html');
  const element = page.locator(el);
  expect(await element.evaluate((n) => n.ready)).toBe(true);
  const width = await element.evaluate((n) => n.shadowRoot.querySelector('canvas').getBoundingClientRect().width);
  expect(width).toBe(640);
  expect(await element.evaluate((n) => n.shadowRoot.querySelector('canvas').getBoundingClientRect().height)).toBe(400);
  await expect(page.locator(`${el} .nav`)).toBeVisible();
  expect(await element.evaluate((n) => n.sculpture.coverage())).toBeGreaterThan(0.005);
  expect(violations).toEqual([]);
});

test('two elements on one page both draw, and each keeps its own progress', async ({ page }) => {
  // Records the WebGL probes: WebGL 2 contexts made on canvases that are not in a document.
  await page.addInitScript(() => {
    window.__probes = [];
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
      const ctx = getContext.call(this, type, ...rest);
      if (type === 'webgl2' && !this.isConnected && !(this.getRootNode() instanceof ShadowRoot)) window.__probes.push(ctx);
      return ctx;
    };
  });
  await page.goto('/e2e/host-two.html');
  const side = page.locator('#side');
  const down = page.locator('#down');
  expect(await side.evaluate((n) => n.ready)).toBe(true);
  expect(await down.evaluate((n) => n.ready)).toBe(true);
  expect(await side.evaluate((n) => n.sculpture.coverage())).toBeGreaterThan(0.005);
  expect(await down.evaluate((n) => n.sculpture.coverage())).toBeGreaterThan(0.005);
  await expect(page.locator('#side .nav')).toBeVisible();
  await expect(page.locator('#down .nav')).toBeHidden();

  const downBefore = await down.evaluate((n) => n.progress);
  await side.evaluate((n) => { n.progress = 1; });
  expect(await side.evaluate((n) => n.progress)).toBe(1);
  expect(await down.evaluate((n) => n.progress)).toBe(downBefore);
  await down.evaluate((n) => { n.progress = 0.6; });
  expect(await down.evaluate((n) => n.progress)).toBeCloseTo(0.6);
  expect(await side.evaluate((n) => n.progress)).toBe(1);
  // scrolling drives the down element only
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await expect.poll(() => down.evaluate((n) => n.progress)).toBe(1);
  expect(await side.evaluate((n) => n.progress)).toBe(1);
  await side.evaluate((n) => { n.progress = 0; });
  expect(await down.evaluate((n) => n.progress)).toBe(1);

  // WebGL was probed once for the page, and the probe's context was released
  const probes = await page.evaluate(() => window.__probes.map((gl) => gl && gl.isContextLost()));
  expect(probes).toEqual([true]);
});
