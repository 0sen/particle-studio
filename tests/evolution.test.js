import test from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, THEMES, rowLayout, place, pointCounts } from '../demo/evolution.js';

test('the row fits the view at any stage shape, with the stops evenly spaced', () => {
  for (const aspect of [0.45, 0.8, 1, 1.6, 2.4]) {
    const { xs, tall, halfWidth } = rowLayout(aspect);
    assert.equal(xs.length, STEPS.length);
    assert.ok(Math.abs(xs[0] + xs[xs.length - 1]) < 1e-9, 'centred');
    assert.ok(xs[xs.length - 1] < halfWidth, 'the last stop is inside the view');
    for (let i = 1; i < xs.length; i++) assert.ok(Math.abs((xs[i] - xs[i - 1]) - (xs[1] - xs[0])) < 1e-9);
    assert.ok(tall >= 0.7 && tall <= 1.55);
  }
});

test('a placed figure stands at its stop, at its share of the height, mirrored', () => {
  const raw = { positions: new Float32Array([0, 0, 0, 1, 2, 0, 0.25, 1, 0]), count: 3 };
  const out = place(raw, { height: 0.5 }, 1, 1.2);
  const ys = [out[1], out[4], out[7]];
  assert.ok(Math.abs((Math.max(...ys) - Math.min(...ys)) - 0.6) < 1e-6);
  assert.ok(out[0] > out[3], 'the left-most source point ends up on the right');
  assert.ok(Math.abs((out[0] + out[3]) / 2 - 1) < 1e-6, 'centred on its stop');
  assert.equal(place(raw, { height: 0.5 }, 1, 1.2, 2).length, 6);
});

test('each theme has a ground, a row colour and one to four glyph colours', () => {
  const hex = /^#[0-9a-f]{6}$/;
  for (const theme of THEMES) {
    assert.match(theme.ground, hex);
    assert.match(theme.row, hex);
    assert.ok(theme.glyphs.length >= 1 && theme.glyphs.length <= 4);
    for (const colour of theme.glyphs) assert.match(colour, hex);
  }
  assert.ok(pointCounts(true).walker < pointCounts(false).walker);
});
