/**
 * Makes a polygon's triangulation good: points on a border that the triangulation left out (Earcut drops exactly
 * collinear ones, which leaves a crack to the neighbouring face) are put back, then edges are flipped until the
 * triangles are Delaunay – no long splinters, no long bridges to a hole – while the borders stay as they are
 * (constrained Delaunay by Lawson flips). The number of triangles stays n + 2·holes − 2.
 */

export interface Point2 {
  x: number;
  y: number;
}

/** twice the signed area of a, b, c – positive when counter-clockwise */
const orient = (a: Point2, b: Point2, c: Point2) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** positive when d lies inside the circle through the counter-clockwise triangle a, b, c */
const inCircle = (a: Point2, b: Point2, c: Point2, d: Point2) => {
  const adx = a.x - d.x,
    ady = a.y - d.y,
    bdx = b.x - d.x,
    bdy = b.y - d.y,
    cdx = c.x - d.x,
    cdy = c.y - d.y;
  const ad = adx * adx + ady * ady,
    bd = bdx * bdx + bdy * bdy,
    cd = cdx * cdx + cdy * cdy;
  return adx * (bdy * cd - bd * cdy) - ady * (bdx * cd - bd * cdx) + ad * (bdx * cdy - bdy * cdx);
};

/** a point counts as lying on a straight side when it is this close to it (1 µm) */
const COLLINEAR_TOL = 1e-6;

/** the corners of a loop that are not on a straight line between their neighbours – indices into the loop */
export const realCorners = (loop: Point2[]) => {
  const kept = loop.map((_, index) => index);
  let removed = true;
  while (removed && kept.length > 3) {
    removed = false;
    for (let position = 0; position < kept.length && kept.length > 3; position++) {
      const previous = loop[kept[(position - 1 + kept.length) % kept.length]],
        current = loop[kept[position]],
        next = loop[kept[(position + 1) % kept.length]];
      const sideX = next.x - previous.x,
        sideY = next.y - previous.y;
      const lengthSq = sideX * sideX + sideY * sideY;
      const along = ((current.x - previous.x) * sideX + (current.y - previous.y) * sideY) / lengthSq;
      const distance = Math.abs(orient(previous, next, current)) / Math.sqrt(lengthSq);
      if (lengthSq > 0 && along > 0 && along < 1 && distance <= COLLINEAR_TOL) {
        kept.splice(position, 1);
        position--;
        removed = true;
      }
    }
  }
  return kept;
};

const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

/** the borders of the polygon: each loop closed, indices counted through all loops */
const borderKeys = (loopSizes: number[]) => {
  const keys = new Set<string>();
  let start = 0;
  for (const size of loopSizes) {
    for (let index = 0; index < size; index++) {
      keys.add(edgeKey(start + index, start + ((index + 1) % size)));
    }
    start += size;
  }
  return keys;
};

/** puts border points that no triangle uses into the triangle edge they lie on, splitting it */
const insertMissing = (points: Point2[], triangles: number[][], scale: number) => {
  const used = new Set(triangles.flat());
  for (let missing = 0; missing < points.length; missing++) {
    if (used.has(missing)) {
      continue;
    }
    const point = points[missing];
    const split: number[][] = [];
    for (let index = 0; index < triangles.length; index++) {
      const triangle = triangles[index];
      for (let corner = 0; corner < 3; corner++) {
        const a = points[triangle[corner]],
          b = points[triangle[(corner + 1) % 3]];
        const lengthSq = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
        const along = ((point.x - a.x) * (b.x - a.x) + (point.y - a.y) * (b.y - a.y)) / lengthSq;
        if (lengthSq > 0 && along > 0 && along < 1 && Math.abs(orient(a, b, point)) <= 1e-9 * scale * Math.sqrt(lengthSq)) {
          split.push([index, corner]);
          break;
        }
      }
    }
    // the edge may border two triangles – each is split in two
    for (const [index, corner] of split) {
      const [a, b, c] = [0, 1, 2].map((step) => triangles[index][(corner + step) % 3]);
      triangles[index] = [a, missing, c];
      triangles.push([missing, b, c]);
    }
    if (split.length) {
      used.add(missing);
    }
  }
};

