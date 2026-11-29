import { test, expect } from '@playwright/test';
import { GLYPHS, HOVER_MODES } from '../src/core/config.js';

async function open(page, query = '') {
  await page.goto(`/dev/engine.html${query}`);
  await page.waitForFunction(() => window.ready === true);
}

test('renders a non-blank canvas', async ({ page }) => {
  await open(page);
  expect(await page.evaluate(() => window.sculpture.coverage())).toBeGreaterThan(0.005);
  expect(await page.evaluate(() => window.sculpture.count)).toBe(20000);
});

test('progress 0 and progress 1 look different, for both directions', async ({ page }) => {
  for (const direction of ['down', 'side']) {
    await open(page, `?direction=${direction}`);
    const frames = await page.evaluate(() => {
      const s = window.sculpture;
      s.setProgress(0);
      const a = s.snapshot();
      s.setProgress(1);
      return [a, s.snapshot()];
    });
    expect(frames[0]).not.toBe(frames[1]);
  }
});

test('every glyph draws something', async ({ page }) => {
  for (const glyph of GLYPHS) {
    await open(page, `?glyphs=${glyph}`);
    const cover = await page.evaluate(() => window.sculpture.coverage());
    expect(cover, glyph).toBeGreaterThan(0.002);
  }
});

test('update changes the picture without a reload', async ({ page }) => {
  await open(page);
  const frames = await page.evaluate(() => {
    const s = window.sculpture;
    const a = s.snapshot();
    s.update({ glyphs: ['dot'], glyphSize: 0.04 });
    return [a, s.snapshot()];
  });
  expect(frames[0]).not.toBe(frames[1]);
});

test('reduced motion holds still at a fixed progress', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page);
  const first = await page.evaluate(() => { window.sculpture.setProgress(0.5); return window.sculpture.snapshot(); });
  await page.waitForTimeout(2000);
  const second = await page.evaluate(() => window.sculpture.snapshot());
  expect(second).toBe(first);
});

test('idle rotation advances with real time', async ({ page }) => {
  await open(page);
  const first = await page.evaluate(() => { window.sculpture.update({ idleRotation: true }); return window.sculpture.snapshot(); });
  await page.waitForTimeout(500);
  const second = await page.evaluate(() => window.sculpture.snapshot());
  expect(second).not.toBe(first);
});

