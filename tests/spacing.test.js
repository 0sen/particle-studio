import test from 'node:test';
import assert from 'node:assert/strict';
import { evenOrder, takePoints } from '../src/core/spacing.js';
import { mulberry32 } from '../src/samplers/procedural.js';

function square(n, seed) {
  const rng = mulberry32(seed);
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = rng(); p[i * 3 + 1] = rng(); }
  return p;
}

// The smallest distance from any point to its nearest neighbour.
function closestPair(p) {
  let best = Infinity;
  for (let i = 0; i < p.length; i += 3) {
    for (let j = i + 3; j < p.length; j += 3) {
      best = Math.min(best, Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1], p[i + 2] - p[j + 2]));
    }
  }
  return best;
}

test('picks the asked number of distinct candidates', () => {
  const picked = evenOrder(square(4000, 1), 1000);
  assert.equal(picked.length, 1000);
  assert.equal(new Set(picked).size, 1000);
});

test('the picked points keep far more distance than a random pick', () => {
  const candidates = square(4000, 2);
  const even = takePoints(evenOrder(candidates, 1000), candidates).positions;
  const random = candidates.slice(0, 3000);
  assert.ok(closestPair(even) > 8 * closestPair(random), `${closestPair(even)} vs ${closestPair(random)}`);
  assert.ok(closestPair(even) > 0.015, 'close to the ideal spacing of about 0.03 for 1,000 points in a unit square');
});

test('a prefix of the result is evenly spread too', () => {
  const candidates = square(4000, 3);
  const order = evenOrder(candidates, 1000);
  const first = takePoints(order.slice(0, 250), candidates).positions;
  assert.ok(closestPair(first) > 0.03, `${closestPair(first)}`);
});

test('the same candidates give the same pick', () => {
  assert.deepEqual(evenOrder(square(2000, 4), 500), evenOrder(square(2000, 4), 500));
});

test('fewer candidates than asked returns them all, and identical points still fill the count', () => {
  assert.deepEqual([...evenOrder(square(10, 5), 50)], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.equal(evenOrder(new Float32Array(300), 40).length, 40);
});

test('takePoints carries colours along', () => {
  const out = takePoints(Uint32Array.of(2, 0), Float32Array.of(0, 0, 0, 1, 1, 1, 2, 2, 2), Uint8Array.of(1, 1, 1, 2, 2, 2, 3, 3, 3));
  assert.deepEqual([...out.positions], [2, 2, 2, 0, 0, 0]);
  assert.deepEqual([...out.colors], [3, 3, 3, 1, 1, 1]);
});
