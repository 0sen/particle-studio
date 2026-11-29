import { GLYPHS } from '../core/config.js';
import { padToCount } from '../core/pointset.js';

const hash = (n) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

export function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

// Smooth noise: one value per lattice point, blended between them. Two octaves.
const lattice = (x, y, z) => hash(x * 127.1 + y * 311.7 + z * 74.7);
const ease = (t) => t * t * (3 - 2 * t);
function valueNoise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = ease(x - xi), v = ease(y - yi), w = ease(z - zi);
  const mix = (a, b, t) => a + (b - a) * t;
  const plane = (k) => mix(
    mix(lattice(xi, yi, zi + k), lattice(xi + 1, yi, zi + k), u),
    mix(lattice(xi, yi + 1, zi + k), lattice(xi + 1, yi + 1, zi + k), u),
    v,
  );
  return mix(plane(0), plane(1), w);
}
const noise = (x, y, z) => (valueNoise(x, y, z) * 2 + valueNoise(x * 2.1 + 9.2, y * 2.1 + 3.7, z * 2.1 + 5.1)) / 3;

// Replaces each value by its rank among the others, scaled to 0..1, so the values are spread evenly.
function ranks(values) {
  const order = Uint32Array.from(values, (_, i) => i).sort((p, q) => values[p] - values[q] || p - q);
  const out = new Float32Array(values.length);
  for (let k = 0; k < order.length; k++) out[order[k]] = k / order.length;
  return out;
}

// Which palette colour each particle takes, as a number in 0..1 (multiply by the palette length).
// Ungrouped, that is the particle's own random seed. Grouped, it leans towards a smooth noise field read
// at the particle's position, so neighbours agree and the colours fall in bands; ranking keeps every
// colour's share of the particles equal however the noise happens to be distributed.
export function colourPicks(positions, seed, count, grouping, scale) {
  if (!(grouping > 0)) return seed;
  const field = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    field[i] = noise(positions[i * 3] * scale + 11.3, positions[i * 3 + 1] * scale + 5.9, positions[i * 3 + 2] * scale + 2.4);
  }
  const even = ranks(field);
  for (let i = 0; i < count; i++) even[i] = even[i] * grouping + seed[i] * (1 - grouping);
  return ranks(even);
}

function colours(ps, seed, config, count) {
  const out = new Float32Array(count * 3);
  const palette = config.palette.map(hexToRgb);
  if (config.useSubjectColors && ps.colors) {
    for (let i = 0; i < count * 3; i++) out[i] = ps.colors[i] / 255;
    return out;
  }
  const picks = colourPicks(ps.positions, seed, count, palette.length > 1 ? config.colorGrouping : 0, config.colorScale);
  for (let i = 0; i < count; i++) {
    out.set(palette[Math.floor(picks[i] * palette.length) % palette.length], i * 3);
  }
  return out;
}

// The background field: glyphs placed through the camera's view, from far behind the sculpture to just in
// front of the lens. Positions are in view space relative to the sculpture's centre (the camera looks
// down -z from about z = 4.2), and they stay clear of the sculpture itself. Returned far to near.
export function fieldPositions(n) {
  const points = [];
  for (let k = 0, tries = 0; points.length < n && tries < n * 40; k++, tries++) {
    const z = -6 + hash(k * 3 + 90001) * 8.4;
    const distance = 4.2 - z;
    const halfHeight = 0.315 * distance * 1.15;
    const x = (hash(k * 3 + 90002) * 2 - 1) * halfHeight * 2.2;
    const y = (hash(k * 3 + 90003) * 2 - 1) * halfHeight;
    const onScreenRadius = (Math.hypot(x, y) * 4.2) / distance;
    if (z > -1.2 && onScreenRadius < 1.2) continue; // would sit on top of the sculpture
    points.push([x, y, z]);
  }
  return points.sort((p, q) => p[2] - q[2]);
}

// Per-instance buffers. The sculpture's particles sit between the field's far half and its near half, so
// with blending in draw order the far field shows behind the sculpture and the near field in front.
export function buildAttributes(a, b, config, count, fieldCount = 0) {
  const A = padToCount(a, count);
  const B = padToCount(b, count);
  const ids = config.glyphs.map((g) => GLYPHS.indexOf(g));
  const seed = new Float32Array(count);
  const glyph = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    seed[i] = hash(i + 1);
    glyph[i] = ids[Math.floor(hash(i + 7919) * ids.length) % ids.length];
  }
  const colA = colours(A, seed, config, count);
  const colB = colours(B, seed, config, count);
  if (!fieldCount) {
    return { posA: A.positions, posB: B.positions, colA, colB, seed, glyph, field: new Float32Array(count), total: count };
  }

  const points = fieldPositions(fieldCount);
  const far = points.filter((p) => p[2] < 0).length;
  const total = count + points.length;
  const palette = config.palette.map(hexToRgb);
  const out = {
    posA: new Float32Array(total * 3), posB: new Float32Array(total * 3),
    colA: new Float32Array(total * 3), colB: new Float32Array(total * 3),
    seed: new Float32Array(total), glyph: new Float32Array(total), field: new Float32Array(total), total,
  };
  out.posA.set(A.positions, far * 3);
  out.posB.set(B.positions, far * 3);
  out.colA.set(colA, far * 3);
  out.colB.set(colB, far * 3);
  out.seed.set(seed, far);
  out.glyph.set(glyph, far);
  points.forEach((point, k) => {
    const i = k < far ? k : k + count;
    const s = hash(k + 50001);
    out.posA.set(point, i * 3);
    out.posB.set(point, i * 3);
    const colour = palette[Math.floor(hash(k + 60001) * palette.length) % palette.length];
    out.colA.set(colour, i * 3);
    out.colB.set(colour, i * 3);
    out.seed[i] = s;
    out.glyph[i] = ids[Math.floor(hash(k + 70001) * ids.length) % ids.length];
    out.field[i] = 1;
  });
  return out;
}
