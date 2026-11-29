import { readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sampleSubject } from '../src/samplers/procedural.js';
import { normalise, rotatePointSet } from '../src/core/pointset.js';
import { encodePts } from '../src/core/pts.js';

// Opens headless Chromium on tools/bake.html so files are sampled by the studio's own samplers.
// Reuse one baker for many files; close it when done.
export async function openBaker() {
  const { chromium } = await import('@playwright/test');
  const { startServer } = await import('./serve.mjs');
  const server = await startServer(0);
  let browser;
  try {
    browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(`http://localhost:${server.address().port}/tools/bake.html`);
    await page.waitForFunction(() => window.ready === true);
    return {
      async bakeFile(path, count, rotate) {
        const data = (await readFile(path)).toString('base64');
        const base64 = await page.evaluate(([n, d, c, r]) => window.bake(n, d, c, r), [basename(path), data, count, rotate]);
        return new Uint8Array(Buffer.from(base64, 'base64'));
      },
      async close() {
        await browser.close();
        server.close();
      },
    };
  } catch (err) {
    await browser?.close();
    server.close();
    throw err;
  }
}

export async function bake(input, count = 20000, { rotate = [0, 0, 0], baker } = {}) {
  if (input.startsWith('procedural:')) {
    let ps = sampleSubject(input.slice('procedural:'.length), count);
    // Rotation moves the bounding box off-centre, so the result is normalised again.
    if (rotate.some((d) => d !== 0)) ps = normalise(rotatePointSet(ps, rotate));
    return encodePts(ps);
  }
  if (baker) return baker.bakeFile(input, count, rotate);
  const own = await openBaker();
  try {
    return await own.bakeFile(input, count, rotate);
  } finally {
    await own.close();
  }
}

function parseArgs(args) {
  const opts = { count: 20000, rotate: [0, 0, 0] };
  const positional = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--count') opts.count = Number(args[++i]);
    else if (args[i] === '--rotate') opts.rotate = String(args[++i]).split(',').map(Number);
    else positional.push(args[i]);
  }
  const valid = positional.length === 2 && Number.isInteger(opts.count) && opts.count > 0
    && opts.rotate.length === 3 && opts.rotate.every(Number.isFinite);
  return valid ? { input: positional[0], output: positional[1], ...opts } : null;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = parseArgs(process.argv.slice(2));
  if (!args) {
    console.error('Usage: npm run bake -- <procedural:name | file> <output.pts> [--count N] [--rotate x,y,z]');
    process.exit(1);
  }
  const bytes = await bake(args.input, args.count, { rotate: args.rotate });
  await writeFile(args.output, bytes);
  console.log(`Wrote ${args.output} (${bytes.length} bytes, ${args.count} points)`);
}
