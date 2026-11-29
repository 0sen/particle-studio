import test from 'node:test';
import assert from 'node:assert/strict';
import { COLOURS, COMBINATIONS } from '../demo/wada.js';
import { resolveConfig } from '../src/core/config.js';

test('the Wada data holds 159 named colours with valid hex values', () => {
  assert.equal(COLOURS.length, 159);
  for (const [name, hex] of COLOURS) {
    assert.ok(name.length > 0);
    assert.match(hex, /^#[0-9a-f]{6}$/, name);
  }
});

test('all 348 combinations hold two to four distinct, known colours', () => {
  assert.equal(COMBINATIONS.length, 348);
  COMBINATIONS.forEach((indices, i) => {
    assert.ok(indices.length >= 2 && indices.length <= 4, `combination ${i + 1}`);
    assert.equal(new Set(indices).size, indices.length, `combination ${i + 1}`);
    for (const index of indices) assert.ok(COLOURS[index], `combination ${i + 1}`);
  });
});

test('every combination is a palette the engine accepts unchanged', () => {
  for (const indices of COMBINATIONS) {
    const palette = indices.map((i) => COLOURS[i][1]);
    assert.deepEqual(resolveConfig({ palette }).palette, palette);
  }
});
