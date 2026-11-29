import test from 'node:test';
import assert from 'node:assert/strict';
import { crc32, makeZip, listZip, readZip } from '../src/core/zip.js';

const text = (s) => new TextEncoder().encode(s);

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(text('123456789')), 0xcbf43926);
});

test('makeZip writes a store-only archive that listZip reads back', () => {
  const zip = makeZip([{ name: 'a.txt', data: text('hello') }, { name: 'dir/b.bin', data: new Uint8Array([1, 2, 3]) }]);
  assert.deepEqual([...zip.slice(0, 4)], [0x50, 0x4b, 0x03, 0x04]);
  assert.deepEqual(listZip(zip), [{ name: 'a.txt', size: 5 }, { name: 'dir/b.bin', size: 3 }]);
});

test('file data is stored uncompressed straight after its local header', () => {
  const zip = makeZip([{ name: 'a.txt', data: text('hello') }]);
  assert.equal(new TextDecoder().decode(zip.slice(30 + 5, 30 + 5 + 5)), 'hello');
});

test('readZip returns the stored bytes and rejects a corrupted archive', () => {
  const zip = makeZip([{ name: 'a.txt', data: text('hello') }, { name: 'b.bin', data: new Uint8Array([9, 8, 7]) }]);
  const files = readZip(zip);
  assert.deepEqual(files.map((f) => f.name), ['a.txt', 'b.bin']);
  assert.equal(new TextDecoder().decode(files[0].data), 'hello');
  assert.deepEqual([...files[1].data], [9, 8, 7]);
  const bad = zip.slice();
  bad[30 + 5] ^= 1; // flip a bit of 'hello'
  assert.throws(() => readZip(bad), /CRC mismatch in a\.txt/);
});
