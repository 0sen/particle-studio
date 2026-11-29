export function makePointSet(positions, colors = null) {
  return { positions, colors, count: positions.length / 3 };
}

export function normalise(ps) {
  const p = ps.positions;
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i++) {
    const k = i % 3;
    if (p[i] < min[k]) min[k] = p[i];
    if (p[i] > max[k]) max[k] = p[i];
  }
  const c = min.map((m, k) => (m + max[k]) / 2);
  let r = 0;
  for (let i = 0; i < p.length; i += 3) {
    r = Math.max(r, Math.hypot(p[i] - c[0], p[i + 1] - c[1], p[i + 2] - c[2]));
  }
  const s = r > 0 ? 1 / r : 1;
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) out[i] = (p[i] - c[i % 3]) * s;
  return makePointSet(out, ps.colors);
}

const hash = (n) => {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
};

// Truncates, or repeats points with a +/-0.01 jitter so repeats do not overlap exactly.
export function padToCount(ps, count) {
  if (ps.count === count) return ps;
  const positions = new Float32Array(count * 3);
  const colors = ps.colors ? new Uint8Array(count * 3) : null;
  for (let i = 0; i < count; i++) {
    const j = i % ps.count;
    for (let k = 0; k < 3; k++) {
      const jitter = i < ps.count ? 0 : (hash(i * 3 + k + 1) - 0.5) * 0.02;
      positions[i * 3 + k] = ps.positions[j * 3 + k] + jitter;
      if (colors) colors[i * 3 + k] = ps.colors[j * 3 + k];
    }
  }
  return makePointSet(positions, colors);
}

// Rotates positions about the origin by [x, y, z] degrees, applied about x, then y, then z.
export function rotatePointSet(ps, [rx, ry, rz]) {
  const r = (d) => (d * Math.PI) / 180;
  const [cx, sx, cy, sy, cz, sz] = [r(rx), r(ry), r(rz)].flatMap((a) => [Math.cos(a), Math.sin(a)]);
  const p = ps.positions;
  const out = new Float32Array(p.length);
  for (let i = 0; i < p.length; i += 3) {
    let [x, y, z] = [p[i], p[i + 1], p[i + 2]];
    [y, z] = [y * cx - z * sx, y * sx + z * cx];
    [x, z] = [x * cy + z * sy, z * cy - x * sy];
    [x, y] = [x * cz - y * sz, x * sz + y * cz];
    out[i] = x;
    out[i + 1] = y;
    out[i + 2] = z;
  }
  return makePointSet(out, ps.colors ? ps.colors.slice() : null);
}
