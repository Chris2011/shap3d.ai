// Terrain from contour lines (as SketchUp's Sandbox "From Contours"): the lines' points are triangulated (Delaunay,
// Bowyer–Watson) and the triangles sampled at every point of a height grid – the result is a terrain that can still
// be sculpted. A mesh's own triangles are sampled the same way (terrain from a mesh). Plain numbers, so scripts/checks/terrainContours.check.mts runs it in node.

export type Point3 = [number, number, number];
type Point2 = [number, number];

/** the Delaunay triangles of the points (indices, counter-clockwise); points on the same spot count once */
export const delaunay = (points: Point2[]): [number, number, number][] => {
  if (points.length < 3) {
    return [];
  }
  const xs = points.map(([x]) => x),
    ys = points.map(([, y]) => y);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const span = Math.max(Math.max(...xs) - minX, Math.max(...ys) - minY) || 1;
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
  // outside the outline: spread the known heights outwards, grid point by grid point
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