/** turns every triangle the same way round as most of them – counter-clockwise afterwards */
const counterClockwise = (points: Point2[], triangles: number[][]) => {
  const area = triangles.reduce((sum, [a, b, c]) => sum + orient(points[a], points[b], points[c]), 0);
  return area < 0 ? triangles.map(([a, b, c]) => [a, c, b]) : triangles;
};

/**
 * Better triangles for a polygon with holes: `points` are all corners (outer loop, then each hole), `triangles`
 * index triples into them (any valid triangulation, e.g. Earcut's), `loopSizes` the corner count of each loop.
 * Returns index triples, counter-clockwise in the plane of `points`.
 */
export const refineTriangulation = (points: Point2[], triangles: number[][], loopSizes: number[]): number[][] => {
  if (triangles.length < 1) {
    return triangles;
  }
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x);
    minY = Math.min(minY, point.y);
    maxX = Math.max(maxX, point.x);
    maxY = Math.max(maxY, point.y);
  }
  const scale = Math.max(maxX - minX, maxY - minY) || 1;
  const result = counterClockwise(
    points,
    triangles.map((triangle) => [...triangle]),
  );
  insertMissing(points, result, scale);
  const border = borderKeys(loopSizes);

  // which triangles lie on an edge
  const owners = new Map<string, number[]>();
  const own = (triangle: number) => {
    for (let corner = 0; corner < 3; corner++) {
      const key = edgeKey(result[triangle][corner], result[triangle][(corner + 1) % 3]);
      const list = owners.get(key);
      if (list) {
        list.push(triangle);
      } else {
        owners.set(key, [triangle]);
      }
    }
  };
  const disown = (triangle: number) => {
    for (let corner = 0; corner < 3; corner++) {
      const key = edgeKey(result[triangle][corner], result[triangle][(corner + 1) % 3]);
      const list = owners.get(key)!;
      list.splice(list.indexOf(triangle), 1);
    }
  };
  result.forEach((_, index) => own(index));

  const waiting = [...owners.keys()].filter((key) => !border.has(key));
  // shortcut: a cap against endless flipping on rounding ties – far more than any real polygon needs
  let budget = 20 * result.length + 100;
  const tolerance = 1e-12 * scale ** 4;
  while (waiting.length && budget-- > 0) {
    const key = waiting.pop()!;
    const pair = owners.get(key);
    if (!pair || pair.length !== 2 || border.has(key)) {
      continue;
    }
    const [first, second] = pair;
    const [a, b] = key.split('_').map(Number);
    // the two triangles as (a, b, c) and (b, a, d), counter-clockwise
    const opposite = (triangle: number, from: number, to: number) => {
      const corners = result[triangle];
      const at = corners.findIndex((corner, index) => corner === from && corners[(index + 1) % 3] === to);
      return at < 0 ? -1 : corners[(at + 2) % 3];
    };
    let c = opposite(first, a, b),
      d = opposite(second, b, a);
    if (c < 0 || d < 0) {
      c = opposite(second, a, b);
      d = opposite(first, b, a);
    }
    if (c < 0 || d < 0 || c === d) {
      continue;
    }
    const [pa, pb, pc, pd] = [a, b, c, d].map((index) => points[index]);
    // only a convex quadrilateral can be flipped: c–d must cross a–b
    const crosses = orient(pc, pd, pa) * orient(pc, pd, pb) < 0 && orient(pa, pb, pc) * orient(pa, pb, pd) <= 0;
    const flat = Math.abs(orient(pa, pb, pc)) <= tolerance || Math.abs(orient(pb, pa, pd)) <= tolerance;
    if (!crosses || (!flat && inCircle(pa, pb, pc, pd) <= tolerance)) {
      continue;
    }
    disown(first);
    disown(second);
    result[first] = [a, d, c];
    result[second] = [d, b, c];
    own(first);
    own(second);
    waiting.push(edgeKey(a, d), edgeKey(d, b), edgeKey(b, c), edgeKey(c, a));
  }
  return result;
};
