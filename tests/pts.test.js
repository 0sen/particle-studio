import test from 'node:test';
import assert from 'node:assert/strict';
import { makePointSet } from '../src/core/pointset.js';
import { encodePts, decodePts } from '../src/core/pts.js';

test('round-trips positions without colours', () => {
  const ps = makePointSet(new Float32Array([0, 0.5, -0.5, 1, -1, 0.25]));
  const bytes = encodePts(ps);
  assert.equal(bytes.length, 9 + 2 * 6);
  const back = decodePts(bytes);
  assert.equal(back.count, 2);
  assert.equal(back.colors, null);
  for (let i = 0; i < 6; i++) assert.ok(Math.abs(back.positions[i] - ps.positions[i]) < 1e-4);
});

test('round-trips colours', () => {
  const ps = makePointSet(new Float32Array([0, 0, 0]), new Uint8Array([10, 20, 255]));
  const back = decodePts(encodePts(ps));
  assert.deepEqual([...back.colors], [10, 20, 255]);
});

test('accepts an ArrayBuffer', () => {
  const bytes = encodePts(makePointSet(new Float32Array([0, 0, 0])));
  assert.equal(decodePts(bytes.buffer).count, 1);
});

test('rejects a file with the wrong magic', () => {
  assert.throws(() => decodePts(new Uint8Array(16)), /Not a PTS1 file/);
});

test('rejects a truncated positions block', () => {
  const bytes = encodePts(makePointSet(new Float32Array([0, 0, 0, 1, 1, 1])));
  assert.throws(() => decodePts(bytes.slice(0, bytes.length - 2)), /Truncated PTS1 file/);
});

test('rejects a truncated colours block', () => {
  const bytes = encodePts(makePointSet(new Float32Array([0, 0, 0, 1, 1, 1]), new Uint8Array([1, 2, 3, 4, 5, 6])));
  assert.throws(() => decodePts(bytes.slice(0, bytes.length - 1)), /Truncated PTS1 file/);
});

test('rejects a buffer shorter than the header', () => {
  assert.throws(() => decodePts(new Uint8Array([0x50, 0x54, 0x53, 0x31, 1])), /Truncated PTS1 file/);
});
