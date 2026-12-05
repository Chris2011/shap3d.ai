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
  /** pocket holes instead (POCKET): slanted towards the board's nearer end, the row across the board */
  pocket?: boolean;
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

/** a pocket hole as a pocket-hole jig drills it: 15° to the face, a stepped bit Ø 9.5 mm with a Ø 3.5 mm tip this long */
export const POCKET = { angle: 15, bore: 0.0095, pilot: 0.0035, tip: 0.01 };

/**
 * A pocket hole from a board's wide face (`normal` out of it) towards its end (`toEnd`, in the face, `endDistance` from
 * `at`), coming out in the middle of the end's thickness: its mouth on the face, the axis's start (outside, so the whole
 * bore opens on the face), the axis out of the board, how deep it goes from that start and how deep the wide bore goes.
 */
export const pocketHole = (at: Vec, normal: Vec, toEnd: Vec, endDistance: number, thickness: number) => {
  const angle = (POCKET.angle * Math.PI) / 180;
  const into = unit(add(add([0, 0, 0], toEnd, Math.cos(angle)), normal, -Math.sin(angle)));
  // from the mouth to the end's middle, and back out until the bore's rim is clear of the face
  const run = thickness / 2 / Math.sin(angle);
  const back = POCKET.bore / 2 / Math.tan(angle);
  const mouth = add(at, toEnd, endDistance - run * Math.cos(angle));
  return {
    mouth,
    origin: add(mouth, into, -back),
    axis: add([0, 0, 0], into, -1),
    exit: add(mouth, into, run),
    depth: back + run + 0.002,
    boreDepth: back + run - POCKET.tip,
  };
};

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
