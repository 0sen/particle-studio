import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { sampleObject3D, detectUnsupportedCompression } from '../src/samplers/model.js';
import { mulberry32 } from '../src/samplers/procedural.js';

test('samples the surface of a mesh, normalised', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), new THREE.MeshBasicMaterial());
  mesh.position.set(10, 0, 0);
  const ps = sampleObject3D(mesh, 1000, mulberry32(1));
  assert.equal(ps.count, 1000);
  assert.equal(ps.colors, null);
  let maxR = 0;
  for (let i = 0; i < 1000; i++) {
    maxR = Math.max(maxR, Math.hypot(...ps.positions.slice(i * 3, i * 3 + 3)));
  }
  assert.ok(maxR <= 1.0001 && maxR > 0.9);
});

function extents(ps) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < ps.count; i++) {
    for (let k = 0; k < 3; k++) {
      const v = ps.positions[i * 3 + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
}

test('merges several meshes using their world transforms', () => {
  const group = new THREE.Group();
  const left = new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
  const right = left.clone();
  left.position.x = -3;
  right.position.x = 3;
  group.add(left, right);
  const [ex, ey] = extents(sampleObject3D(group, 4000, mulberry32(1)));
  assert.ok(ex >= 2.5 * ey, `x extent ${ex} should be at least 2.5 times y extent ${ey}`);
});

test('a parent group transform affects the result', () => {
  const group = new THREE.Group();
  group.scale.set(1, 4, 1);
  group.add(new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial()));
  const [ex, ey, ez] = extents(sampleObject3D(group, 4000, mulberry32(1)));
  assert.ok(ey > 3 * ex && ey > 3 * ez, `y extent ${ey} should dominate ${ex}, ${ez}`);
});

test('a mid-tone material colour comes out as sRGB bytes', () => {
  // Material colours are held in linear working space: 0x808080 is ~0.216 linear and must come back as ~128.
  const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x808080) });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), material);
  const ps = sampleObject3D(mesh, 10, mulberry32(1));
  for (let i = 0; i < 10; i++) {
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(ps.colors[i * 3 + k] - 128) <= 1, `byte ${ps.colors[i * 3 + k]}`);
  }
});

test('an empty mesh does not count as a shape', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(0), 3));
  assert.throws(() => sampleObject3D(new THREE.Mesh(geometry), 10), /No shape found in this 3D file\./);
});

test('a mesh whose triangles are all degenerate does not count as a shape', () => {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([1, 2, 3, 1, 2, 3, 1, 2, 3]), 3));
  assert.throws(() => sampleObject3D(new THREE.Mesh(geometry), 10), /No shape found in this 3D file\./);
});

test('the same seed gives identical positions and a different seed differs', () => {
  const make = () => new THREE.Mesh(new THREE.SphereGeometry(1), new THREE.MeshBasicMaterial());
  const a = sampleObject3D(make(), 500, mulberry32(5));
  const b = sampleObject3D(make(), 500, mulberry32(5));
  const c = sampleObject3D(make(), 500, mulberry32(6));
  assert.deepEqual([...a.positions], [...b.positions]);
  assert.notDeepEqual([...a.positions], [...c.positions]);
});

function glb(json) {
  const text = Buffer.from(JSON.stringify(json));
  const padded = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, 0x20)]);
  const header = Buffer.alloc(20);
  header.write('glTF', 0, 'ascii');
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(20 + padded.length, 8);
  header.writeUInt32LE(padded.length, 12);
  header.write('JSON', 16, 'ascii');
  const b = Buffer.concat([header, padded]);
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
}

test('detects Draco and meshopt compression in a GLB header', () => {
  assert.equal(detectUnsupportedCompression(glb({ asset: { version: '2.0' }, extensionsUsed: ['KHR_draco_mesh_compression'] })), true);
  assert.equal(detectUnsupportedCompression(glb({ asset: { version: '2.0' }, extensionsRequired: ['EXT_meshopt_compression'] })), true);
  assert.equal(detectUnsupportedCompression(glb({ asset: { version: '2.0' }, extensionsUsed: ['KHR_materials_unlit'] })), false);
  assert.equal(detectUnsupportedCompression(glb({ asset: { version: '2.0' } })), false);
});

test('compression detection ignores non-GLB data', () => {
  assert.equal(detectUnsupportedCompression(new TextEncoder().encode('not a glb at all, just some text').buffer), false);
  assert.equal(detectUnsupportedCompression(new ArrayBuffer(4)), false);
});

test('an object with no meshes throws', () => {
  assert.throws(() => sampleObject3D(new THREE.Group(), 10), /No shape found in this 3D file\./);
});

test('localOnlyUrl lets only data: and blob: URLs through', async () => {
  const { localOnlyUrl, BLOCKED_URL } = await import('../src/samplers/model.js');
  assert.equal(localOnlyUrl('data:application/octet-stream;base64,AAAA'), 'data:application/octet-stream;base64,AAAA');
  assert.equal(localOnlyUrl('blob:http://localhost/1234'), 'blob:http://localhost/1234');
  assert.equal(localOnlyUrl('DATA:,x'), 'DATA:,x');
  for (const url of ['https://example.invalid/x.bin', 'http://localhost/x.bin', 'x.bin', '/x.bin', '//example.invalid/x.png', 'file:///c:/x.bin', 'javascript:alert(1)', ' https://e.invalid/']) {
    assert.equal(localOnlyUrl(url), BLOCKED_URL, url);
  }
  assert.match(BLOCKED_URL, /^data:/);
});
