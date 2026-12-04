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
  | { kind: 'circle'; centre: number; points: number[]; value: number }
  /** the line touches the circle about `centre` at its end `point`: at right angles to the radius there */
  | { kind: 'tangent'; line: number; centre: number; point: number };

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
      case 'tangent': {
        const along = direction(points, sketch.lines[constraint.line]);
        const [x, y] = points[constraint.centre];
        const radius: Point2 = [points[constraint.point][0] - x, points[constraint.point][1] - y];
        // as the cosine of the angle between line and radius, so the size does not count
        return [(along[0] * radius[0] + along[1] * radius[1]) / Math.max(lengthOf(along) * lengthOf(radius), 1e-12)];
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

/** the centre of the circle through three points */
const circumcentre = ([ax, ay]: Point2, [bx, by]: Point2, [cx, cy]: Point2): Point2 => {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const [a2, b2, c2] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
  return [(a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d];
};

/**
 * The arcs drawn into a loop: runs of 3 sides or more, as long as each other, each turning from the one before by the
 * same small angle (up to 45°) – as the sides' indices in order (round the end of the loop too). A loop that is one
 * such run all round comes back as one run of all its sides.
 */
export const arcsOf = (loop: Point2[]): number[][] => {
  const count = loop.length;
  const side = (index: number): Point2 => {
    const [a, b] = [loop[index % count], loop[(index + 1) % count]];
    return [b[0] - a[0], b[1] - a[1]];
  };
  /** the turn at corner `index`: from the side before it to the side after */
  const turn = (index: number) => {
    const [before, after] = [side(index + count - 1), side(index)];
    return Math.atan2(before[0] * after[1] - before[1] * after[0], before[0] * after[0] + before[1] * after[1]);
  };
  const joins = (index: number) => {
    const [before, after] = [lengthOf(side(index + count - 1)), lengthOf(side(index))];
    const angle = Math.abs(turn(index));
    return Math.abs(before - after) <= 1e-3 * before && angle > 1e-4 && angle <= Math.PI / 4;
  };
  const same = (one: number, two: number) => Math.abs(turn(one) - turn(two)) <= 1e-3;
  const corners = Array.from({ length: count }, (_, index) => index);
  const start = corners.find((index) => !joins(index));
  if (start === undefined) {
    return corners.every((index) => same(index, 0)) ? [corners] : [];
  }
  const runs: number[][] = [[start]];
  for (let step = 1; step < count; step++) {
    const index = (start + step) % count;
    const run = runs[runs.length - 1];
    if (joins(index) && (run.length < 2 || same(index, (index + count - 1) % count))) {
      run.push(index);
    } else {
      runs.push([index]);
    }
  }
  return runs.filter((run) => run.length >= 3);
};

/**
 * A sketch of a closed outline (and the holes in it) as it is drawn: sides that are horizontal or vertical stay so,
 * corners at right angles stay square, every side gets its length – but only as many conditions as are independent, so
 * changing one length never fights another (a rectangle gets two lengths, not four). The first point stays where it is;
 * a hole keeps its shape and gets its place – its first corner from the outline's first along x and y. A round loop
 * (ROUND_CORNERS) becomes a circle about a centre point of its own, with its radius – a hole's place is its centre's.
 * An arc in a loop (arcsOf) becomes part of a circle the same way, with its radius, and stays tangent to the straight
 * sides that ran into it tangent.
 */
export const sketchOfOutline = (outline: Point2[], holes: Point2[][] = []): Sketch => {
  const { sketch, candidates } = outlineCandidates(outline, holes);
  return { ...sketch, constraints: independentOf(sketch, candidates) };
};

/** the candidates in turn, each taken when it is independent of those taken before – until `rank` of them */
const independentOf = (sketch: Sketch, candidates: SketchConstraint[], rank = Infinity) => {
  const taken: SketchConstraint[] = [];
  const values = flat(sketch.points);
  let count = 0;
  for (const candidate of candidates) {
    if (count >= rank) {
      break;
    }
    const next = independentCount(jacobian({ ...sketch, constraints: [...taken, candidate] }, values).rows);
    if (next > count) {
      taken.push(candidate);
      count = next;
    }
  }
  return taken;
};

/** the outline's points and lines, and every condition it could have, in the order they are taken (sketchOfOutline) */
const outlineCandidates = (outline: Point2[], holes: Point2[][]) => {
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
    const arcs = arcsOf(loop);
    if (loop.length >= ROUND_CORNERS && arcs.length === 1 && arcs[0].length === loop.length) {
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
    const arcSides = new Set(arcs.flat());
    for (const run of arcs) {
      // its corners: where each of its sides starts, and where the last ends
      const ends = [...run, (run[run.length - 1] + 1) % loop.length];
      const middle = circumcentre(loop[ends[0]], loop[ends[1]], loop[ends[2]]);
      const centre = sketch.points.length;
      sketch.points.push(middle);
      const radius = lengthOf([loop[ends[0]][0] - middle[0], loop[ends[0]][1] - middle[1]]);
      candidates.push({ kind: 'circle', centre, points: ends.map((at) => corners[at]), value: radius });
      run.slice(1).forEach((line, at) => candidates.push({ kind: 'equal', lines: [firstLine + run[at], firstLine + line], quiet: true }));
      // a straight side running into the arc at a tangent stays so
      const before = (run[0] + loop.length - 1) % loop.length;
      const after = ends[ends.length - 1];
      for (const [line, corner] of [
        [before, ends[0]],
        [after, after],
      ]) {
        const radial: Point2 = [loop[corner][0] - middle[0], loop[corner][1] - middle[1]];
        const along = sides[line];
        if (!arcSides.has(line) && Math.abs(along[0] * radial[0] + along[1] * radial[1]) < 1e-3 * lengthOf(along) * lengthOf(radial)) {
          candidates.push({ kind: 'tangent', line: firstLine + line, centre, point: corners[corner] });
        }
      }
    }
    sides.forEach(([x, y], at) => {
      const length = Math.hypot(x, y);
      if (arcSides.has(at)) {
        return;
      }
      if (Math.abs(y) < 1e-6 * length) {
        candidates.push({ kind: 'horizontal', line: firstLine + at });
      } else if (Math.abs(x) < 1e-6 * length) {
        candidates.push({ kind: 'vertical', line: firstLine + at });
      }
    });
    sides.forEach((side, at) => {
      const next = sides[(at + 1) % sides.length];
      if (arcSides.has(at) || arcSides.has((at + 1) % sides.length)) {
        return;
      }
      if (Math.abs(side[0] * next[0] + side[1] * next[1]) < 1e-6 * lengthOf(side) * lengthOf(next)) {
        candidates.push({ kind: 'perpendicular', lines: [firstLine + at, firstLine + ((at + 1) % sides.length)] });
      }
    });
    sides.forEach((side, at) => !arcSides.has(at) && lengths.push({ kind: 'length', line: firstLine + at, value: lengthOf(side) }));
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
  return { sketch, candidates: [...candidates, ...lengths, ...places] };
};

/** the lines and points a condition is about */
const partsOf = (constraint: SketchConstraint) => ({
  lines: 'line' in constraint ? [constraint.line] : 'lines' in constraint ? constraint.lines : [],
  points: [
    ...('point' in constraint ? [constraint.point] : []),
    ...('points' in constraint ? constraint.points : []),
    ...('centre' in constraint ? [constraint.centre] : []),
  ],
});

/**
 * The sketch drawn anew (its outline and holes changed by hand): each old condition whose points and sides are still
 * there – the same places – and still holds stays; then conditions as sketchOfOutline finds them, on the new points
 * and sides first, until the sketch is as free as it was: what the old one left free (a condition taken away) stays so.
 */
export const sketchAgain = (old: Sketch, outline: Point2[], holes: Point2[][] = []): Sketch => {
  const { sketch: fresh, candidates } = outlineCandidates(outline, holes);
  const pointOf = old.points.map(([x, y]) => fresh.points.findIndex(([u, v]) => Math.hypot(u - x, v - y) < 1e-6));
  const lineOf = old.lines.map(([a, b]) =>
    fresh.lines.findIndex(([c, d]) => (c === pointOf[a] && d === pointOf[b]) || (c === pointOf[b] && d === pointOf[a])),
  );
  const moved = (constraint: SketchConstraint): SketchConstraint | null => {
    const { lines, points } = partsOf(constraint);
    if (lines.some((line) => lineOf[line] < 0) || points.some((point) => pointOf[point] < 0)) {
      return null;
    }
    const next = JSON.parse(JSON.stringify(constraint));
    for (const key of ['line', 'point', 'centre'] as const) {
      if (key in next) {
        next[key] = key === 'line' ? lineOf[next[key]] : pointOf[next[key]];
      }
    }
    if ('lines' in next) {
      next.lines = next.lines.map((line: number) => lineOf[line]);
    }
    if ('points' in next) {
      next.points = next.points.map((point: number) => pointOf[point]);
    }
    return next;
  };
  const oldLines = new Set(lineOf);
  const oldPoints = new Set(pointOf);
  const kept = old.constraints.flatMap((constraint) => {
    const next = moved(constraint);
    return next && residuals({ ...fresh, constraints: [next] }, fresh.points).every((value) => Math.abs(value) < 1e-6) ? [next] : [];
  });
  // the sketch keeps its old fixed point when it is still there
  const fixed = kept.some((constraint) => constraint.kind === 'fixed');
  const isNew = (constraint: SketchConstraint) => {
    const { lines, points } = partsOf(constraint);
    return !(lines.every((line) => oldLines.has(line)) && points.every((point) => oldPoints.has(point)));
  };
  const more = candidates.filter((constraint) => !(fixed && constraint.kind === 'fixed'));
  const freedom = 2 * old.points.length - independentCount(jacobian(old, flat(old.points)).rows);
  const sketch: Sketch = {
    ...fresh,
    constraints: independentOf(
      fresh,
      [...kept, ...more.filter(isNew), ...more.filter((constraint) => !isNew(constraint))],
      2 * fresh.points.length - freedom,
    ),
  };
  const { points, solved } = solveSketch(sketch);
  return solved ? { ...sketch, points } : sketch;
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

/**
 * A round loop's centre – the point right after its corners (see sketchOfOutline), on no line, as far from each of them
 * – or null for a loop with corners.
 */
export const centreOf = (sketch: Sketch, loop: number[]) => {
  const centre = loop[loop.length - 1] + 1;
  const at = sketch.points[centre];
  if (loop.length < ROUND_CORNERS || !at || sketch.lines.some((line) => line.includes(centre))) {
    return null;
  }
  const radii = loop.map((point) => Math.hypot(sketch.points[point][0] - at[0], sketch.points[point][1] - at[1]));
  return Math.max(...radii) - Math.min(...radii) <= 1e-3 * Math.max(...radii) ? centre : null;
};

/** an arc's circle – a part of a loop, not all of it round (its radius is shown, not its diameter) */
export const isArc = (sketch: Sketch, constraint: SketchConstraint) =>
  constraint.kind === 'circle' &&
  !loopsOf(sketch).some((loop) => loop.length === constraint.points.length && loop.includes(constraint.points[0]));

/** the arcs' centres in order – the points on no line that are no round loop's centre; an arc's number */
export const arcCentresOf = (sketch: Sketch) => {
  const onLines = new Set(sketch.lines.flat());
  const loopCentres = new Set(loopsOf(sketch).map((loop) => centreOf(sketch, loop)));
  return sketch.points.flatMap((_, point) => (onLines.has(point) || loopCentres.has(point) ? [] : [point]));
};

/**
 * A side kept tangent to an arc where it touches it – its end nearer the arc's centre, from where a side of the arc
 * runs on at the same distance from it – or null when the side does not end on that arc.
 */
export const tangentConstraint = (sketch: Sketch, line: number, centre: number): SketchConstraint | null => {
  const distance = (point: number) =>
    Math.hypot(sketch.points[point][0] - sketch.points[centre][0], sketch.points[point][1] - sketch.points[centre][1]);
  const [point] = [...sketch.lines[line]].sort((a, b) => distance(a) - distance(b));
  // the arc's sides are the ones kept equally long without being listed
  const round = new Set(sketch.constraints.flatMap((constraint) => ('quiet' in constraint && constraint.quiet ? constraint.lines : [])));
  const onArc = sketch.lines.some(
    (other, at) =>
      at !== line &&
      round.has(at) &&
      other.includes(point) &&
      Math.abs(distance(other[0] === point ? other[1] : other[0]) - distance(point)) <= 1e-3 * distance(point),
  );
  return onArc ? { kind: 'tangent', line, centre, point } : null;
};

/**
 * A loop's place or diameter as a new condition, at what it is now: its centre (a corner loop: its first corner) from
 * a point – the outline's first corner unless given – along x or y, or a round loop's radius. Loop 0 is the outline, 1
 * the first hole.
 */
export const loopConstraint = (sketch: Sketch, kind: 'distanceX' | 'distanceY' | 'circle', loop: number, from = 0): SketchConstraint => {
  const corners = loopsOf(sketch)[loop];
  const centre = centreOf(sketch, corners);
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
