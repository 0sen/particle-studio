import { OVERSAMPLE, evenOrder, takePoints } from '../core/spacing.js';
import * as THREE from 'three';
import { MeshSurfaceSampler } from 'three/addons/math/MeshSurfaceSampler.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makePointSet, normalise } from '../core/pointset.js';
import { mulberry32 } from './procedural.js';

const NO_SHAPE = 'No shape found in this 3D file.';
const UNSUPPORTED_COMPRESSION = 'This 3D file uses compression that is not supported. Export it without Draco or meshopt compression.';
const UNREADABLE = 'This 3D file could not be read.';
const COMPRESSION_EXTENSIONS = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression'];

function totalArea(geometry) {
  const pos = geometry.attributes.position;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let area = 0;
  for (let i = 0; i + 2 < pos.count; i += 3) {
    a.fromBufferAttribute(pos, i);
    b.fromBufferAttribute(pos, i + 1);
    c.fromBufferAttribute(pos, i + 2);
    area += b.sub(a).cross(c.sub(a)).length() / 2;
  }
  return area;
}

export function sampleObject3D(root, count, rng = Math.random) {
  root.updateMatrixWorld(true);
  const geometries = [];
  let hasColour = false;
  const tint = new THREE.Color();

  root.traverse((o) => {
    if (!o.isMesh || !o.geometry || !o.geometry.attributes.position || o.geometry.attributes.position.count < 3) return;
    const src = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    src.applyMatrix4(o.matrixWorld);
    const n = src.attributes.position.count;
    const colours = new Float32Array(n * 3);
    const vertexColours = src.attributes.color;
    const material = Array.isArray(o.material) ? o.material[0] : o.material;
    if (vertexColours) {
      hasColour = true;
      for (let i = 0; i < n; i++) {
        colours[i * 3] = vertexColours.getX(i);
        colours[i * 3 + 1] = vertexColours.getY(i);
        colours[i * 3 + 2] = vertexColours.getZ(i);
      }
    } else {
      if (material && material.color) tint.copy(material.color); else tint.set(0xffffff);
      if (tint.getHex() !== 0xffffff) hasColour = true;
      for (let i = 0; i < n; i++) colours.set([tint.r, tint.g, tint.b], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', src.attributes.position);
    g.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    geometries.push(g);
  });

  if (!geometries.length) throw new Error(NO_SHAPE);

  const merged = mergeGeometries(geometries);
  if (!(totalArea(merged) > 0)) throw new Error(NO_SHAPE);
  const sampler = new MeshSurfaceSampler(new THREE.Mesh(merged)).setRandomGenerator(rng).build();
  // Candidates are scattered over the surface by area; the evenly spaced ones are kept.
  const total = count * OVERSAMPLE;
  const positions = new Float32Array(total * 3);
  const colors = hasColour ? new Uint8Array(total * 3) : null;
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  for (let i = 0; i < total; i++) {
    sampler.sample(p, undefined, c);
    positions.set([p.x, p.y, p.z], i * 3);
    if (colors) {
      c.convertLinearToSRGB();
      colors.set([Math.round(c.r * 255), Math.round(c.g * 255), Math.round(c.b * 255)], i * 3);
    }
  }
  const even = takePoints(evenOrder(positions, count), positions, colors);
  return normalise(makePointSet(even.positions, even.colors));
}

// True when a GLB's JSON chunk says it needs Draco or meshopt decoding, which this studio does not ship.
export function detectUnsupportedCompression(arrayBuffer) {
  if (!(arrayBuffer instanceof ArrayBuffer) || arrayBuffer.byteLength < 20) return false;
  const view = new DataView(arrayBuffer);
  if (view.getUint32(0, true) !== 0x46546c67) return false; // 'glTF'
  const length = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || 20 + length > arrayBuffer.byteLength) return false; // 'JSON' chunk
  try {
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(arrayBuffer, 20, length)));
    return [...(json.extensionsUsed || []), ...(json.extensionsRequired || [])].some((e) => COMPRESSION_EXTENSIONS.includes(e));
  } catch {
    return false;
  }
}

// An uploaded model is read on this device only. A loader may ask for further files the model names
// (external buffers, textures); only data: and blob: URLs, which never leave the page, are let through.
// Anything else becomes a malformed data: URL that fails without a request, so such a model cannot be read.
export const BLOCKED_URL = 'data:application/octet-stream;base64,%';
export function localOnlyUrl(url) {
  return /^(data|blob):/i.test(String(url)) ? url : BLOCKED_URL;
}

function localOnlyManager() {
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(localOnlyUrl);
  return manager;
}

// Browser only. The seed makes the sample reproducible, so a re-baked library file does not change.
export async function sampleModelFile(file, count, seed = 1) {
  const ext = file.name.split('.').pop().toLowerCase();
  let root;
  try {
    if (ext === 'obj') {
      const { OBJLoader } = await import('three/addons/loaders/OBJLoader.js');
      root = new OBJLoader(localOnlyManager()).parse(await file.text());
    } else {
      const buffer = await file.arrayBuffer();
      if (detectUnsupportedCompression(buffer)) throw new Error(UNSUPPORTED_COMPRESSION);
      const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
      root = (await new GLTFLoader(localOnlyManager()).parseAsync(buffer, '')).scene;
    }
  } catch (err) {
    if (err && err.message === UNSUPPORTED_COMPRESSION) throw err;
    if (/draco|meshopt/i.test(String(err && err.message))) throw new Error(UNSUPPORTED_COMPRESSION);
    throw new Error(UNREADABLE);
  }
  return sampleObject3D(root, count, mulberry32(seed));
}
