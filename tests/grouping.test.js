import test from 'node:test';
import assert from 'node:assert/strict';
import { buildAttributes, colourPicks, fieldPositions } from '../src/engine/attributes.js';
import { resolveConfig, effectiveFieldCount } from '../src/core/config.js';
import { sampleSubject } from '../src/samplers/procedural.js';

const globe = sampleSubject('globe', 3000);
const seed = Float32Array.from({ length: 3000 }, (_, i) => ((i * 0.6180339) % 1));

// The share of particles whose nearest neighbour took the same one of four colours.
function agreement(positions, picks) {
  let same = 0;
  for (let i = 0; i < picks.length; i++) {
    let best = -1;
    let bestD = Infinity;
    for (let j = 0; j < picks.length; j++) {
      if (j === i) continue;
      const d = Math.hypot(positions[i * 3] - positions[j * 3], positions[i * 3 + 1] - positions[j * 3 + 1], positions[i * 3 + 2] - positions[j * 3 + 2]);
      if (d < bestD) { bestD = d; best = j; }
    }
    if (Math.floor(picks[i] * 4) === Math.floor(picks[best] * 4)) same++;
  }
  return same / picks.length;
}

test('without grouping a particle keeps its own random pick', () => {
  assert.equal(colourPicks(globe.positions, seed, 3000, 0, 1.6), seed);
});

test('grouping makes neighbours agree, more so the higher it is', () => {
  const none = agreement(globe.positions, seed);
  const some = agreement(globe.positions, colourPicks(globe.positions, seed, 3000, 0.7, 1.6));
  const full = agreement(globe.positions, colourPicks(globe.positions, seed, 3000, 1, 1.6));
  assert.ok(none < 0.35, `ungrouped ${none}`);
  assert.ok(some > 0.5, `grouped ${some}`);
  assert.ok(full > some && full > 0.85, `fully grouped ${full}`);
});

test('every colour keeps an equal share of the particles', () => {
  const picks = colourPicks(globe.positions, seed, 3000, 1, 1.6);
  const shares = [0, 0, 0, 0];
  for (const p of picks) shares[Math.floor(p * 4)]++;
  for (const share of shares) assert.equal(share, 750);
});

test('the background field stays clear of the sculpture and is ordered far to near', () => {
  const points = fieldPositions(400);
  assert.equal(points.length, 400);
  for (let i = 1; i < points.length; i++) assert.ok(points[i][2] >= points[i - 1][2]);
  for (const [x, y, z] of points) {
    if (z > -1.2) assert.ok((Math.hypot(x, y) * 4.2) / (4.2 - z) >= 1.2);
  }
});

test('field glyphs wrap around the sculpture particles in the buffers', () => {
  const config = resolveConfig({ fieldCount: 100 });
  const plain = buildAttributes(globe, globe, config, 3000);
  const withField = buildAttributes(globe, globe, config, 3000, 100);
  assert.equal(plain.total, 3000);
  assert.equal(withField.total, 3100);
  const first = withField.field.indexOf(0);
  assert.ok(first > 0 && first < 100, 'some field glyphs come first (far) and some last (near)');
  assert.deepEqual(withField.posA.subarray(first * 3, (first + 3000) * 3), plain.posA);
  assert.deepEqual(withField.seed.subarray(first, first + 3000), plain.seed);
  assert.equal(withField.field.reduce((s, v) => s + v, 0), 100);
});

test('the new settings are clamped and capped on phones', () => {
  const c = resolveConfig({ colorGrouping: 4, colorScale: 0, fieldCount: 99999 });
  assert.deepEqual([c.colorGrouping, c.colorScale, c.fieldCount], [1, 0.4, 2000]);
  assert.equal(effectiveFieldCount(1200, { mobile: true }), 300);
  assert.equal(effectiveFieldCount(1200, { mobile: false }), 1200);
});
