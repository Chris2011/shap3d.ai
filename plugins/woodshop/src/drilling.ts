// Holes in a board: where the centres of a row lie and the outline of one hole – plain numbers only, tested in
// test/drilling.test.ts. The holes themselves are cut in drill.ts.

export type Vec = [number, number, number];

export interface DrillSettings {
  /** hole diameter in metres (a dowel: 8 mm) */
  diameter: number;
  /** how deep; at least the board's thickness drills through */
  depth: number;
  /** holes in a row (1 = a single hole) */
  count: number;
  /** distance between the holes of a row (the 32 mm system) */
  spacing: number;
  /** the row runs along the board's length or across it */
  along: 'length' | 'width';
}

export const DEFAULT_DRILL: DrillSettings = { diameter: 0.008, depth: 0.012, count: 1, spacing: 0.032, along: 'length' };

const add = (a: Vec, b: Vec, scale = 1): Vec => [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const length = Math.hypot(...a);
  return length < 1e-12 ? [0, 0, 0] : [a[0] / length, a[1] / length, a[2] / length];
};

/** the direction of a row on a face: the wanted board axis laid into the face (the other one if it stands across it) */
export const rowDirection = (normal: Vec, wanted: Vec, other: Vec): Vec => {
  const inFace = (axis: Vec) => unit(add(axis, normal, -dot(axis, normal)));
  const first = inFace(wanted);
  return Math.hypot(...first) > 0.5 ? first : inFace(other);
};

/** the centres of a row starting at `start`, `count` holes `spacing` apart along `direction` */
export const holeCentres = (start: Vec, direction: Vec, count: number, spacing: number): Vec[] =>
  Array.from({ length: Math.max(1, Math.round(count)) }, (_, index) => add(start, unit(direction), index * spacing));

/** the outline of a hole on a face: a polygon of `segments` corners round `centre`, counter-clockwise seen along -normal */
export const holeOutline = (centre: Vec, normal: Vec, radius: number, segments = 24): Vec[] => {
  const n = unit(normal);
  const helper: Vec = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  const u = unit(cross(helper, n));
  const v = cross(n, u);
  return Array.from({ length: segments }, (_, index) => {
    const angle = (index / segments) * Math.PI * 2;
    return add(add(centre, u, Math.cos(angle) * radius), v, Math.sin(angle) * radius);
  });
};
