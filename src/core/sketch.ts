/**
 * Dimensioned sketches: points and lines in a plane, held by conditions – a line horizontal or vertical, two lines at
 * right angles, parallel or equally long, a line's length, a point fixed. Changing a length moves the points as little
 * as they must for every condition to hold again (Gauss–Newton with the smallest change, so what nothing holds stays).
 * Plain numbers only – checked in scripts/checks/sketch.check.mts.
 */

export type Point2 = [number, number];

export type SketchConstraint =
  | { kind: 'horizontal' | 'vertical'; line: number }
  | { kind: 'length'; line: number; value: number }
  /** quiet: set by the sketch itself to keep a circle round – not listed one by one */
  | { kind: 'perpendicular' | 'parallel' | 'equal'; lines: [number, number]; quiet?: boolean }
  | { kind: 'fixed'; point: number; at: Point2 }
  /** how far the second point lies from the first along x or y (signed) – e.g. a hole's corner from the outline's */
  | { kind: 'distanceX' | 'distanceY'; points: [number, number]; value: number }
  /** the points lie on a circle of radius `value` about the point `centre` (a point on no line) */
  | { kind: 'circle'; centre: number; points: number[]; value: number };

export interface Sketch {
  points: Point2[];
  /** a line between two points (their indices) */
  lines: [number, number][];
  constraints: SketchConstraint[];
  /** loops of points that are holes in the face (the rest is its outline) */
  holes?: number[][];
}

/** loops with this many corners or more are round (a circle's): held as a circle, not dimensioned side by side */
export const ROUND_CORNERS = 12;

/** how far a condition may be off and still hold (m) */
const TOLERANCE = 1e-9;
const MAX_STEPS = 60;

const direction = (points: Point2[], [a, b]: [number, number]): Point2 => [points[b][0] - points[a][0], points[b][1] - points[a][1]];
const lengthOf = ([x, y]: Point2) => Math.hypot(x, y);

/** how far each condition is off – one number each, two for a fixed point */
const residuals = (sketch: Sketch, points: Point2[]): number[] =>
  sketch.constraints.flatMap((constraint): number[] => {
    switch (constraint.kind) {
      case 'horizontal':
        return [direction(points, sketch.lines[constraint.line])[1]];
      case 'vertical':
        return [direction(points, sketch.lines[constraint.line])[0]];
      case 'length':
        return [lengthOf(direction(points, sketch.lines[constraint.line])) - constraint.value];
      case 'distanceX':
      case 'distanceY': {
        const axis = constraint.kind === 'distanceX' ? 0 : 1;
        return [points[constraint.points[1]][axis] - points[constraint.points[0]][axis] - constraint.value];
      }
      case 'circle': {
        const [x, y] = points[constraint.centre];
        return constraint.points.map((point) => Math.hypot(points[point][0] - x, points[point][1] - y) - constraint.value);
      }
      case 'fixed':
        return [points[constraint.point][0] - constraint.at[0], points[constraint.point][1] - constraint.at[1]];
      default: {
        const [first, second] = constraint.lines.map((line) => direction(points, sketch.lines[line]));
        const [one, two] = [lengthOf(first), lengthOf(second)];
        if (constraint.kind === 'equal') {
          return [one - two];
        }
        const scale = Math.max(one * two, 1e-12);
        // as sine or cosine of the angle between them, so the size of the sketch does not count
        return [
          constraint.kind === 'perpendicular'
            ? (first[0] * second[0] + first[1] * second[1]) / scale
            : (first[0] * second[1] - first[1] * second[0]) / scale,
        ];
      }
    }
  });

const flat = (points: Point2[]) => points.flat();
const unflat = (values: number[]): Point2[] =>
  Array.from({ length: values.length / 2 }, (_, index) => [values[2 * index], values[2 * index + 1]]);

/** how each condition changes with each coordinate (by small steps – sketches are small) */
const jacobian = (sketch: Sketch, values: number[]) => {
  const base = residuals(sketch, unflat(values));
  const rows = base.map(() => new Array<number>(values.length).fill(0));
  const step = 1e-7;
  for (let column = 0; column < values.length; column++) {
    const moved = [...values];
    moved[column] += step;
    residuals(sketch, unflat(moved)).forEach((value, row) => (rows[row][column] = (value - base[row]) / step));
  }
  return { base, rows };
};

/** solves A x = b (A square) by elimination – null when A is singular */
const solveLinear = (matrix: number[][], vector: number[]): number[] | null => {
  const size = vector.length;
  const rows = matrix.map((row, index) => [...row, vector[index]]);
  for (let column = 0; column < size; column++) {
    let pivot = column;
    for (let row = column + 1; row < size; row++) {
      if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) {
        pivot = row;
      }
    }
    if (Math.abs(rows[pivot][column]) < 1e-18) {
      return null;
    }
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    for (let row = 0; row < size; row++) {
      if (row !== column) {
        const factor = rows[row][column] / rows[column][column];
        for (let k = column; k <= size; k++) {
          rows[row][k] -= factor * rows[column][k];
        }
      }
    }
  }
  return rows.map((row, index) => row[size] / row[index]);
};

