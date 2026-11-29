// Even spacing. Points scattered at random clump and leave gaps; a sampler instead draws several times
// more candidates than it needs and keeps the ones evenOrder() picks.

// How many candidates a sampler draws per point it keeps.
export const OVERSAMPLE = 4;

const CELLS_PER_AXIS = 128;
const SHRINK = 0.72;

// Returns the indices of up to `count` of the candidate points (xyz triples), chosen so that no two are
// closer than they need to be, and ordered so that every prefix of the result is evenly spread too
// (a sculpture drawn with fewer particles uses the first ones).
//
// It works coarse to fine: with a large minimum distance it takes every candidate, in the order given,
// that keeps that distance from all points taken so far; then it shrinks the distance and goes again,
// until it has enough. The order of the candidates is the only source of randomness.
export function evenOrder(positions, count) {
  const n = positions.length / 3;
  const want = Math.min(count, n);
  const picked = new Uint32Array(want);
  if (n <= count) {
    for (let i = 0; i < n; i++) picked[i] = i;
    return picked;
  }

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i++) {
    const k = i % 3;
    if (positions[i] < min[k]) min[k] = positions[i];
    if (positions[i] > max[k]) max[k] = positions[i];
  }
  const extent = max.map((m, k) => m - min[k]);
  const largest = Math.max(extent[0], extent[1], extent[2]);
  const taken = new Uint8Array(n);
  let found = 0;

  if (largest > 0) {
    const next = new Int32Array(n);
    for (let r = largest / 8; found < want && r > largest * 1e-5; r *= SHRINK) {
      // A grid of cells at least r wide, so any point within r of another is in one of the 27 cells around it.
      const cell = Math.max(r, largest / CELLS_PER_AXIS);
      const nx = Math.floor(extent[0] / cell) + 1;
      const ny = Math.floor(extent[1] / cell) + 1;
      const nz = Math.floor(extent[2] / cell) + 1;
      const head = new Int32Array(nx * ny * nz).fill(-1);
      const cellOf = (i) => [
        Math.floor((positions[i * 3] - min[0]) / cell),
        Math.floor((positions[i * 3 + 1] - min[1]) / cell),
        Math.floor((positions[i * 3 + 2] - min[2]) / cell),
      ];
      const insert = (i, cx, cy, cz) => {
        const c = (cz * ny + cy) * nx + cx;
        next[i] = head[c];
        head[c] = i;
      };
      for (let k = 0; k < found; k++) insert(picked[k], ...cellOf(picked[k]));

      const r2 = r * r;
      for (let i = 0; i < n && found < want; i++) {
        if (taken[i]) continue;
        const [cx, cy, cz] = cellOf(i);
        const x = positions[i * 3];
        const y = positions[i * 3 + 1];
        const z = positions[i * 3 + 2];
        let clear = true;
        for (let dz = -1; dz <= 1 && clear; dz++) {
          const zz = cz + dz;
          if (zz < 0 || zz >= nz) continue;
          for (let dy = -1; dy <= 1 && clear; dy++) {
            const yy = cy + dy;
            if (yy < 0 || yy >= ny) continue;
            for (let dx = -1; dx <= 1 && clear; dx++) {
              const xx = cx + dx;
              if (xx < 0 || xx >= nx) continue;
              for (let j = head[(zz * ny + yy) * nx + xx]; j !== -1; j = next[j]) {
                const ex = positions[j * 3] - x;
                const ey = positions[j * 3 + 1] - y;
                const ez = positions[j * 3 + 2] - z;
                if (ex * ex + ey * ey + ez * ez < r2) { clear = false; break; }
              }
            }
          }
        }
        if (clear) {
          taken[i] = 1;
          picked[found++] = i;
          insert(i, cx, cy, cz);
        }
      }
    }
  }
  // Candidates that coincide (a flat or degenerate source) are taken in order to make up the number.
  for (let i = 0; i < n && found < want; i++) {
    if (!taken[i]) picked[found++] = i;
  }
  return picked;
}

// Copies the chosen points (and their colours, if any) out of candidate arrays.
export function takePoints(indices, positions, colors = null) {
  const outPositions = new Float32Array(indices.length * 3);
  const outColors = colors ? new Uint8Array(indices.length * 3) : null;
  for (let k = 0; k < indices.length; k++) {
    const i = indices[k] * 3;
    outPositions.set(positions.subarray(i, i + 3), k * 3);
    if (outColors) outColors.set(colors.subarray(i, i + 3), k * 3);
  }
  return { positions: outPositions, colors: outColors };
}
