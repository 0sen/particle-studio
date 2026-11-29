import { cpSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const from = 'node_modules/three';
const to = 'vendor/three';
const files = [
  ['build/three.module.js', 'three.module.js'],
  ['examples/jsm/loaders/GLTFLoader.js', 'addons/loaders/GLTFLoader.js'],
  ['examples/jsm/loaders/OBJLoader.js', 'addons/loaders/OBJLoader.js'],
  ['examples/jsm/math/MeshSurfaceSampler.js', 'addons/math/MeshSurfaceSampler.js'],
  ['examples/jsm/utils/BufferGeometryUtils.js', 'addons/utils/BufferGeometryUtils.js'],
  ['LICENSE', 'LICENSE'], // three.js's MIT licence; exports ship it as LICENSES.txt
];
for (const [src, dest] of files) {
  mkdirSync(dirname(`${to}/${dest}`), { recursive: true });
  cpSync(`${from}/${src}`, `${to}/${dest}`);
}
console.log(`Vendored ${files.length} files into ${to}`);
