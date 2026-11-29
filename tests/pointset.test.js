import test from 'node:test';
import assert from 'node:assert/strict';
import { makePointSet, normalise, padToCount, rotatePointSet } from '../src/core/pointset.js';

test('makePointSet derives count', () => {
  const ps = makePointSet(new Float32Array(9));
  assert.equal(ps.count, 3);
  assert.equal(ps.colors, null);
});

test('normalise centres the bounding box and fits the unit sphere', () => {
  const ps = normalise(makePointSet(new Float32Array([10, 3, 0, 14, 3, 0, 12, 3, 0])));
  assert.deepEqual([...ps.positions], [-1, 0, 0, 1, 0, 0, 0, 0, 0]);
  for (let i = 0; i < ps.count; i++) {
    const r = Math.hypot(ps.positions[i * 3], ps.positions[i * 3 + 1], ps.positions[i * 3 + 2]);
    assert.ok(r <= 1.0001);
  }
});

test('normalise leaves a single point at the origin', () => {
  const ps = normalise(makePointSet(new Float32Array([5, 5, 5])));
  assert.deepEqual([...ps.positions], [0, 0, 0]);
});

test('padToCount truncates', () => {
  const ps = makePointSet(new Float32Array([0, 0, 0, 1, 1, 1, 2, 2, 2]));
  assert.equal(padToCount(ps, 2).count, 2);
});

test('padToCount repeats points with a small jitter and keeps colours', () => {
  const ps = makePointSet(new Float32Array([0, 0, 0, 0.5, 0.5, 0.5]), new Uint8Array([1, 2, 3, 4, 5, 6]));
  const out = padToCount(ps, 5);
  assert.equal(out.count, 5);
  assert.deepEqual([...out.positions.slice(0, 6)], [...ps.positions]);
  for (let i = 2; i < 5; i++) {
    const j = i % 2;
    for (let k = 0; k < 3; k++) {
      assert.ok(Math.abs(out.positions[i * 3 + k] - ps.positions[j * 3 + k]) <= 0.0101);
    }
  }
  assert.deepEqual([...out.colors.slice(6, 9)], [1, 2, 3]);
});

const close = (actual, expected) => {
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < expected.length; i++) assert.ok(Math.abs(actual[i] - expected[i]) < 1e-6, `${actual} vs ${expected}`);
};

test('rotatePointSet turns positions about each axis by degrees', () => {
  const ps = makePointSet(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]));
  close([...rotatePointSet(ps, [90, 0, 0]).positions], [1, 0, 0, 0, 0, 1, 0, -1, 0]);
  close([...rotatePointSet(ps, [0, 90, 0]).positions], [0, 0, -1, 0, 1, 0, 1, 0, 0]);
  close([...rotatePointSet(ps, [0, 0, 90]).positions], [0, 1, 0, -1, 0, 0, 0, 0, 1]);
});

test('rotatePointSet applies x, then y, then z', () => {
  const ps = makePointSet(new Float32Array([0, 1, 0]));
  // x by 90 sends y to z; y by 90 sends z to x; z by 90 sends x to y.
  close([...rotatePointSet(ps, [90, 90, 90]).positions], [0, 1, 0]);
  // Applying y before x would send this point to +y instead.
  close([...rotatePointSet(makePointSet(new Float32Array([1, 0, 0])), [90, 90, 0]).positions], [0, 0, -1]);
});

test('rotatePointSet returns a new point set, keeps colours and leaves the input alone', () => {
  const positions = new Float32Array([1, 2, 3]);
  const colors = new Uint8Array([9, 8, 7]);
  const ps = makePointSet(positions, colors);
  const out = rotatePointSet(ps, [0, 0, 180]);
  assert.notEqual(out, ps);
  assert.notEqual(out.positions, positions);
  assert.deepEqual([...positions], [1, 2, 3]);
  assert.equal(out.count, 1);
  assert.deepEqual([...out.colors], [9, 8, 7]);
  close([...out.positions], [-1, -2, 3]);
  assert.equal(rotatePointSet(makePointSet(new Float32Array(3)), [10, 20, 30]).colors, null);
});
