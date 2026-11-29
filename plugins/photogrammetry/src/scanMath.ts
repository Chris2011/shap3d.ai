// The numbers behind reading in scans: turning a scan so three points of its floor lie flat on the ground, and the lines
// where a height cuts it (its floor plan) – plain numbers only, tested in test/scanMath.test.ts.

export type Vec = [number, number, number];

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: Vec) => Math.hypot(a[0], a[1], a[2]);

/** the floor's normal from three of its points, pointing up (positive z) – null when they lie on one line */
export const floorNormal = (a: Vec, b: Vec, c: Vec): Vec | null => {
  const normal = cross(sub(b, a), sub(c, a));
  const size = length(normal);
  if (size < 1e-12) {
    return null;
  }
  const sign = normal[2] < 0 ? -1 : 1;
  return [(sign * normal[0]) / size, (sign * normal[1]) / size, (sign * normal[2]) / size];
};

/**
 * The 4 × 4 matrix (column-major, as three.js keeps it) that turns the floor through `a`, `b`, `c` flat: its normal
 * onto +z, about `a`, which then drops onto z = 0 – the shortest turn, so the scan keeps its heading. Null for points on
 * a line.
 */
export const levelMatrix = (a: Vec, b: Vec, c: Vec): number[] | null => {
  const n = floorNormal(a, b, c);
  if (!n) {
    return null;
  }
  // the turn from n onto z (Rodrigues): axis n × z, cos = n.z
  const [x, y, z] = n;
  const cos = z;
  const axis: Vec = [y, -x, 0];
  const sin = Math.hypot(axis[0], axis[1]);
  let r: number[];
  if (sin < 1e-12) {
    r = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  } else {
    const [kx, ky] = [axis[0] / sin, axis[1] / sin];
    const t = 1 - cos;
    // rows of the rotation about (kx, ky, 0)
    r = [t * kx * kx + cos, t * kx * ky, ky * sin, t * kx * ky, t * ky * ky + cos, -kx * sin, -ky * sin, kx * sin, cos];
  }
  // p' = R (p − a) + (a.x, a.y, 0) → translation = (a.x, a.y, 0) − R a
  const ra: Vec = [
    r[0] * a[0] + r[1] * a[1] + r[2] * a[2],
    r[3] * a[0] + r[4] * a[1] + r[5] * a[2],
    r[6] * a[0] + r[7] * a[1] + r[8] * a[2],
  ];
  const move: Vec = [a[0] - ra[0], a[1] - ra[1], -ra[2]];
  return [r[0], r[3], r[6], 0, r[1], r[4], r[7], 0, r[2], r[5], r[8], 0, move[0], move[1], move[2], 1];
};

/** a point moved by a column-major 4 × 4 matrix */
export const applyMatrix = (m: number[], [x, y, z]: Vec): Vec => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];

const key = ([x, y]: [number, number]) => `${Math.round(x * 1e6)},${Math.round(y * 1e6)}`;

/**
 * The lines where the height `z` cuts the triangles (flat list, 9 numbers each), joined end to end into polylines –
 * a scan is an open skin, so lines may stop where it has gaps. Each line as (x, y) points; closed ones repeat their first.
 */
export const cutLines = (triangles: number[], z: number): [number, number][][] => {
  const segments: [[number, number], [number, number]][] = [];
  for (let index = 0; index + 8 < triangles.length; index += 9) {
    const corners = [0, 1, 2].map((corner) => triangles.slice(index + corner * 3, index + corner * 3 + 3) as Vec);
    // a hair off the height, so a corner lying exactly on it counts to one side
    const sides = corners.map((corner) => corner[2] - z || 1e-12);
    const crossings: [number, number][] = [];
    for (let edge = 0; edge < 3; edge++) {
      const [p, q] = [corners[edge], corners[(edge + 1) % 3]];
      const [sp, sq] = [sides[edge], sides[(edge + 1) % 3]];
      if (sp > 0 !== sq > 0) {
        const share = sp / (sp - sq);
        crossings.push([p[0] + (q[0] - p[0]) * share, p[1] + (q[1] - p[1]) * share]);
      }
    }
    if (crossings.length === 2 && key(crossings[0]) !== key(crossings[1])) {
      segments.push([crossings[0], crossings[1]]);
    }
  }
  // join by shared ends, either way round
  const ends = new Map<string, number[]>();
  segments.forEach(([a, b], index) => {
    for (const point of [a, b]) {
      ends.set(key(point), [...(ends.get(key(point)) ?? []), index]);
    }
  });
  const used = new Set<number>();
  const lines: [number, number][][] = [];
  const grow = (line: [number, number][]) => {
    for (;;) {
      const last = line[line.length - 1];
      const next = (ends.get(key(last)) ?? []).find((index) => !used.has(index));
      if (next === undefined) {
        return;
      }
      used.add(next);
      const [a, b] = segments[next];
      line.push(key(a) === key(last) ? b : a);
    }
  };
  segments.forEach(([a, b], index) => {
    if (used.has(index)) {
      return;
    }
    used.add(index);
    const line: [number, number][] = [a, b];
    grow(line);
    line.reverse();
    grow(line);
    lines.push(line);
  });
  return lines;
};