// Puts the first particle on the front of the sculpture (z = 0.5, where the depth fade leaves it at full
// strength and size) and every other one far out of view, applies `patch` and returns the width, in CSS
// pixels, of the one glyph that is drawn (its pixels at least half covered).
const glyphExtent = (page, patch) => page.evaluate(async (p) => {
  const s = window.sculpture;
  const n = 60000;
  const positions = new Float32Array(n * 3);
  positions[2] = 0.5;
  for (let i = 1; i < n; i++) positions[i * 3] = 1000;
  const ps = { count: n, positions, colors: null };
  s.setSubjects(ps, ps);
  s.update(p);
  const img = new Image();
  img.src = s.snapshot();
  await img.decode();
  const c = document.createElement('canvas');
  c.width = img.width;
  c.height = img.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let min = Infinity;
  let max = -1;
  let area = 0;
  for (let i = 3; i < d.length; i += 4) {
    if (d[i] < 128) continue;
    area++;
    const x = ((i - 3) / 4) % c.width;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  const css = window.innerWidth / img.width; // the canvas is 100vw wide
  // width: whole pixels across; side: the square root of the covered area, which does not round to pixels
  return { width: max < 0 ? 0 : (max - min + 1) * css, side: Math.sqrt(area) * css };
}, patch);

test('glyphs grow as the particle count falls, by the square root of the ratio', async ({ page }) => {
  await open(page);
  const many = (await glyphExtent(page, { count: 20000, glyphSize: 0.03, glyphs: ['dot'] })).side;
  const few = (await glyphExtent(page, { count: 5000, glyphSize: 0.03, glyphs: ['dot'] })).side;
  expect(few / many).toBeGreaterThan(1.8);
  expect(few / many).toBeLessThan(2.2);
});

for (const scale of [1, 2]) {
  test.describe(`at device pixel ratio ${scale}`, () => {
    test.use({ deviceScaleFactor: scale });
    test('the smallest glyph size still draws glyphs about 5 CSS pixels across', async ({ page }) => {
      await open(page);
      // The ring is the narrowest outlined glyph (about 0.6 of its quad with the stroke, where the
      // triangle is about 0.7), so at the floor it is about 4.8 CSS pixels: 4 or 5 whole pixels at ratio 1.
      const smallest = (await glyphExtent(page, { count: 60000, glyphSize: 0.004, glyphs: ['ring'] })).width;
      expect(smallest).toBeGreaterThanOrEqual(4);
      expect(smallest).toBeLessThan(7);
    });
  });
}

// ---- interaction: hover, scatter and the sweep axis ----

// Replaces the page clock with a virtual one the test controls. `scale` runs it at a multiple of real
// time (0 freezes it, so the breathing and the ripple hold still). While `steps` is above 0, each
// animation frame also advances it by exactly `step` milliseconds and counts `steps` down.
// `frames` counts animation frames.
const virtualClock = (page) => page.addInitScript(() => {
  const realNow = performance.now.bind(performance);
  const realRaf = window.requestAnimationFrame.bind(window);
  const clock = { scale: 1, step: 0, steps: 0, frames: 0, virtual: 0, prev: realNow() };
  window.__clock = clock;
  const sync = () => {
    const r = realNow();
    clock.virtual += (r - clock.prev) * clock.scale;
    clock.prev = r;
    return clock.virtual;
  };
  performance.now = sync;
  window.requestAnimationFrame = (cb) => realRaf(() => {
    clock.frames++;
    if (clock.steps > 0) { clock.steps--; clock.virtual += clock.step; }
    cb(sync());
  });
});

// Opens the engine page with the virtual clock frozen.
async function openFrozen(page, query = '') {
  await virtualClock(page);
  await pixelHelpers(page);
  await open(page, query);
  await page.evaluate(() => { window.__clock.scale = 0; });
}

const frames = (page) => page.evaluate(() => window.__clock.frames);
// Waits, by polling, until `n` more animation frames have run.
async function waitFrames(page, n) {
  const start = await frames(page);
  await expect.poll(() => frames(page), { timeout: 30000 }).toBeGreaterThanOrEqual(start + n);
}

// Pixel helpers that run in the page, so no frame crosses into the test. Each renders a frame first; the
// drawing buffer is still readable in the same task. Regions are [x, y, width, height] as fractions of
// the canvas from its top left; no region means the whole canvas.
const pixelHelpers = (page) => page.addInitScript(() => {
  const kept = {};
  const read = (r) => {
    window.sculpture.snapshot();
    const gl = document.getElementById('c').getContext('webgl2');
    const W = gl.drawingBufferWidth;
    const H = gl.drawingBufferHeight;
    const [x, y, w, h] = r ? r.map((v, i) => Math.round(v * (i % 2 ? H : W))) : [0, 0, W, H];
    const px = new Uint8Array(w * h * 4);
    gl.readPixels(x, H - y - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
    return px;
  };
  window.__px = {
    keep(name) { kept[name] = read(null); },
    // the fraction of pixels whose colour or alpha differs from the kept frame by more than 8 in any channel
    changedFrom(name) {
      const a = read(null);
      const b = kept[name];
      let n = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (Math.abs(a[i] - b[i]) > 8 || Math.abs(a[i + 1] - b[i + 1]) > 8
          || Math.abs(a[i + 2] - b[i + 2]) > 8 || Math.abs(a[i + 3] - b[i + 3]) > 8) n++;
      }
      return n / (a.length / 4);
    },
    // the mean alpha of a region, 0 to 1
    ink(region) {
      const px = read(region);
      let sum = 0;
      for (let i = 3; i < px.length; i += 4) sum += px[i];
      return sum / (px.length / 4) / 255;
    },
  };
});

const keep = (page, name) => page.evaluate((n) => window.__px.keep(n), name);
const changedFrom = (page, name) => page.evaluate((n) => window.__px.changedFrom(n), name);
const ink = (page, region) => page.evaluate((r) => window.__px.ink(r), region);

// Regions as [x, y, width, height], fractions of the canvas from its top left. The page is 1280 by 720.
const CENTRE = [0.47, 0.44, 0.06, 0.12];
const NEAR_POINTER = [0.47, 0.19, 0.06, 0.12]; // around (640, 180), half a unit above the centre

test('when the pointer leaves, the hover fades where it was and nothing pops at the centre', async ({ page }) => {
  await openFrozen(page, '?hover=repel');
  await page.evaluate(() => { window.sculpture.update({ hover: { radius: 0.25 } }); window.sculpture.setProgress(0); });
  await waitFrames(page, 3);
  // A: the settled frame before the pointer ever entered
  await keep(page, 'A');
  const centreA = await ink(page, CENTRE);
  const nearA = await ink(page, NEAR_POINTER);
  expect(centreA).toBeGreaterThan(0.1);
  expect(nearA).toBeGreaterThan(0.1);

  await page.mouse.move(640, 180);
  // the repel clears a hole around the pointer
  await expect.poll(async () => ink(page, NEAR_POINTER), { timeout: 30000 }).toBeLessThan(nearA * 0.5);
  await waitFrames(page, 40);
  const centreHovered = await ink(page, CENTRE);
  expect(Math.abs(centreHovered - centreA)).toBeLessThan(centreA * 0.25);

  await page.evaluate(() => document.getElementById('c').dispatchEvent(new PointerEvent('pointerleave')));
  const left = await frames(page);
  const seen = [];
  while ((await frames(page)) < left + 60) {
    seen.push(await ink(page, CENTRE));
  }
  expect(seen.length).toBeGreaterThan(2);
  for (const c of seen) expect(Math.abs(c - centreA), `centre ink ${seen.map((v) => v.toFixed(3)).join(' ')} vs ${centreA.toFixed(3)}`).toBeLessThan(centreA * 0.25);
  // settled: the tilt has eased back and the hover has gone, so the frame is A again
  await expect.poll(async () => changedFrom(page, 'A'), { timeout: 30000 }).toBeLessThan(0.005);
});

test('each hover mode changes the frame under the pointer', async ({ page }) => {
  test.setTimeout(150000);
  for (const mode of HOVER_MODES) {
    await openFrozen(page, `?hover=${mode}`);
    // A near-white palette with one accent: a white ripple ring would barely change these pixels, the
    // palette's second colour does.
    await page.evaluate(() => window.sculpture.update({ palette: ['#fbfaf8', '#ff3b30', '#fbfaf8', '#fbfaf8'], hover: { radius: 1 } }));
    await waitFrames(page, 3);
    await keep(page, 'before');
    await page.mouse.move(640, 360); // the centre: no tilt, so only the hover changes the frame
    await waitFrames(page, 60);
    expect(await changedFrom(page, 'before'), mode).toBeGreaterThan(0.001);
    await page.mouse.move(0, 0);
  }
});

test('a click scatters the particles, and they return to the settled frame', async ({ page }) => {
  await openFrozen(page);
  await waitFrames(page, 3);
  await keep(page, 'settled');
  // down and up in place, with no pointer move, so there is no hover
  await page.evaluate(() => {
    const c = document.getElementById('c');
    const at = { clientX: 640, clientY: 360, bubbles: true, isPrimary: true, pointerId: 1 };
    c.dispatchEvent(new PointerEvent('pointerdown', at));
    c.dispatchEvent(new PointerEvent('pointerup', at));
  });
  expect(await changedFrom(page, 'settled')).toBeGreaterThan(0.01);
  // Advance the clock by exactly one period of the breathing (2 pi / 0.8 seconds) in 160 even frames,
  // long enough for the scatter to die away and leaving the breathing where it was.
  await page.evaluate(() => { window.__clock.step = (2 * Math.PI / 0.8) * 1000 / 160; window.__clock.steps = 160; });
  await expect.poll(() => page.evaluate(() => window.__clock.steps), { timeout: 60000 }).toBe(0);
  await waitFrames(page, 2);
  expect(await changedFrom(page, 'settled')).toBeLessThan(0.005);
});

test('the sweep axis matters: mid-morph, down and side give different frames', async ({ page }) => {
  await openFrozen(page);
  const [down, side] = await page.evaluate(() => {
    const s = window.sculpture;
    s.setProgress(0.3);
    const a = s.snapshot();
    s.update({ direction: 'side' });
    return [a, s.snapshot()];
  });
  expect(down).not.toBe(side);
});

test("the colour ripple's ring takes the palette's second colour", async ({ page }) => {
  await openFrozen(page, '?hover=ripple');
  // A sphere whose own colours are all near-white, drawn in them, so only the ring's colour can differ.
  await page.evaluate(() => {
    const n = 20000;
    const positions = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = (i + 0.5) / n;
      const z = 1 - 2 * u;
      const r = Math.sqrt(1 - z * z);
      const a = i * 2.399963;
      positions.set([r * Math.cos(a), r * Math.sin(a), z], i * 3);
    }
    const ps = { count: n, positions, colors: new Uint8Array(n * 3).fill(250) };
    window.sculpture.setSubjects(ps, ps);
    window.sculpture.update({ useSubjectColors: true, palette: ['#fbfaf8', '#ff3b30'], hover: { radius: 1 } });
  });
  await waitFrames(page, 3);
  await keep(page, 'before');
  await page.mouse.move(640, 360);
  await waitFrames(page, 60);
  expect(await changedFrom(page, 'before')).toBeGreaterThan(0.001);
});

