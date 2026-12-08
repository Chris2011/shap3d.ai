// Self-check of adding detail to a terrain – run with: node scripts/checks/terrainRefine.check.mts
import assert from 'node:assert/strict';
import { MAX_CELLS, refineGrid, surfaceHeight } from '../../src/plugins/builtin/terrain/drape.ts';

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

console.log('terrainRefine ok');
