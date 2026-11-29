import test from 'node:test';
import assert from 'node:assert/strict';
import { pickImagePoints } from '../src/samplers/image.js';
import { mulberry32 } from '../src/samplers/procedural.js';

// Builds a w x h RGBA image from a function (x, y) -> [r, g, b, a].
function image(w, h, fn) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fn(x, y), (y * w + x) * 4);
  return { data, width: w, height: h };
}

test('transparent image: points come only from visible pixels and keep their colour', () => {
  const img = image(8, 8, (x) => (x < 4 ? [200, 10, 10, 255] : [0, 0, 0, 0]));
  const ps = pickImagePoints(img, 300, mulberry32(1));
  assert.equal(ps.count, 300);
  for (let i = 0; i < ps.count; i++) {
    assert.deepEqual([...ps.colors.slice(i * 3, i * 3 + 3)], [200, 10, 10]);
  }
});

test('opaque image: the corner background colour is excluded', () => {
  const img = image(8, 8, (x, y) => (x > 1 && x < 6 && y > 1 && y < 6 ? [0, 0, 255, 255] : [255, 255, 255, 255]));
  const ps = pickImagePoints(img, 200, mulberry32(1));
  for (let i = 0; i < ps.count; i++) {
    assert.deepEqual([...ps.colors.slice(i * 3, i * 3 + 3)], [0, 0, 255]);
  }
});

test('image y is flipped so the top of the image is up', () => {
  // Alpha 249 on the green half makes the image count as transparent, so both halves are sampled.
  const img = image(4, 8, (x, y) => (y < 4 ? [255, 0, 0, 255] : [0, 255, 0, 249]));
  const ps = pickImagePoints(img, 400, mulberry32(2));
  const sum = { red: 0, green: 0 };
  const n = { red: 0, green: 0 };
  for (let i = 0; i < ps.count; i++) {
    const key = ps.colors[i * 3] === 255 ? 'red' : 'green';
    sum[key] += ps.positions[i * 3 + 1];
    n[key]++;
  }
  assert.ok(n.red > 0 && n.green > 0);
  assert.ok(sum.red / n.red > 0.2);
  assert.ok(sum.green / n.green < -0.2);
});

test('output fits the unit sphere and depth stays shallow', () => {
  const img = image(16, 16, (x, y) => [x * 16, y * 16, 128, 200]);
  const ps = pickImagePoints(img, 500, mulberry32(3));
  for (let i = 0; i < ps.count; i++) {
    const [x, y, z] = ps.positions.slice(i * 3, i * 3 + 3);
    assert.ok(Math.hypot(x, y, z) <= 1.0001);
    assert.ok(Math.abs(z) <= 0.2);
  }
});

test('an image with nothing visible throws', () => {
  assert.throws(() => pickImagePoints(image(4, 4, () => [0, 0, 0, 0]), 10), /No shape found in this image\./);
  assert.throws(() => pickImagePoints(image(4, 4, () => [9, 9, 9, 255]), 10), /No shape found in this image\./);
});

test('a single transparent pixel does not switch an opaque image to transparent mode', () => {
  const img = image(20, 20, (x, y) => {
    if (x === 10 && y === 0) return [255, 255, 255, 0];
    return x > 4 && x < 15 && y > 4 && y < 15 ? [0, 0, 255, 255] : [255, 255, 255, 255];
  });
  const ps = pickImagePoints(img, 200, mulberry32(1));
  for (let i = 0; i < ps.count; i++) {
    assert.deepEqual([...ps.colors.slice(i * 3, i * 3 + 3)], [0, 0, 255]);
  }
});