/** how many of the conditions are independent of each other (the rank of their rows) */
export const independentCount = (rows: number[][]) => {
  const matrix = rows.map((row) => [...row]);
  let rank = 0;
  const columns = matrix[0]?.length ?? 0;
  for (let column = 0; column < columns && rank < matrix.length; column++) {
    let pivot = rank;
    for (let row = rank + 1; row < matrix.length; row++) {
      if (Math.abs(matrix[row][column]) > Math.abs(matrix[pivot][column])) {
        pivot = row;
      }
    }
    if (Math.abs(matrix[pivot][column]) < 1e-6) {
      continue;
    }
    [matrix[rank], matrix[pivot]] = [matrix[pivot], matrix[rank]];
    for (let row = rank + 1; row < matrix.length; row++) {
      const factor = matrix[row][column] / matrix[rank][column];
      for (let k = column; k < columns; k++) {
        matrix[row][k] -= factor * matrix[rank][k];
      }
    }
    rank++;
  }
  return rank;
};

/**
 * The points moved so every condition holds, each as little as it must; `solved` false when the conditions cannot all
 * hold (they contradict each other) – the points are then as close as they came.
 */
export const solveSketch = (sketch: Sketch): { points: Point2[]; solved: boolean } => {
  let values = flat(sketch.points);
  for (let step = 0; step < MAX_STEPS; step++) {
    const { base, rows } = jacobian(sketch, values);
    if (base.every((value) => Math.abs(value) < TOLERANCE)) {
      return { points: unflat(values), solved: true };
    }
    // the smallest change that undoes the error: dx = −Jᵀ (J Jᵀ + λ) ⁻¹ r, a little damping for conditions said twice
    const product = rows.map((row, i) =>
      rows.map((other, j) => row.reduce((sum, value, k) => sum + value * other[k], 0) + (i === j ? 1e-10 : 0)),
    );
    const weights = solveLinear(product, base);
    if (!weights) {
      break;
    }
    values = values.map((value, column) => value - rows.reduce((sum, row, index) => sum + row[column] * weights[index], 0));
  }
  const points = unflat(values);
  return { points, solved: residuals(sketch, points).every((value) => Math.abs(value) < 1e-6) };
};

/**
 * A sketch of a closed outline (and the holes in it) as it is drawn: sides that are horizontal or vertical stay so,
 * corners at right angles stay square, every side gets its length – but only as many conditions as are independent, so
 * changing one length never fights another (a rectangle gets two lengths, not four). The first point stays where it is;
 * a hole keeps its shape and gets its place – its first corner from the outline's first along x and y. A round loop
 * (ROUND_CORNERS) becomes a circle about a centre point of its own, with its radius – a hole's place is its centre's.
 */
