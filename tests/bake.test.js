import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bake } from '../tools/bake.mjs';
import { decodePts } from '../src/core/pts.js';

const extent = (ps, k) => {
  let min = Infinity;
  let max = -Infinity;
  for (let i = k; i < ps.positions.length; i += 3) {
    min = Math.min(min, ps.positions[i]);
    max = Math.max(max, ps.positions[i]);
  }
  return max - min;
};

test('bakes a procedural subject', async () => {
  const ps = decodePts(await bake('procedural:brain', 500));
  assert.equal(ps.count, 500);
  assert.equal(ps.colors, null);
});

test('rejects an unknown procedural subject', async () => {
  await assert.rejects(bake('procedural:nope', 10), /Unknown subject: nope/);
});

test('rotates the sampled subject before encoding', async () => {
  // The key lies along x; turned 90 degrees about z it lies along y.
  const plain = decodePts(await bake('procedural:key', 2000));
  const turned = decodePts(await bake('procedural:key', 2000, { rotate: [0, 0, 90] }));
  assert.ok(extent(plain, 0) > 2 * extent(plain, 1));
  assert.ok(extent(turned, 1) > 2 * extent(turned, 0));
});

test('bakes a 3D file in the browser, with rotation', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bake-'));
  try {
    // A thin slab: long in x, short in y and z.
    const obj = join(dir, 'slab.obj');
    writeFileSync(obj, [
      'v -1 -0.1 -0.1', 'v 1 -0.1 -0.1', 'v 1 0.1 -0.1', 'v -1 0.1 -0.1',
      'v -1 -0.1 0.1', 'v 1 -0.1 0.1', 'v 1 0.1 0.1', 'v -1 0.1 0.1',
      'f 1 2 3 4', 'f 5 6 7 8', 'f 1 2 6 5', 'f 4 3 7 8', 'f 1 4 8 5', 'f 2 3 7 6', '',
    ].join('\n'));
    const plain = await bake(obj, 1000);
    assert.equal(plain.length, 6009);
    const ps = decodePts(plain);
    assert.equal(ps.count, 1000);
    assert.ok(extent(ps, 0) > 1.8);
    const turned = decodePts(await bake(obj, 1000, { rotate: [0, 90, 0] }));
    assert.ok(extent(turned, 2) > 1.8);
    assert.ok(extent(turned, 0) < 0.4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
