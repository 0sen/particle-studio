import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULTS, GLYPHS, HOVER_MODES, resolveConfig, effectiveCount } from '../src/core/config.js';

test('lists have the documented order', () => {
  assert.deepEqual(GLYPHS, ['triangle', 'dot', 'ring', 'square', 'plus', 'cross', 'hexagon', 'star', 'diamond', 'dash']);
  assert.deepEqual(HOVER_MODES, ['repel', 'magnet', 'swirl', 'ripple', 'spin']);
});

test('empty input gives the defaults', () => {
  assert.deepEqual(resolveConfig(), DEFAULTS);
  assert.deepEqual(resolveConfig({}), DEFAULTS);
});

test('unknown fields are ignored', () => {
  assert.equal('nope' in resolveConfig({ nope: 1 }), false);
});

test('invalid values fall back or clamp', () => {
  const c = resolveConfig({
    count: 999999, glyphs: ['dot', 'banana'], direction: 'up',
    hover: { mode: 'explode', radius: 9 }, palette: [], glyphSize: 5,
  });
  assert.equal(c.count, 60000);
  assert.deepEqual(c.glyphs, ['dot']);
  assert.equal(c.direction, 'down');
  assert.equal(c.hover.mode, 'repel');
  assert.equal(c.hover.radius, 1);
  assert.deepEqual(c.palette, DEFAULTS.palette);
  assert.equal(c.glyphSize, 0.05);
  assert.deepEqual(resolveConfig({ glyphs: ['banana'] }).glyphs, DEFAULTS.glyphs);
  assert.equal(resolveConfig({ count: 5 }).count, 1000);
});

test('partial hover keeps the other hover default', () => {
  assert.deepEqual(resolveConfig({ hover: { mode: 'swirl' } }).hover, { mode: 'swirl', radius: 0.35 });
});

test('resolveConfig does not share arrays with DEFAULTS', () => {
  const c = resolveConfig();
  c.glyphs.push('dot');
  assert.deepEqual(DEFAULTS.glyphs, ['triangle']);
});

test('effectiveCount caps phones at 8000', () => {
  assert.equal(effectiveCount(20000, { mobile: true }), 8000);
  assert.equal(effectiveCount(5000, { mobile: true }), 5000);
  assert.equal(effectiveCount(20000, { mobile: false }), 20000);
});

test('posterAlt is kept when a string and defaults to empty', () => {
  assert.equal(resolveConfig({}).posterAlt, '');
  assert.equal(resolveConfig({ posterAlt: 'A brain' }).posterAlt, 'A brain');
  assert.equal(resolveConfig({ posterAlt: 5 }).posterAlt, '');
});

test('transitionSeconds defaults to 5 and is clamped to 2..10', () => {
  assert.equal(resolveConfig().transitionSeconds, 5);
  assert.equal(resolveConfig({ transitionSeconds: 7.5 }).transitionSeconds, 7.5);
  assert.equal(resolveConfig({ transitionSeconds: 0.5 }).transitionSeconds, 2);
  assert.equal(resolveConfig({ transitionSeconds: 60 }).transitionSeconds, 10);
  assert.equal(resolveConfig({ transitionSeconds: 'fast' }).transitionSeconds, 5);
});