export const sketchOfOutline = (outline: Point2[], holes: Point2[][] = []): Sketch => {
  const sketch: Sketch = { points: [], lines: [], constraints: [], ...(holes.length ? { holes: [] } : {}) };
  const candidates: SketchConstraint[] = [{ kind: 'fixed', point: 0, at: [outline[0][0], outline[0][1]] }];
  const lengths: SketchConstraint[] = [];
  /** where each hole lies: its first corner measured from the outline's first along x and y */
  const places: SketchConstraint[] = [];
  for (const [index, loop] of [outline, ...holes].entries()) {
    const first = sketch.points.length;
    const corners = loop.map((_, at) => first + at);
    sketch.points.push(...loop.map(([x, y]): Point2 => [x, y]));
    const lines = corners.map((point, at): [number, number] => [point, corners[(at + 1) % corners.length]]);
    const firstLine = sketch.lines.length;
    sketch.lines.push(...lines);
    if (index > 0) {
      sketch.holes!.push(corners);
    }
    if (loop.length >= ROUND_CORNERS) {
      // round: its corners on a circle about a centre of its own, the sides equally long – a diameter and a place
      const centre = sketch.points.length;
      const middle: Point2 = [loop.reduce((sum, [x]) => sum + x, 0) / loop.length, loop.reduce((sum, [, y]) => sum + y, 0) / loop.length];
      sketch.points.push(middle);
      const radius = loop.reduce((sum, [x, y]) => sum + Math.hypot(x - middle[0], y - middle[1]), 0) / loop.length;
      candidates.push({ kind: 'circle', centre, points: corners, value: radius });
      lines.slice(1).forEach((_, at) => candidates.push({ kind: 'equal', lines: [firstLine + at, firstLine + at + 1], quiet: true }));
      if (index > 0) {
        places.push({ kind: 'distanceX', points: [0, centre], value: middle[0] - outline[0][0] });
        places.push({ kind: 'distanceY', points: [0, centre], value: middle[1] - outline[0][1] });
      }
      continue;
    }
    const sides = lines.map((line) => direction(sketch.points, line));
    sides.forEach(([x, y], at) => {
      const length = Math.hypot(x, y);
      if (Math.abs(y) < 1e-6 * length) {
        candidates.push({ kind: 'horizontal', line: firstLine + at });
      } else if (Math.abs(x) < 1e-6 * length) {
        candidates.push({ kind: 'vertical', line: firstLine + at });
      }
    });
    sides.forEach((side, at) => {
      const next = sides[(at + 1) % sides.length];
      if (Math.abs(side[0] * next[0] + side[1] * next[1]) < 1e-6 * lengthOf(side) * lengthOf(next)) {
        candidates.push({ kind: 'perpendicular', lines: [firstLine + at, firstLine + ((at + 1) % sides.length)] });
      }
    });
    sides.forEach((side, at) => lengths.push({ kind: 'length', line: firstLine + at, value: lengthOf(side) }));
    if (index > 0) {
      for (const [kind, axis] of [
        ['distanceX', 0],
        ['distanceY', 1],
      ] as const) {
        places.push({ kind, points: [0, first], value: loop[0][axis] - outline[0][axis] });
      }
    }
  }
  // the lengths last, so the shape's own conditions come first and a length is only added where it is still needed
  const values = flat(sketch.points);
  let rank = 0;
  for (const candidate of [...candidates, ...lengths, ...places]) {
    const trial = { ...sketch, constraints: [...sketch.constraints, candidate] };
    const next = independentCount(jacobian(trial, values).rows);
    if (next > rank) {
      sketch.constraints.push(candidate);
      rank = next;
    }
  }
  return sketch;
};

/** the sketch with one length or distance changed and solved again – null when it cannot be */
export const withLength = (sketch: Sketch, constraint: number, value: number): Sketch | null => {
  const changed: Sketch = {
    ...sketch,
    constraints: sketch.constraints.map((each, index) => (index === constraint && 'value' in each ? { ...each, value } : each)),
  };
  const { points, solved } = solveSketch(changed);
  return solved ? { ...changed, points } : null;
};

/**
 * The sketch with one more condition, solved – or why not: `redundant` when it already follows from the others (it
 * would only fight them later), `conflict` when it cannot hold together with them.
 */
export const withConstraint = (sketch: Sketch, constraint: SketchConstraint): Sketch | 'redundant' | 'conflict' => {
  const values = flat(sketch.points);
  const before = independentCount(jacobian(sketch, values).rows);
  const added: Sketch = { ...sketch, constraints: [...sketch.constraints, constraint] };
  if (independentCount(jacobian(added, values).rows) <= before) {
    return 'redundant';
  }
  const { points, solved } = solveSketch(added);
  return solved ? { ...added, points } : 'conflict';
};

/** the sketch's loops as point lists: the outline's corners first (on a line, in no hole), then each hole's */
export const loopsOf = (sketch: Sketch): number[][] => {
  const inHoles = new Set((sketch.holes ?? []).flat());
  return [[...new Set(sketch.lines.flat())].filter((point) => !inHoles.has(point)), ...(sketch.holes ?? [])];
};

/** a round loop's centre – the point right after its corners (see sketchOfOutline) – or null for a loop with corners */
export const centreOf = (loop: number[]) => (loop.length >= ROUND_CORNERS ? loop[loop.length - 1] + 1 : null);

/**
 * A loop's place or diameter as a new condition, at what it is now: its centre (a corner loop: its first corner) from
 * a point – the outline's first corner unless given – along x or y, or a round loop's radius. Loop 0 is the outline, 1
 * the first hole.
 */
export const loopConstraint = (sketch: Sketch, kind: 'distanceX' | 'distanceY' | 'circle', loop: number, from = 0): SketchConstraint => {
  const corners = loopsOf(sketch)[loop];
  const centre = centreOf(corners);
  const anchor = centre ?? corners[0];
  if (kind === 'circle') {
    const [x, y] = sketch.points[anchor];
    const radius =
      corners.reduce((sum, point) => sum + Math.hypot(sketch.points[point][0] - x, sketch.points[point][1] - y), 0) / corners.length;
    return { kind, centre: anchor, points: corners, value: radius };
  }
  const axis = kind === 'distanceX' ? 0 : 1;
  return { kind, points: [from, anchor], value: sketch.points[anchor][axis] - sketch.points[from][axis] };
};

/** the sketch without one condition – nothing moves, the points are only freer */
export const withoutConstraint = (sketch: Sketch, constraint: number): Sketch => ({
  ...sketch,
  constraints: sketch.constraints.filter((_, index) => index !== constraint),
});
