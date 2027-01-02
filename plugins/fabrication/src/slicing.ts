// Sections for fabrication: a body cut by planes at a fixed spacing, each cut a plate of closed outlines – plain numbers
// only, tested in test/slicing.test.ts. The body comes as triangles in model coordinates (metres).

export type Axis = 'x' | 'y' | 'z';
export type Vec = [number, number, number];
export type Point2 = [number, number];

export interface SliceSettings {
  axis: Axis;
  /** distance between two cuts in metres (the plate thickness, for a stack) */
  spacing: number;
}

export const DEFAULT_SLICES: SliceSettings = { axis: 'z', spacing: 0.01 };

/** a plate: its number, where its plane lies along the axis, and its outlines in the plane's own (u, v) in metres */
export interface Plate {
  number: number;
  /** the axis it lies across */
  axis: Axis;
  at: number;
  outlines: Point2[][];
  /** where its number fits and how much room is there – without one the middle of the plate */
  mark?: { at: Point2; room: number };
}

/** the axis across the planes, and the two axes in them (u, v), so a plate is seen from the positive side of the axis */
const FRAMES: Record<Axis, [number, number, number]> = { x: [0, 1, 2], y: [1, 2, 0], z: [2, 0, 1] };

/** where the cuts lie: every `spacing`, half a spacing in from each end, so the first and the last plate are full */
export const cutPositions = (min: number, max: number, spacing: number, limit = 500) => {
  const length = max - min;
  if (!(spacing > 0) || !(length > 0)) {
    return [];
  }
  const count = Math.min(limit, Math.max(1, Math.round(length / spacing)));
  const step = length / count;
  return Array.from({ length: count }, (_, index) => min + step * (index + 0.5));
};

const key = ([u, v]: Point2) => `${Math.round(u * 1e7)},${Math.round(v * 1e7)}`;

/** joins segments end to end into closed outlines (open chains are left out) */
export const chainSegments = (segments: [Point2, Point2][]): Point2[][] => {
  const starts = new Map<string, number[]>();
  segments.forEach(([start], index) => starts.set(key(start), [...(starts.get(key(start)) ?? []), index]));
  const used = new Set<number>();
  const loops: Point2[][] = [];
  for (let first = 0; first < segments.length; first++) {
    if (used.has(first)) {
      continue;
    }
    const loop: Point2[] = [segments[first][0]];
    let current = first;
    let closed = false;
    while (!used.has(current)) {
      used.add(current);
      const end = segments[current][1];
      if (key(end) === key(loop[0])) {
        closed = true;
        break;
      }
      loop.push(end);
      const next = (starts.get(key(end)) ?? []).find((index) => !used.has(index));
      if (next === undefined) {
        break;
      }
      current = next;
    }
    if (closed && loop.length >= 3) {
      loops.push(loop);
    }
  }
  return loops;
};

/** how far a point may lie off the line between its neighbours to be needless (m) – well below what a laser can do */
const STRAIGHT = 1e-7;

/** an outline without the points amid its straight sides – a cut finds one wherever it crosses from triangle to triangle */
export const withoutNeedless = (outline: Point2[]): Point2[] => {
  const kept: Point2[] = [];
  outline.forEach((point, index) => {
    const before = kept[kept.length - 1] ?? outline[outline.length - 1];
    const after = outline[(index + 1) % outline.length];
    const [ax, ay, bx, by] = [point[0] - before[0], point[1] - before[1], after[0] - point[0], after[1] - point[1]];
    const off = Math.abs(ax * by - ay * bx) / Math.hypot(ax + bx, ay + by);
    // a side that turns straight back is not straight on
    if (!(off < STRAIGHT && ax * bx + ay * by >= 0)) {
      kept.push(point);
    }
  });
  return kept;
};

/**
 * The outlines where the plane `axis = at` cuts the triangles (flat list, 9 numbers each). Each triangle that crosses it
 * gives a segment, turned so the solid lies on its left – the outlines come out counter-clockwise, holes clockwise.
 */
export const sliceAt = (triangles: number[], axis: Axis, at: number): Point2[][] => {
  const [a, u, v] = FRAMES[axis];
  const segments: [Point2, Point2][] = [];
  for (let index = 0; index + 8 < triangles.length; index += 9) {
    // most triangles lie wholly on one side
    const above = triangles[index + a] >= at;
    if (triangles[index + 3 + a] >= at === above && triangles[index + 6 + a] >= at === above) {
      continue;
    }
    const corners: Vec[] = [0, 1, 2].map((corner) => triangles.slice(index + corner * 3, index + corner * 3 + 3) as Vec);
    // a hair off the plane, so a corner lying exactly on it counts to one side
    const sides = corners.map((corner) => corner[a] - at || 1e-12);
    const crossings: Point2[] = [];
    for (let edge = 0; edge < 3; edge++) {
      const [p, q] = [corners[edge], corners[(edge + 1) % 3]];
      const [sp, sq] = [sides[edge], sides[(edge + 1) % 3]];
      if (sp > 0 !== sq > 0) {
        const share = sp / (sp - sq);
        crossings.push([p[u] + (q[u] - p[u]) * share, p[v] + (q[v] - p[v]) * share]);
      }
    }
    if (crossings.length !== 2) {
      continue;
    }
    // the triangle's normal in the plane says which way is outside
    const e1 = corners[1].map((value, axisIndex) => value - corners[0][axisIndex]);
    const e2 = corners[2].map((value, axisIndex) => value - corners[0][axisIndex]);
    const normal = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const [nu, nv] = [normal[u], normal[v]];
    const [start, end] = crossings;
    const along = [end[0] - start[0], end[1] - start[1]];
    // outside is to the right of the direction of travel: (along.v, −along.u) points along the normal
    segments.push(along[1] * nu - along[0] * nv >= 0 ? [start, end] : [end, start]);
  }
  return chainSegments(segments)
    .map(withoutNeedless)
    .filter((outline) => outline.length >= 3);
};

/** the area of an outline (positive counter-clockwise) */
export const signedArea = (outline: Point2[]) =>
  outline.reduce((sum, [x, y], index) => {
    const [nx, ny] = outline[(index + 1) % outline.length];
    return sum + x * ny - nx * y;
  }, 0) / 2;

/** every plate of the body along the axis, numbered from 1; cuts that hit nothing are left out */
export const slicePlates = (triangles: number[], settings: SliceSettings): Plate[] => {
  const [a] = FRAMES[settings.axis];
  let [min, max] = [Infinity, -Infinity];
  for (let index = a; index < triangles.length; index += 3) {
    min = Math.min(min, triangles[index]);
    max = Math.max(max, triangles[index]);
  }
  const plates: Plate[] = [];
  for (const at of cutPositions(min, max, settings.spacing)) {
    const outlines = sliceAt(triangles, settings.axis, at).filter((outline) => Math.abs(signedArea(outline)) > 1e-10);
    if (outlines.length) {
      plates.push({ number: plates.length + 1, axis: settings.axis, at, outlines });
    }
  }
  return plates;
};

/** the (u, v) axes of the plates along an axis, as model axis indices – to draw them in the model */
export const planeAxes = (axis: Axis) => FRAMES[axis];
