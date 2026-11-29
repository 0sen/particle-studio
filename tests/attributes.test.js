import test from 'node:test';
import assert from 'node:assert/strict';
import { makePointSet } from '../src/core/pointset.js';
import { resolveConfig, GLYPHS } from '../src/core/config.js';
import { buildAttributes, hexToRgb } from '../src/engine/attributes.js';

const small = makePointSet(new Float32Array([0, 0, 0, 1, 0, 0]), new Uint8Array([255, 0, 0, 0, 255, 0]));
const big = makePointSet(new Float32Array(30));

test('hexToRgb', () => {
  assert.deepEqual(hexToRgb('#ff0080').map((v) => +v.toFixed(3)), [1, 0, 0.502]);
});

test('all arrays are sized to count and the smaller subject is padded', () => {
  const at = buildAttributes(small, big, resolveConfig(), 10);
  assert.equal(at.posA.length, 30);
  assert.equal(at.posB.length, 30);
  assert.equal(at.colA.length, 30);
  assert.equal(at.colB.length, 30);
  assert.equal(at.seed.length, 10);
  assert.equal(at.glyph.length, 10);
});

test('glyph indices come only from the chosen glyphs', () => {
  const at = buildAttributes(small, big, resolveConfig({ glyphs: ['ring', 'dash'] }), 200);
  const allowed = new Set([GLYPHS.indexOf('ring'), GLYPHS.indexOf('dash')]);
  const seen = new Set(at.glyph);
  for (const g of seen) assert.ok(allowed.has(g));
  assert.equal(seen.size, 2);
});

test('seeds are in [0, 1)', () => {
  const at = buildAttributes(small, big, resolveConfig(), 500);
  for (const s of at.seed) assert.ok(s >= 0 && s < 1);
});

test('palette colours are used unless useSubjectColors is on and the subject has colours', () => {
  const pal = buildAttributes(small, big, resolveConfig({ palette: ['#0000ff'] }), 4);
  assert.deepEqual([...pal.colA.slice(0, 3)], [0, 0, 1]);
  const own = buildAttributes(small, big, resolveConfig({ palette: ['#0000ff'], useSubjectColors: true }), 4);
  assert.deepEqual([...own.colA.slice(0, 6)], [1, 0, 0, 0, 1, 0]);
  assert.deepEqual([...own.colB.slice(0, 3)], [0, 0, 1]);
});
