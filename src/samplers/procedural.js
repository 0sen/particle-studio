import { makePointSet, normalise, rotatePointSet } from '../core/pointset.js';
import { OVERSAMPLE, evenOrder, takePoints } from '../core/spacing.js';
import { isLand } from './landmask.js';

const TAU = Math.PI * 2;
const GLOBE_FRONT = 15; // degrees east

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => mul(a, 1 / len(a));

function onSphere(rng) {
  const z = rng() * 2 - 1;
  const a = rng() * TAU;
  const r = Math.sqrt(1 - z * z);
  return [r * Math.cos(a), r * Math.sin(a), z];
}

function basis(d) {
  const up = Math.abs(d[1]) < 0.99 ? [0, 1, 0] : [1, 0, 0];
  const u = unit(cross(d, up));
  return [u, cross(d, u)];
}

const custom = (area, sample) => ({ area, sample });
const weight = (part, area) => ({ ...part, area });

function ellipsoid(c, [a, b, d]) {
  const p = 1.6;
  const area = 4 * Math.PI * (((a * b) ** p + (a * d) ** p + (b * d) ** p) / 3) ** (1 / p);
  return custom(area, (rng) => {
    const s = onSphere(rng);
    return [c[0] + s[0] * a, c[1] + s[1] * b, c[2] + s[2] * d];
  });
}
const sphere = (c, r) => ellipsoid(c, [r, r, r]);

// Open tube from a to b whose radius goes from r0 to r1.
function frustum(a, b, r0, r1) {
  const axis = sub(b, a);
  const h = len(axis);
  const [u, v] = basis(mul(axis, 1 / h));
  const rmax = Math.max(r0, r1);
  return custom(Math.PI * (r0 + r1) * Math.hypot(h, r0 - r1), (rng) => {
    let t;
    do { t = rng(); } while (rng() * rmax > r0 + (r1 - r0) * t);
    const r = r0 + (r1 - r0) * t;
    const ang = rng() * TAU;
    const cx = Math.cos(ang) * r;
    const sy = Math.sin(ang) * r;
    return [
      a[0] + axis[0] * t + u[0] * cx + v[0] * sy,
      a[1] + axis[1] * t + u[1] * cx + v[1] * sy,
      a[2] + axis[2] * t + u[2] * cx + v[2] * sy,
    ];
  });
}
const cylinder = (a, b, r) => frustum(a, b, r, r);
const tube = (points, r) => points.slice(1).map((p, i) => cylinder(points[i], p, r));

// Parallelogram from corner o along edges u and v.
function quad(o, u, v) {
  return custom(len(cross(u, v)), (rng) => add(o, add(mul(u, rng()), mul(v, rng()))));
}

function tri(a, b, c) {
  const ab = sub(b, a);
  const ac = sub(c, a);
  return custom(0.5 * len(cross(ab, ac)), (rng) => {
    const s = Math.sqrt(rng());
    const t = rng();
    return add(a, add(mul(ab, s * (1 - t)), mul(ac, s * t)));
  });
}

function box(c, [sx, sy, sz]) {
  const [hx, hy, hz] = [sx / 2, sy / 2, sz / 2];
  const o = [c[0] - hx, c[1] - hy, c[2] - hz];
  const X = [sx, 0, 0];
  const Y = [0, sy, 0];
  const Z = [0, 0, sz];
  return [
    quad(o, X, Y), quad(add(o, Z), X, Y),
    quad(o, X, Z), quad(add(o, Y), X, Z),
    quad(o, Y, Z), quad(add(o, X), Y, Z),
  ];
}

// axis is the direction the ring's hole faces: 'x', 'y' or 'z'.
function torus(c, R, r, axis = 'z') {
  return custom(4 * Math.PI * Math.PI * R * r, (rng) => {
    const u = rng() * TAU;
    const v = rng() * TAU;
    const d = R + r * Math.cos(v);
    const l = [Math.cos(u) * d, Math.sin(u) * d, r * Math.sin(v)];
    const p = axis === 'z' ? l : axis === 'y' ? [l[0], l[2], l[1]] : [l[2], l[0], l[1]];
    return add(c, p);
  });
}

