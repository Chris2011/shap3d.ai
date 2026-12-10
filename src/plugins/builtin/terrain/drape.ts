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
  /** cells (j · columns + i) whose diagonal is turned the other way ("Flip Edge") */
  flipped?: ReadonlySet<number>;
  /**
   * A grid with fine and coarse ground: the blocks of 2 × 2 cells (block row · columns / 2 + block column) that are
   * fine. The others are two triangles, as one cell of twice the size – the points between them are not seen.
   */
  detail?: ReadonlySet<number>;
  /** the outline the terrain is bounded by: nothing of a line lies beyond it */
  mask?: { edges: [Point2, Point2][]; inside: (point: Point2) => boolean };
}

type Ground = Pick<DrapeGrid, 'columns' | 'rows' | 'flipped' | 'detail'>;
type GridPoint = [number, number];

/** is the block that cell i, j lies in coarse – one cell of twice the size? */
export const isCoarse = (grid: Pick<Ground, 'columns' | 'detail'>, i: number, j: number) =>
  !!grid.detail && !grid.detail.has(((j >> 1) * grid.columns) / 2 + (i >> 1));

/** the cell that shows at cell i, j: itself, or – in coarse ground – its whole block */
export const cellAround = (grid: Pick<Ground, 'columns' | 'detail'>, i: number, j: number) =>
  isCoarse(grid, i, j) ? { i: i & ~1, j: j & ~1, size: 2 } : { i, j, size: 1 };

/**
 * Does the cell i, j (or the coarse block that starts there) split along its main diagonal, up to the right? The
 * diagonals alternate so ridges don't all run the same way – unless it was flipped.
 */
export const mainDiagonal = (grid: Pick<Ground, 'columns' | 'flipped' | 'detail'>, i: number, j: number) => {
  const { size } = cellAround(grid, i, j);
  return (((i + j) / size) % 2 === 0) !== !!grid.flipped?.has(j * grid.columns + i);
};

/** the triangles (counter-clockwise, as grid points) that show at cell i, j – of its whole block in coarse ground */
export const trianglesAt = (grid: Ground, atI: number, atJ: number): [GridPoint, GridPoint, GridPoint][] => {
  const { i, j, size } = cellAround(grid, atI, atJ);
  const corners: GridPoint[] = [
    [i, j],
    [i + size, j],
    [i + size, j + size],
    [i, j + size],
  ];
  if (size === 2) {
    // beside fine ground a side has a point in the middle: then the block is a fan around its own middle
    const fine = [
      [i, j - 1],
      [i + 2, j],
      [i, j + 2],
      [i - 1, j],
    ].map(([ci, cj]) => ci >= 0 && cj >= 0 && ci < grid.columns && cj < grid.rows && !isCoarse(grid, ci, cj));
    if (fine.some(Boolean)) {
      const border = corners.flatMap((corner, side): GridPoint[] => {
        const next = corners[(side + 1) % 4];
        return fine[side] ? [corner, [(corner[0] + next[0]) / 2, (corner[1] + next[1]) / 2]] : [corner];
      });
      return border.map((point, index) => [[i + 1, j + 1], point, border[(index + 1) % border.length]]);
    }
  }
  const [a, b, c, d] = corners;
  return mainDiagonal(grid, i, j)
    ? [
        [a, b, c],
        [a, c, d],
      ]
    : [
        [a, b, d],
        [b, c, d],
      ];
};

/** all triangles of the ground, one after the other */
export const eachTriangle = (grid: Ground, use: (a: GridPoint, b: GridPoint, c: GridPoint) => void) => {
  for (let j = 0; j < grid.rows; j++) {
    for (let i = 0; i < grid.columns; i++) {
      const cell = cellAround(grid, i, j);
      if (cell.i === i && cell.j === j) {
        trianglesAt(grid, i, j).forEach((triangle) => use(...triangle));
      }
    }
  }
};

