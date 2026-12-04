import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildThumbs, thumbnail, SIZE } from '../tools/build-thumbs.mjs';

const read = (name) => JSON.parse(readFileSync(new URL(`../library/${name}`, import.meta.url), 'utf8'));

test('library/thumbs.json is up to date with the shapes (run "npm run thumbs" if not)', async () => {
  assert.deepEqual(read('thumbs.json'), await buildThumbs());
});

test('every shape a preset uses has a thumbnail of the right length', () => {
  const thumbs = read('thumbs.json');
  for (const pair of read('manifest.json').pairs) {
    for (const name of [pair.a, pair.b]) assert.equal(thumbs.subjects[name]?.length, (SIZE * SIZE) / 4, name);
  }
});

test('a thumbnail keeps the shape upright and in proportion', () => {
  // A tall, thin bar of points: only the middle columns fill, from the top row to the bottom.
  const points = [];
  for (let i = 0; i < 4000; i++) points.push((i % 4) * 0.01, i / 4000, 0);
  const hex = thumbnail(new Float32Array(points), 8);
  const cell = (row, col) => (parseInt(hex[(row * 8 + col) >> 2], 16) & (8 >> ((row * 8 + col) & 3))) !== 0;
  assert.equal(cell(0, 3) || cell(0, 4), true);
  assert.equal(cell(7, 3) || cell(7, 4), true);
  assert.equal(cell(3, 0), false);
  assert.equal(cell(3, 7), false);
});