// Extrudes a convex 2D outline [[x, y], ...] from z0 to z1, with caps.
function extrude(poly, z0, z1) {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  return poly.map((p, i) => {
    const q = poly[(i + 1) % poly.length];
    return [
      quad([p[0], p[1], z0], [q[0] - p[0], q[1] - p[1], 0], [0, 0, z1 - z0]),
      tri([cx, cy, z0], [p[0], p[1], z0], [q[0], q[1], z0]),
      tri([cx, cy, z1], [p[0], p[1], z1], [q[0], q[1], z1]),
    ];
  });
}

const brainLobe = (cx) => custom(6, (rng) => {
  const d = onSphere(rng);
  const f = 1 + 0.07 * Math.sin(11 * d[0] + 3 * Math.sin(7 * d[1])) * Math.cos(9 * d[2] + 2 * Math.sin(8 * d[0]));
  return [cx + d[0] * 0.5 * f, d[1] * 0.62 * f, d[2] * 0.8 * f];
});

const SHIELD = [[-0.6, 0.7], [0, 0.85], [0.6, 0.7], [0.6, 0.1], [0.4, -0.45], [0, -0.85], [-0.4, -0.45], [-0.6, 0.1]];

const SUBJECTS = {
  brain: () => [
    brainLobe(-0.4), brainLobe(0.4),
    ellipsoid([0, -0.5, -0.5], [0.45, 0.25, 0.3]),
    cylinder([0, -0.5, -0.2], [0, -1.05, -0.1], 0.12),
  ],
  lightbulb: () => [
    sphere([0, 0.35, 0], 0.62),
    frustum([0, -0.12, 0], [0, -0.45, 0], 0.42, 0.26),
    [-0.5, -0.6, -0.7, -0.8].map((y) => torus([0, y, 0], 0.25, 0.045, 'y')),
    sphere([0, -0.9, 0], 0.1),
    tube([[-0.12, -0.4, 0], [-0.15, 0.2, 0], [-0.05, 0.4, 0], [0.05, 0.25, 0], [0.15, 0.4, 0], [0.12, -0.4, 0]], 0.02),
  ],
  seed: () => {
    // A cotyledon leaf: a flat oval centred on c, tilted up by angle (radians) in the xy plane.
    const leaf = (c, angle) => custom(0.25, (rng) => {
      const s = onSphere(rng);
      const [x, y, z] = [s[0] * 0.28, s[1] * 0.04, s[2] * 0.14];
      return [c[0] + x * Math.cos(angle) - y * Math.sin(angle), c[1] + x * Math.sin(angle) + y * Math.cos(angle), c[2] + z];
    });
    return [
      ellipsoid([0, -0.45, 0], [0.55, 0.33, 0.33]),
      tube([[-0.15, -0.72, 0], [-0.22, -0.9, 0.02], [-0.12, -1.08, 0]], 0.03),
      tube([[0.05, -0.15, 0], [0.12, 0.12, 0], [0.06, 0.4, 0], [0, 0.58, 0]], 0.04),
      leaf([-0.24, 0.7, 0], -0.45),
      leaf([0.24, 0.7, 0], 0.45),
    ];
  },
  tree: () => [
    frustum([0, -1, 0], [0, -0.05, 0], 0.17, 0.09),
    tube([[0, -0.3, 0], [0.4, 0.1, 0.1]], 0.05),
    tube([[0, -0.2, 0], [-0.4, 0.15, -0.1]], 0.05),
    [[0, 0.5, 0, 0.5], [0.45, 0.25, 0.15, 0.35], [-0.45, 0.3, -0.15, 0.35], [0.15, 0.75, -0.25, 0.3], [-0.2, 0.7, 0.25, 0.3]]
      .map(([x, y, z, r]) => sphere([x, y, z], r)),
  ],
  rocket: () => [
    cylinder([0, -0.5, 0], [0, 0.45, 0], 0.28),
    frustum([0, 0.45, 0], [0, 1, 0], 0.28, 0.001),
    frustum([0, -0.5, 0], [0, -0.72, 0], 0.18, 0.27),
    [0, 1, 2].map((i) => {
      const c = Math.cos((i * TAU) / 3);
      const s = Math.sin((i * TAU) / 3);
      return tri([0.28 * c, -0.1, 0.28 * s], [0.28 * c, -0.55, 0.28 * s], [0.62 * c, -0.75, 0.62 * s]);
    }),
    torus([0, 0.15, 0.28], 0.1, 0.02, 'z'),
  ],
  planet: () => [
    sphere([0, 0, 0], 0.6),
    custom(3, (rng) => {
      const r = Math.sqrt(0.85 ** 2 + rng() * (1.2 ** 2 - 0.85 ** 2));
      const a = rng() * TAU;
      const x = r * Math.cos(a);
      return [x, x * 0.25, r * Math.sin(a)];
    }),
    sphere([0.95, 0.6, 0.2], 0.08),
    sphere([-0.8, -0.55, -0.4], 0.05),
  ],
  trophy: () => {
    // Cup profile as [y, radius] from the foot of the bowl to the rim.
    const cup = [[-0.2, 0.07], [-0.1, 0.22], [0.05, 0.33], [0.25, 0.4], [0.45, 0.46], [0.58, 0.52]];
    return [
      cup.slice(1).map(([y, r], i) => frustum([0, cup[i][0], 0], [0, y, 0], cup[i][1], r)),
      torus([0, 0.58, 0], 0.52, 0.025, 'y'),
      [-1, 1].map((s) => tube([[s * 0.42, 0.42], [s * 0.72, 0.38], [s * 0.76, 0.18], [s * 0.6, 0.02], [s * 0.34, -0.04]]
        .map(([x, y]) => [x, y, 0]), 0.04)),
      cylinder([0, -0.2, 0], [0, -0.6, 0], 0.06),
      sphere([0, -0.38, 0], 0.1),
      box([0, -0.68, 0], [0.5, 0.16, 0.36]),
      box([0, -0.86, 0], [0.72, 0.2, 0.5]),
    ];
  },
  dna: () => {
    const strand = (k) => Array.from({ length: 41 }, (_, i) => {
      const t = i / 40;
      const a = t * TAU * 2 + k * Math.PI;
      return [0.4 * Math.cos(a), -1 + 2 * t, 0.4 * Math.sin(a)];
    });
    const A = strand(0);
    const B = strand(1);
    return [tube(A, 0.05), tube(B, 0.05), A.filter((_, i) => i % 2 === 0).map((p, j) => cylinder(p, B[j * 2], 0.025))];
  },
  figure: () => [
    sphere([0, 0.8, 0], 0.16),
    frustum([0, 0.6, 0], [0, 0.02, 0], 0.22, 0.15),
    [-1, 1].map((s) => [
      tube([[s * 0.22, 0.55, 0], [s * 0.42, 0.2, 0], [s * 0.46, -0.12, 0]], 0.06),
      tube([[s * 0.1, 0.02, 0], [s * 0.14, -0.5, 0], [s * 0.15, -1, 0]], 0.075),
    ]),
  ],
  // Only the outer tiles of a 3 x 3 x 3 block, so the gaps between the parts stay visible.
  cube: () => {
    const parts = [];
    for (const axis of [0, 1, 2]) for (const side of [-1, 1]) for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) {
      const [a, b] = [0, 1, 2].filter((k) => k !== axis);
      const o = [0, 0, 0];
      const u = [0, 0, 0];
      const v = [0, 0, 0];
      o[axis] = side * 0.51;
      o[a] = i * 0.36 - 0.135;
      o[b] = j * 0.36 - 0.135;
      u[a] = 0.27;
      v[b] = 0.27;
      parts.push(quad(o, u, v));
    }
    return parts;
  },
  skyline: () => {
    const rng = mulberry32(7);
    const parts = [quad([-1.1, -0.6, -0.4], [2.2, 0, 0], [0, 0, 0.8])];
    for (let x = -1.05; x < 1;) {
      const w = 0.12 + rng() * 0.14;
      const cx = x + w / 2;
      // Taller towards the middle, like a downtown.
      const h = 0.25 + rng() * 0.55 + 0.45 * (1 - Math.abs(cx));
      const d = 0.2 + rng() * 0.2;
      const z = (rng() - 0.5) * 0.3;
      const top = -0.6 + h;
      parts.push(box([cx, -0.6 + h / 2, z], [w, h, d]));
      const roof = rng();
      if (roof < 0.35) {
        const h2 = 0.1 + rng() * 0.25;
        parts.push(box([cx, top + h2 / 2, z], [w * 0.6, h2, d * 0.6]));
        parts.push(cylinder([cx, top + h2, z], [cx, top + h2 + 0.18, z], 0.015));
      } else if (roof < 0.55) {
        parts.push(frustum([cx, top, z], [cx, top + 0.3, z], w * 0.4, 0.002));
      } else if (roof < 0.7) {
        parts.push(cylinder([cx, top, z], [cx, top + 0.2, z], 0.015));
      }
      x += w + 0.015;
    }
    return parts;
  },
  // The continents only: points spread evenly over the sphere and kept where the land mask says land.
  // North is +y; GLOBE_FRONT is the longitude that faces the camera (Africa and Europe).
  globe: () => [custom(1, (rng) => {
    for (;;) {
      const [x, y, z] = onSphere(rng);
      const lat = Math.asin(y) * (360 / TAU);
      const lon = Math.atan2(x, z) * (360 / TAU) + GLOBE_FRONT;
      if (isLand(lat, lon)) return [x, y, z];
    }
  })],
  network: () => {
    const rng = mulberry32(11);
    const nodes = Array.from({ length: 22 }, () => mul(onSphere(rng), Math.cbrt(rng()) * 0.9));
    const parts = nodes.map((n) => sphere(n, 0.07));
    for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
      if (len(sub(nodes[i], nodes[j])) < 0.7) parts.push(cylinder(nodes[i], nodes[j], 0.012));
    }
    return parts;
  },
  heart: () => [custom(1, (rng) => {
    const u = rng() * TAU;
    const s = Math.sqrt(rng());
    const X = 16 * Math.sin(u) ** 3;
    const Y = 13 * Math.cos(u) - 5 * Math.cos(2 * u) - 2 * Math.cos(3 * u) - Math.cos(4 * u);
    const z = (rng() < 0.5 ? -1 : 1) * 0.4 * Math.sqrt(1 - s * s);
    return [(s * X) / 17, (s * Y) / 17 + 0.1, z];
  })],
  home: () => [
    box([0, -0.35, 0], [1.2, 0.8, 1]),
    quad([-0.7, 0.05, -0.55], [0.7, 0.55, 0], [0, 0, 1.1]),
    quad([0.7, 0.05, -0.55], [-0.7, 0.55, 0], [0, 0, 1.1]),
    tri([-0.6, 0.05, 0.5], [0.6, 0.05, 0.5], [0, 0.52, 0.5]),
    tri([-0.6, 0.05, -0.5], [0.6, 0.05, -0.5], [0, 0.52, -0.5]),
    box([0.35, 0.5, 0], [0.15, 0.4, 0.15]),
  ],
  key: () => [
    torus([-0.6, 0, 0], 0.28, 0.07, 'z'),
    cylinder([-0.32, 0, 0], [0.9, 0, 0], 0.06),
    box([0.55, -0.14, 0], [0.08, 0.2, 0.06]),
    box([0.72, -0.11, 0], [0.08, 0.14, 0.06]),
    box([0.86, -0.14, 0], [0.06, 0.2, 0.06]),
  ],
  shield: () => [
    extrude(SHIELD, -0.08, 0.08),
    extrude(SHIELD.map(([x, y]) => [x * 0.6, y * 0.6]), 0.08, 0.14),
  ],
  book: () => [
    cylinder([0, -0.24, -0.58], [0, -0.24, 0.58], 0.03),
    [-1, 1].map((s) => quad([0, -0.25, -0.58], [s * 0.92, 0, 0], [0, 0, 1.16])),
    // Pages arch up from the spine and settle at the fore-edge.
    [0, 1, 2, 3].map((k) => [-1, 1].map((s) => custom(1, (rng) => {
      const u = rng();
      return [s * 0.86 * u, -0.22 + (0.14 + k * 0.07) * Math.sin(Math.PI * u) ** 0.5, -0.55 + 1.1 * rng()];
    }))),
  ],
  cap: () => [
    quad([-1, 0.25, 0], [1, 0, 1], [1, 0, -1]),
    quad([-1, 0.2, 0], [1, 0, 1], [1, 0, -1]),
    frustum([0, 0.2, 0], [0, -0.3, 0], 0.5, 0.56),
    sphere([0, 0.28, 0], 0.06),
    tube([[0, 0.3, 0], [0.85, 0.27, 0], [0.88, -0.25, 0]], 0.02),
    frustum([0.88, -0.25, 0], [0.88, -0.5, 0], 0.02, 0.07),
  ],
  bubble: () => [
    ellipsoid([0, 0.1, 0], [1, 0.68, 0.3]),
    frustum([-0.45, -0.45, 0], [-0.75, -0.95, 0], 0.2, 0.001),
    [-0.4, 0, 0.4].map((x) => sphere([x, 0.1, 0.32], 0.09)),
  ],
  soundwave: () => Array.from({ length: 15 }, (_, i) => {
    const x = -0.98 + i * 0.14;
    const h = 0.15 + 0.75 * Math.abs(Math.sin(i * 1.3)) * Math.sin((Math.PI * (i + 0.5)) / 15);
    return [cylinder([x, -h, 0], [x, h, 0], 0.045), sphere([x, h, 0], 0.045), sphere([x, -h, 0], 0.045)];
  }),
};