/** the height of the terrain's triangles at x, y (grid coordinates from its corner) – the diagonals as bakeTerrain lays them */
export const surfaceHeight = (grid: DrapeGrid, x: number, y: number) => {
  const u = Math.max(0, Math.min(grid.columns, x / grid.cellX)),
    v = Math.max(0, Math.min(grid.rows, y / grid.cellY));
  const i = Math.min(Math.floor(u), grid.columns - 1),
    j = Math.min(Math.floor(v), grid.rows - 1);
  if (isCoarse(grid, i, j)) {
    const heightAt = ([pi, pj]: GridPoint) => grid.heights[pj * (grid.columns + 1) + pi];
    let best = { inside: -Infinity, height: 0 };
    for (const [a, b, c] of trianglesAt(grid, i, j)) {
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      const wa = ((b[0] - u) * (c[1] - v) - (b[1] - v) * (c[0] - u)) / area,
        wb = ((c[0] - u) * (a[1] - v) - (c[1] - v) * (a[0] - u)) / area;
      const inside = Math.min(wa, wb, 1 - wa - wb);
      if (inside > best.inside) {
        best = { inside, height: wa * heightAt(a) + wb * heightAt(b) + (1 - wa - wb) * heightAt(c) };
      }
    }
    return best.height;
  }
  const fu = u - i,
    fv = v - j;
  const at = (di: number, dj: number) => grid.heights[(j + dj) * (grid.columns + 1) + i + di];
  const [h00, h10, h01, h11] = [at(0, 0), at(1, 0), at(0, 1), at(1, 1)];
  if (mainDiagonal(grid, i, j)) {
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
  // in cell units the grid lines are u = k and v = k, the diagonals lie on u − v = k and u + v = k – every k is taken,
  // since flipped cells use the other family (extra points on a flat triangle do no harm)
  const u0 = a[0] / grid.cellX,
    v0 = a[1] / grid.cellY,
    du = dx / grid.cellX,
    dv = dy / grid.cellY;
  const params = [from, to];
  const crossings = (start: number, step: number) => {
    if (Math.abs(step) < 1e-12) {
      return;
    }
    // the clipped piece lies over the grid, so no family's k leaves ±(columns + rows) – this also caps nearly parallel steps
    const span = grid.columns + grid.rows;
    const lo = Math.max(-span, Math.min(start + step * from, start + step * to)),
      hi = Math.min(span, Math.max(start + step * from, start + step * to));
    for (let k = Math.ceil(lo); k <= Math.floor(hi); k++) {
      params.push((k - start) / step);
    }
  };
  crossings(u0, du);
  crossings(v0, dv);
  crossings(u0 - v0, du - dv);
  crossings(u0 + v0, du + dv);
  for (const [[mx, my], [nx, ny]] of grid.mask?.edges ?? []) {
    const ex = nx - mx,
      ey = ny - my;
    const turn = dx * ey - dy * ex;
    const along = ((mx - a[0]) * dy - (my - a[1]) * dx) / turn;
    if (along >= 0 && along <= 1) {
      params.push(((mx - a[0]) * ey - (my - a[1]) * ex) / turn);
    }
  }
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
    for (let k = 0; k < points.length - 1; k++) {
      const [from, to] = [points[k], points[k + 1]];
      if (grid.mask && !grid.mask.inside([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2])) {
        continue;
      }
      const last = pieces[pieces.length - 1];
      const end = last?.[last.length - 1];
      if (end && Math.hypot(end[0] - from[0], end[1] - from[1]) < 1e-7) {
        last.push(to);
      } else {
        pieces.push([from, to]);
      }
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

/** the flipped cells with cell `cell` (j · columns + i) turned once more – sorted, for the stored grid */
export const toggleFlip = (flipped: readonly number[] = [], cell: number) =>
  flipped.includes(cell) ? flipped.filter((other) => other !== cell) : [...flipped, cell].sort((a, b) => a - b);

/**
 * The grid made finer around x, y only: its blocks within `radius` (at least the one there) become fine. The first time,
 * the whole grid gets twice the cells, all blocks coarse – so nothing looks different. `changed` says whether any block
 * became fine; null when the grid is too fine for that already.
 */
export const refineAround = (grid: DrapeGrid, x: number, y: number, radius: number) => {
  let { columns, rows, heights } = grid;
  let flipped = new Set(grid.flipped);
  const detail = new Set(grid.detail);
  if (!grid.detail) {
    if (columns * 2 > MAX_CELLS || rows * 2 > MAX_CELLS) {
      return null;
    }
    // a flipped cell becomes a flipped block
    flipped = new Set([...flipped].map((cell) => Math.floor(cell / columns) * 4 * columns + (cell % columns) * 2));
    ({ columns, rows, heights } = refineGrid(grid)!);
  }
  const [width, depth] = [grid.columns * grid.cellX, grid.rows * grid.cellY];
  const [blockX, blockY] = [(2 * width) / columns, (2 * depth) / rows];
  const [hereI, hereJ] = [Math.floor(x / blockX), Math.floor(y / blockY)];
  let changed = false;
  for (let bj = Math.max(0, Math.floor((y - radius) / blockY)); bj < Math.min(rows / 2, (y + radius) / blockY); bj++) {
    for (let bi = Math.max(0, Math.floor((x - radius) / blockX)); bi < Math.min(columns / 2, (x + radius) / blockX); bi++) {
      const block = (bj * columns) / 2 + bi;
      const near = Math.hypot((bi + 0.5) * blockX - x, (bj + 0.5) * blockY - y) <= radius || (bi === hereI && bj === hereJ);
      if (!near || detail.has(block)) {
        continue;
      }
      const [i, j] = [bi * 2, bj * 2];
      const corner = j * columns + i;
      if (flipped.has(corner)) {
        // fine ground has its own diagonals: the flipped one goes into the height of the point in the middle
        const at = (pi: number, pj: number) => heights[pj * (columns + 1) + pi];
        const main = mainDiagonal({ columns, flipped, detail }, i, j);
        heights = heights.slice();
        heights[(j + 1) * (columns + 1) + i + 1] = (main ? at(i, j) + at(i + 2, j + 2) : at(i + 2, j) + at(i, j + 2)) / 2;
        flipped.delete(corner);
      }
      detail.add(block);
      changed = true;
    }
  }
  const sorted = (set: Set<number>) => [...set].sort((a, b) => a - b);
  return { columns, rows, heights, flipped: sorted(flipped), detail: sorted(detail), changed };
};
