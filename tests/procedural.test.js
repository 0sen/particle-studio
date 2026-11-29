import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SUBJECT_NAMES, sampleSubject, mulberry32 } from '../src/samplers/procedural.js';
import { PAIRS } from '../src/library/pairs.js';

const MODEL_SUBJECTS = JSON.parse(readFileSync('library/models.json', 'utf8')).map((m) => m.subject);

test('there are 21 procedural subjects, including the trophy', () => {
  assert.equal(SUBJECT_NAMES.length, 21);
  assert.ok(SUBJECT_NAMES.includes('trophy'));
});

test('10 pairs use 20 distinct subjects, each procedural or model-sourced', () => {
  assert.equal(PAIRS.length, 10);
  const used = PAIRS.flatMap((p) => [p.a, p.b]);
  assert.equal(new Set(used).size, 20);
  for (const name of used) assert.ok(SUBJECT_NAMES.includes(name) || MODEL_SUBJECTS.includes(name), name);
  for (const p of PAIRS) {
    assert.ok(['down', 'side'].includes(p.direction));
    assert.equal(p.palette.length, 4);
  }
});

test('pair 3 is car to trophy', () => {
  assert.deepEqual(
    (({ id, a, b, meaning, direction }) => ({ id, a, b, meaning, direction }))(PAIRS[2]),
    { id: 'car-trophy', a: 'car', b: 'trophy', meaning: 'speed → win', direction: 'down' },
  );
});

for (const name of SUBJECT_NAMES) {
  test(`${name}: right count, finite, inside the unit sphere`, () => {
    const ps = sampleSubject(name, 2000);
    assert.equal(ps.count, 2000);
    let maxR = 0;
    for (let i = 0; i < 2000; i++) {
      const [x, y, z] = ps.positions.slice(i * 3, i * 3 + 3);
      assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
      maxR = Math.max(maxR, Math.hypot(x, y, z));
    }
    assert.ok(maxR <= 1.0001 && maxR > 0.9);
  });
}

test('sampling is deterministic for a seed and differs across seeds', () => {
  const a = sampleSubject('brain', 500, 3);
  const b = sampleSubject('brain', 500, 3);
  const c = sampleSubject('brain', 500, 4);
  assert.deepEqual([...a.positions], [...b.positions]);
  assert.notDeepEqual([...a.positions], [...c.positions]);
});

test('unknown subject throws', () => {
  assert.throws(() => sampleSubject('nope', 10), /Unknown subject: nope/);
});

test('mulberry32 returns values in [0, 1)', () => {
  const rng = mulberry32(1);
  for (let i = 0; i < 1000; i++) {
    const v = rng();
    assert.ok(v >= 0 && v < 1);
  }
});
