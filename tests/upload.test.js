import test from 'node:test';
import assert from 'node:assert/strict';
import { validateUpload, LIMITS } from '../src/samplers/upload.js';

const UNSUPPORTED = { message: 'Unsupported file. Use PNG, JPG or SVG (up to 10 MB), or GLB or OBJ (up to 25 MB).' };

test('classifies by extension, case-insensitively', () => {
  for (const name of ['a.png', 'a.JPG', 'a.jpeg', 'a.svg']) assert.equal(validateUpload({ name, size: 1 }), 'image');
  for (const name of ['a.glb', 'a.OBJ']) assert.equal(validateUpload({ name, size: 1 }), 'model');
});

test('rejects other types', () => {
  assert.throws(() => validateUpload({ name: 'a.gif', size: 1 }), UNSUPPORTED);
  assert.throws(() => validateUpload({ name: 'noext', size: 1 }), /Unsupported file/);
});

test('enforces the size limits', () => {
  assert.equal(LIMITS.image, 10 * 1024 * 1024);
  assert.equal(LIMITS.model, 25 * 1024 * 1024);
  assert.equal(validateUpload({ name: 'a.png', size: LIMITS.image }), 'image');
  assert.throws(() => validateUpload({ name: 'a.png', size: LIMITS.image + 1 }), /Image is too large\. The limit is 10 MB\./);
  assert.throws(() => validateUpload({ name: 'a.glb', size: LIMITS.model + 1 }), /3D file is too large\. The limit is 25 MB\./);
});

test('rejects a size that is not a finite non-negative number', () => {
  for (const size of [NaN, Infinity, -1, undefined, '5']) {
    assert.throws(() => validateUpload({ name: 'a.png', size }), UNSUPPORTED);
  }
});
