import test from 'node:test';
import assert from 'node:assert/strict';
import { isLand } from '../src/samplers/landmask.js';
import { sampleSubject } from '../src/samplers/procedural.js';

test('the land mask tells land from sea at known places', () => {
  assert.equal(isLand(23, 13), true, 'Sahara');
  assert.equal(isLand(40, -100), true, 'North America');
  assert.equal(isLand(-25, 134), true, 'Australia');
  assert.equal(isLand(-80, 0), true, 'Antarctica');
  assert.equal(isLand(0, -140), false, 'Pacific');
  assert.equal(isLand(30, -40), false, 'Atlantic');
});

test('longitude wraps and the poles do not overflow', () => {
  assert.equal(isLand(23, 13 + 360), isLand(23, 13));
  assert.equal(isLand(23, 13 - 360), isLand(23, 13));
  assert.equal(isLand(90, 0), false);
  assert.equal(isLand(-90, 180), true);
});

test('the globe is a sphere of land points only', () => {
  const ps = sampleSubject('globe', 4000);
  let south = 0;
  for (let i = 0; i < ps.count; i++) {
    const [x, y, z] = ps.positions.subarray(i * 3, i * 3 + 3);
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 0.02, 'on the sphere');
    if (y < 0) south++;
  }
  // Two thirds of the land is north of the equator; an even spread over the sphere would give half.
  assert.ok(south / ps.count < 0.42, `southern share ${south / ps.count}`);
});
