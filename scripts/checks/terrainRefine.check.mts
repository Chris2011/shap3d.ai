// Self-check of adding detail to a terrain – run with: node scripts/checks/terrainRefine.check.mts
import assert from 'node:assert/strict';
import { drapeSegment, eachTriangle, MAX_CELLS, refineAround, refineGrid, surfaceHeight } from '../../src/plugins/builtin/terrain/drape.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

// 3 × 2 cells of 1 m with uneven heights
const grid = { columns: 3, rows: 2, cellX: 1, cellY: 1, heights: [0, 2, 1, 3, 1, 4, 0, 2, 3, 1, 2, 0] };
const fine = refineGrid(grid)!;
assert.equal(fine.columns, 6);
assert.equal(fine.rows, 4);
assert.equal(fine.heights.length, 7 * 5);
// the old points keep their heights
near(fine.heights[2 * 2 * 7 + 2 * 1], grid.heights[2 * 4 + 1]);
// the terrain looks the same: the fine surface matches the coarse one everywhere
const fineGrid = { ...fine, cellX: 0.5, cellY: 0.5 };
for (const [x, y] of [
  [0.3, 0.2],
  [1.25, 1.75],
  [2.9, 0.6],
  [1.5, 1],
]) {
  near(surfaceHeight(fineGrid, x, y), surfaceHeight(grid, x, y));
}

// at the limit: one side stays, the other still doubles; both at the limit – nothing to add
const wide = { columns: MAX_CELLS, rows: 2, cellX: 1, cellY: 1, heights: new Array((MAX_CELLS + 1) * 3).fill(0) };
assert.equal(refineGrid(wide)!.columns, MAX_CELLS);
assert.equal(refineGrid(wide)!.rows, 4);
assert.equal(refineGrid({ ...wide, rows: MAX_CELLS, heights: new Array((MAX_CELLS + 1) ** 2).fill(0) }), null);

// refining around a point only: the shape stays (flipped cells too), the fine blocks grow with every stroke
const hills = {
  columns: 10,
  rows: 8,
  cellX: 1,
  cellY: 1,
  heights: Array.from({ length: 99 }, (_, n) => ((n * 7) % 5) * 0.4),
  flipped: new Set([0, 13, 14, 44, 45]),
};
type Grid = Parameters<typeof surfaceHeight>[0];
const gridOf = (part: NonNullable<ReturnType<typeof refineAround>>): Grid => ({
  ...part,
  cellX: 10 / part.columns,
  cellY: 8 / part.rows,
  flipped: new Set(part.flipped),
  detail: new Set(part.detail),
});
const spots = Array.from({ length: 200 }, (_, n) => [((n * 0.618) % 1) * 10, ((n * 0.755) % 1) * 8]);
const same = (one: Grid, other: Grid) => spots.forEach(([x, y]) => near(surfaceHeight(one, x, y), surfaceHeight(other, x, y)));
const once = refineAround(hills, 4.5, 4.5, 2)!;
assert.ok(once.changed && once.columns === 20 && once.rows === 16);
assert.ok(once.detail.length > 8 && once.detail.length < 20);
same(gridOf(once), hills);
const twice = refineAround(gridOf(once), 6.5, 4.5, 2)!;
assert.ok(twice.detail.length > once.detail.length && twice.columns === 20);
same(gridOf(twice), hills);
assert.equal(refineAround(gridOf(twice), 6.5, 4.5, 2)!.changed, false);
assert.equal(refineAround(gridOf(twice), 0.2, 0.2, 0.1)!.detail.length, twice.detail.length + 1); // at least the block there
assert.equal(refineAround({ ...wide, columns: 130, heights: new Array(131 * 3).fill(0) }, 1, 1, 1), null);

// the triangles of fine and coarse ground cover it once, without a crack: every inner side belongs to two of them
const sides = new Map<string, number>();
let covered = 0;
eachTriangle(gridOf(twice) as never, (a, b, c) => {
  covered += ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
  for (const [from, to] of [
    [a, b],
    [b, c],
    [c, a],
  ]) {
    const key = [from, to].map(String).sort().join(' ');
    sides.set(key, (sides.get(key) ?? 0) + 1);
  }
});
near(covered, 20 * 16);
for (const [key, count] of sides) {
  const [[ai, aj], [bi, bj]] = key.split(' ').map((point) => point.split(',').map(Number));
  const border = (ai === bi && (ai === 0 || ai === 20)) || (aj === bj && (aj === 0 || aj === 16));
  assert.equal(count, border ? 1 : 2, key);
}

// a draped line follows fine and coarse ground alike
const bumps = gridOf(twice);
bumps.heights = bumps.heights.map((height, n) => height + ((n * 3) % 7) * 0.1);
const line = drapeSegment(bumps, [0.3, 0.4], [9.7, 7.1]);
for (let n = 0; n < line.length - 1; n++) {
  const [[x0, y0, z0], [x1, y1, z1]] = [line[n], line[n + 1]];
  near(surfaceHeight(bumps, (x0 + x1) / 2, (y0 + y1) / 2), (z0 + z1) / 2);
}

console.log('terrainRefine ok');