test('swirl keeps the particles near the pointer moving while it hovers', async ({ page }) => {
  await openFrozen(page, '?hover=swirl');
  await page.mouse.move(640, 360);
  await waitFrames(page, 80); // the hover has reached full strength
  await keep(page, 'hovered');
  // One period of the breathing later, a fixed twist would give the same frame; an orbit does not.
  await page.evaluate(() => { window.__clock.step = (2 * Math.PI / 0.8) * 1000 / 160; window.__clock.steps = 160; });
  await expect.poll(() => page.evaluate(() => window.__clock.steps), { timeout: 60000 }).toBe(0);
  expect(await changedFrom(page, 'hovered')).toBeGreaterThan(0.002);
});

test('with reduced motion, hovering does not move anything', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openFrozen(page, '?hover=swirl');
  await waitFrames(page, 3);
  await keep(page, 'before');
  await page.mouse.move(640, 360);
  await waitFrames(page, 60);
  expect(await changedFrom(page, 'before')).toBe(0);
});

// ---- updates rebuild the particle buffers only when they must ----

test('a uniform-only update keeps the particle buffers; a count change replaces them', async ({ page }) => {
  // Counts the WebGL buffers created, which happens when the particle geometry is (re)built.
  await page.addInitScript(() => {
    window.__buffers = 0;
    const create = WebGL2RenderingContext.prototype.createBuffer;
    WebGL2RenderingContext.prototype.createBuffer = function () { window.__buffers++; return create.call(this); };
  });
  await open(page);
  const created = (patch) => page.evaluate((p) => {
    const s = window.sculpture;
    s.snapshot();
    const before = window.__buffers;
    s.update(p);
    s.snapshot();
    return window.__buffers - before;
  }, patch);
  for (const patch of [{ glyphSize: 0.03 }, { hover: { radius: 0.8 } }, { direction: 'side' }, { background: '#223344' }, { hover: { mode: 'swirl' } }, { idleRotation: true }]) {
    expect(await created(patch), JSON.stringify(patch)).toBe(0);
  }
  for (const patch of [{ count: 5000 }, { glyphs: ['dot'] }, { palette: ['#ff0000'] }]) {
    expect(await created(patch), JSON.stringify(patch)).toBeGreaterThan(0);
  }
  // the same count again changes nothing
  expect(await created({ count: 5000 })).toBe(0);
});