// Rotations in degrees (about x, then y, then z) for subjects that read better off-axis
// to the camera, which looks down -z.
const VIEW = {
  cube: [29.7, 31.3, 16.5], // a 35-degree turn about y, then tipped 25 degrees towards the camera
  book: [30, 0, 0], // pages tipped towards the camera
};

export const SUBJECT_NAMES = Object.keys(SUBJECTS);

export function sampleSubject(name, count, seed = 1) {
  if (!SUBJECTS[name]) throw new Error(`Unknown subject: ${name}`);
  const parts = SUBJECTS[name]().flat(Infinity);
  const rng = mulberry32(seed);
  const cumulative = [];
  let total = 0;
  for (const p of parts) { total += p.area; cumulative.push(total); }
  // Candidates are spread over the parts by area; the evenly spaced ones are kept.
  const candidates = new Float32Array(count * OVERSAMPLE * 3);
  for (let i = 0; i < count * OVERSAMPLE; i++) {
    const x = rng() * total;
    let k = 0;
    while (cumulative[k] < x) k++;
    candidates.set(parts[k].sample(rng), i * 3);
  }
  const ps = makePointSet(takePoints(evenOrder(candidates, count), candidates).positions);
  // The globe is already a centred unit sphere; fitting it to its points would pull it towards the land.
  if (name === 'globe') return ps;
  return normalise(VIEW[name] ? rotatePointSet(ps, VIEW[name]) : ps);
}
