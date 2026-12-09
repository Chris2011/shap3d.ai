// Terrain from contour lines (as SketchUp's Sandbox "From Contours"): the lines' points are triangulated (Delaunay,
// Bowyer–Watson) and the triangles sampled at every point of a height grid – the result is a terrain that can still
// be sculpted. A mesh's own triangles are sampled the same way (terrain from a mesh). Plain numbers, so scripts/checks/terrainContours.check.mts runs it in node.

export type Point3 = [number, number, number];
type Point2 = [number, number];

/** the box around points – as a loop: spread into Math.min, a scan's hundred thousands of points overflow the stack */
export const boundsOf = (points: readonly (readonly number[])[]) => {
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity];
  for (const point of points) {
    for (let axis = 0; axis < point.length; axis++) {
      min[axis] = Math.min(min[axis], point[axis]);
      max[axis] = Math.max(max[axis], point[axis]);
    }
  }
  return { min, max };
};

/** the Delaunay triangles of the points (indices, counter-clockwise); points on the same spot count once */
export const delaunay = (points: Point2[]): [number, number, number][] => {
  if (points.length < 3) {
    return [];
  }
  const { min, max } = boundsOf(points);
  const [minX, minY] = min;
  const span = Math.max(max[0] - minX, max[1] - minY) || 1;
  // a triangle around everything, its corners after the points
  const all: Point2[] = [...points, [minX - 20 * span, minY - span], [minX + span / 2, minY + 20 * span], [minX + 20 * span, minY - span]];
  const n = points.length;
  type Triangle = { a: number; b: number; c: number; x: number; y: number; r: number };
  const circle = (a: number, b: number, c: number): Triangle => {
    const [ax, ay] = all[a],
      [bx, by] = all[b],
      [cx, cy] = all[c];
    const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const a2 = ax * ax + ay * ay,
      b2 = bx * bx + by * by,
      c2 = cx * cx + cy * cy;
    const x = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d;
    const y = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d;
    return { a, b, c, x, y, r: (ax - x) ** 2 + (ay - y) ** 2 };
  };
  let triangles: Triangle[] = [circle(n, n + 1, n + 2)];
  const seen = new Set<string>();
  for (let index = 0; index < n; index++) {
    const [px, py] = all[index];
    const key = `${px.toFixed(9)},${py.toFixed(9)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const bad = triangles.filter((triangle) => (px - triangle.x) ** 2 + (py - triangle.y) ** 2 < triangle.r * (1 + 1e-12));
    // the hole's border: the edges only one bad triangle has
    const edges = new Map<string, [number, number]>();
    for (const { a, b, c } of bad) {
      for (const [from, to] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const back = `${to}_${from}`;
        if (edges.has(back)) {
          edges.delete(back);
        } else {
          edges.set(`${from}_${to}`, [from, to]);
        }
      }
    }
    triangles = triangles.filter((triangle) => !bad.includes(triangle));
    for (const [from, to] of edges.values()) {
      triangles.push(circle(from, to, index));
    }
  }
  return triangles
    .filter(({ a, b, c }) => a < n && b < n && c < n)
    .map(({ a, b, c }) => {
      const [ax, ay] = points[a],
        [bx, by] = points[b],
        [cx, cy] = points[c];
      return (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) >= 0 ? [a, b, c] : [a, c, b];
    });
};

/** the lines' corners, and points along their sides no farther apart than `spacing` – so long straight runs hold too */
export const contourPoints = (lines: Point3[][], spacing: number): Point3[] =>
  lines.flatMap((line) =>
    line.flatMap((point, index) => {
      const next = line[index + 1];
      if (!next) {
        return [point];
      }
      const steps = Math.max(1, Math.ceil(Math.hypot(next[0] - point[0], next[1] - point[1]) / spacing));
      return Array.from(
        { length: steps },
        (_, step): Point3 => point.map((value, axis) => value + ((next[axis] - value) * step) / steps) as Point3,
      );
    }),
  );

/** fills a grid's gaps: the known heights spread outwards, grid point by grid point; 0 when there is none */
const spread = (heights: (number | null)[], columns: number, rows: number) => {
  let front = heights.flatMap((height, index) => (height === null ? [] : [index]));
  while (front.length) {
    const next: number[] = [];
    for (const index of front) {
      const i = index % (columns + 1),
        j = Math.floor(index / (columns + 1));
      for (const [ni, nj] of [
        [i - 1, j],
        [i + 1, j],
        [i, j - 1],
        [i, j + 1],
      ]) {
        const neighbour = nj * (columns + 1) + ni;
        if (ni >= 0 && ni <= columns && nj >= 0 && nj <= rows && heights[neighbour] === null) {
          heights[neighbour] = heights[index];
          next.push(neighbour);
        }
      }
    }
    front = next;
  }
  return heights.map((height) => height ?? 0);
};

/**
 * The heights of a grid of `columns` × `rows` cells over `width` × `depth` from `corner` (row by row, as TerrainData
 * keeps them), from triangles seen from above: where several lie over a grid point the highest wins (the top of a
 * mesh). Grid points outside every triangle take the height of the nearest grid point inside; with no triangle at all
 * everything is 0.
 */
export const heightsFromTriangles = (
  triangles: [Point3, Point3, Point3][],
  corner: Point2,
  width: number,
  depth: number,
  columns: number,
  rows: number,
): number[] => {
  const heights: (number | null)[] = new Array((columns + 1) * (rows + 1)).fill(null);
  const cellX = width / columns,
    cellY = depth / rows;
  for (const [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] of triangles) {
    const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    // standing upright (walls, cliffs) – nothing to see from above
    if (Math.abs(area) < 1e-12) {
      continue;
    }
    const fromI = Math.max(0, Math.floor((Math.min(ax, bx, cx) - corner[0]) / cellX)),
      toI = Math.min(columns, Math.ceil((Math.max(ax, bx, cx) - corner[0]) / cellX));
    const fromJ = Math.max(0, Math.floor((Math.min(ay, by, cy) - corner[1]) / cellY)),
      toJ = Math.min(rows, Math.ceil((Math.max(ay, by, cy) - corner[1]) / cellY));
    for (let j = fromJ; j <= toJ; j++) {
      for (let i = fromI; i <= toI; i++) {
        const x = corner[0] + i * cellX,
          y = corner[1] + j * cellY;
        // barycentric weights of a and b – c gets the rest
        const wa = ((bx - x) * (cy - y) - (by - y) * (cx - x)) / area;
        const wb = ((cx - x) * (ay - y) - (cy - y) * (ax - x)) / area;
        const wc = 1 - wa - wb;
        if (wa >= -1e-9 && wb >= -1e-9 && wc >= -1e-9) {
          const index = j * (columns + 1) + i;
          const height = wa * az + wb * bz + wc * cz;
          heights[index] = Math.max(heights[index] ?? -Infinity, height);
        }
      }
    }
  }
  return spread(heights, columns, rows);
};

/** the heights of a grid (as heightsFromTriangles) from points, triangulated */
export const sampleHeights = (points: Point3[], corner: Point2, width: number, depth: number, columns: number, rows: number): number[] =>
  heightsFromTriangles(
    delaunay(points.map(([x, y]) => [x, y])).map(([a, b, c]) => [points[a], points[b], points[c]]),
    corner,
    width,
    depth,
    columns,
    rows,
  );

/** at most this many points are triangulated – the triangulation takes the square of their number */
const MAX_DELAUNAY = 3000;

/**
 * The heights of a grid from a point cloud: the points nearest to the same grid point count as one, at their mean
 * height; few of them are triangulated, many go onto the grid directly.
 */
export const heightsFromCloud = (points: Point3[], corner: Point2, width: number, depth: number, columns: number, rows: number) => {
  const cells = new Map<number, { x: number; y: number; z: number; count: number }>();
  for (const [x, y, z] of points) {
    const i = Math.max(0, Math.min(columns, Math.round(((x - corner[0]) / width) * columns))),
      j = Math.max(0, Math.min(rows, Math.round(((y - corner[1]) / depth) * rows)));
    const key = j * (columns + 1) + i;
    const cell = cells.get(key);
    if (cell) {
      cell.x += x;
      cell.y += y;
      cell.z += z;
      cell.count++;
    } else {
      cells.set(key, { x, y, z, count: 1 });
    }
  }
  if (cells.size <= MAX_DELAUNAY) {
    const means = [...cells.values()].map(({ x, y, z, count }): Point3 => [x / count, y / count, z / count]);
    return sampleHeights(means, corner, width, depth, columns, rows);
  }
  const heights: (number | null)[] = new Array((columns + 1) * (rows + 1)).fill(null);
  for (const [key, { z, count }] of cells) {
    heights[key] = z / count;
  }
  return spread(heights, columns, rows);
};

/**
 * The points of a text file (.xyz, .pts): one per line, x y z and whatever follows, separated by spaces, commas or
 * semicolons – with spaces or semicolons the numbers may have a decimal comma. Other lines are skipped.
 */
export const parsePoints = (text: string): Point3[] => {
  const points: Point3[] = [];
  for (const line of text.split(/\r?\n/)) {
    const parts = line
      .trim()
      .split(line.includes(';') ? /\s*;\s*/ : /\s+/)
      .slice(0, 3);
    const decimal = parts.length === 3 && parts.every((part) => !part.includes(',') || /^[-+]?\d+,\d+$/.test(part));
    const numbers = decimal
      ? parts.map((part) => part.replace(',', '.'))
      : line
          .trim()
          .split(/[\s,;]+/)
          .slice(0, 3);
    const point = numbers.map((part) => (part === '' ? NaN : Number(part)));
    if (point.length === 3 && point.every(Number.isFinite)) {
      points.push(point as Point3);
    }
  }
  return points;
};
