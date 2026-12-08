// The terrain's surface as its triangles lie: draping lines onto it (as SketchUp's Sandbox "Drape") – a line seen from
// above is cut wherever it crosses a triangle, every piece exactly on the surface – and adding detail (as "Add Detail")
// – twice the cells, the new points on the old triangles. Plain numbers, so scripts/checks/terrainDrape.check.mts and
// terrainRefine.check.mts run it in node.

type Point2 = [number, number];
type Point3 = [number, number, number];
export interface DrapeGrid {
  columns: number;
  rows: number;
  cellX: number;
  cellY: number;
  /** row by row, (columns + 1) × (rows + 1) */
  heights: number[];
}

/** the height of the terrain's triangles at x, y (grid coordinates from its corner) – the diagonals as bakeTerrain lays them */
export const surfaceHeight = (grid: DrapeGrid, x: number, y: number) => {
  const u = Math.max(0, Math.min(grid.columns, x / grid.cellX)),
    v = Math.max(0, Math.min(grid.rows, y / grid.cellY));
  const i = Math.min(Math.floor(u), grid.columns - 1),
    j = Math.min(Math.floor(v), grid.rows - 1);
  const fu = u - i,
    fv = v - j;
  const at = (di: number, dj: number) => grid.heights[(j + dj) * (grid.columns + 1) + i + di];
  const [h00, h10, h01, h11] = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
  if ((i + j) % 2 === 0) {
    // diagonal from (i, j) to (i + 1, j + 1)
    return fu >= fv ? h00 + fu * (h10 - h00) + fv * (h11 - h10) : h00 + fv * (h01 - h00) + fu * (h11 - h01);
  }
  // diagonal from (i + 1, j) to (i, j + 1)
  return fu + fv <= 1 ? h00 + fu * (h10 - h00) + fv * (h01 - h00) : h11 + (1 - fu) * (h01 - h11) + (1 - fv) * (h10 - h11);
};

/**
 * The line from a to b laid onto the terrain: the part over the grid, cut at every grid line and diagonal it crosses,
 * each point at the surface's height. Empty when the line misses the grid.
 */
export const drapeSegment = (grid: DrapeGrid, a: Point2, b: Point2): Point3[] => {
  const width = grid.columns * grid.cellX,
    depth = grid.rows * grid.cellY;
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  // clip to the grid (Liang–Barsky)
  let from = 0,
    to = 1;
  for (const [p, q] of [
    [-dx, a[0]],
    [dx, width - a[0]],
    [-dy, a[1]],
    [dy, depth - a[1]],
  ]) {
    if (Math.abs(p) < 1e-12) {
      if (q < -1e-9) {
        return [];
      }
    } else if (p < 0) {
      from = Math.max(from, q / p);
    } else {
      to = Math.min(to, q / p);
    }
  }
  if (from > to + 1e-12) {
    return [];
  }
  // in cell units the grid lines are u = k and v = k, the diagonals u − v = k and u + v = k for even k
  const u0 = a[0] / grid.cellX,
    v0 = a[1] / grid.cellY,
    du = dx / grid.cellX,
    dv = dy / grid.cellY;
  const params = [from, to];
  const crossings = (start: number, step: number, even: boolean) => {
    if (Math.abs(step) < 1e-12) {
      return;
    }
    // the clipped piece lies over the grid, so no family's k leaves ±(columns + rows) – this also caps nearly parallel steps
    const span = grid.columns + grid.rows;
    const lo = Math.max(-span, Math.min(start + step * from, start + step * to)),
      hi = Math.min(span, Math.max(start + step * from, start + step * to));
    for (let k = Math.ceil(lo); k <= Math.floor(hi); k++) {
      if (!even || k % 2 === 0) {
        params.push((k - start) / step);
      }
    }
  };
  crossings(u0, du, false);
  crossings(v0, dv, false);
  crossings(u0 - v0, du - dv, true);
  crossings(u0 + v0, du + dv, true);
  const sorted = params.filter((t) => t >= from - 1e-12 && t <= to + 1e-12).sort((p, q) => p - q);
  const points: Point3[] = [];
  for (const t of sorted) {
    const x = a[0] + dx * t,
      y = a[1] + dy * t;
    const last = points[points.length - 1];
    if (!last || Math.hypot(x - last[0], y - last[1]) > 1e-7) {
      points.push([x, y, surfaceHeight(grid, x, y)]);
    }
  }
  return points.length >= 2 ? points : [];
};

/** a line of several points draped – one list of points per piece that lies over the grid */
export const drapeLine = (grid: DrapeGrid, line: Point2[]): Point3[][] => {
  const pieces: Point3[][] = [];
  for (let index = 0; index < line.length - 1; index++) {
    const points = drapeSegment(grid, line[index], line[index + 1]);
    if (!points.length) {
      continue;
    }
    const last = pieces[pieces.length - 1];
    const end = last?.[last.length - 1];
    if (end && Math.hypot(end[0] - points[0][0], end[1] - points[0][1]) < 1e-7) {
      last.push(...points.slice(1));
    } else {
      pieces.push(points);
    }
  }
  return pieces;
};

/** cells per side at most – a new terrain starts with up to 120, so details can go one step finer everywhere */
export const MAX_CELLS = 240;

/** the grid with twice the cells per side (each side up to MAX_CELLS); null when both sides are at the limit already */
export const refineGrid = (grid: DrapeGrid) => {
  const columns = Math.min(MAX_CELLS, grid.columns * 2),
    rows = Math.min(MAX_CELLS, grid.rows * 2);
  if (columns === grid.columns && rows === grid.rows) {
    return null;
  }
  const cellX = (grid.columns * grid.cellX) / columns,
    cellY = (grid.rows * grid.cellY) / rows;
  const heights = Array.from({ length: (columns + 1) * (rows + 1) }, (_, index) =>
    surfaceHeight(grid, (index % (columns + 1)) * cellX, Math.floor(index / (columns + 1)) * cellY),
  );
  return { columns, rows, heights };
};
