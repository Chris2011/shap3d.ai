// Self-check of draping lines onto a terrain – run with: node scripts/checks/terrainDrape.check.mts
import assert from 'node:assert/strict';
import { drapeLine, drapeSegment, surfaceHeight } from '../../src/plugins/builtin/terrain/drape.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

// 2 × 2 cells of 1 m: a ridge along x = 1 (heights 0, 2, 0 in every row)
const ridge = { columns: 2, rows: 2, cellX: 1, cellY: 1, heights: [0, 2, 0, 0, 2, 0, 0, 2, 0] };
near(surfaceHeight(ridge, 1, 0.5), 2);
near(surfaceHeight(ridge, 0.5, 0.5), 1);

// across the ridge: the line goes up and down again, cut at the ridge and the diagonals
const across = drapeSegment(ridge, [0, 0.5], [2, 0.5]);
near(across[0][2], 0);
near(across[across.length - 1][2], 0);
assert.ok(across.some(([x, , z]) => Math.abs(x - 1) < 1e-9 && Math.abs(z - 2) < 1e-9));
// every point lies on the surface, and between two points the surface is a straight line (no crossing missed)
const bumpy = { columns: 4, rows: 4, cellX: 0.5, cellY: 0.5, heights: Array.from({ length: 25 }, (_, n) => ((n * 7) % 5) * 0.3) };
const line = drapeSegment(bumpy, [-1, 0.2], [3, 1.7]);
for (let n = 0; n < line.length - 1; n++) {
  const [x0, y0, z0] = line[n],
    [x1, y1, z1] = line[n + 1];
  for (const t of [0.25, 0.5, 0.75]) {
    near(surfaceHeight(bumpy, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t), z0 + (z1 - z0) * t);
  }
}
// clipped to the grid: starts at its left edge, ends at its right edge
near(line[0][0], 0);
near(line[line.length - 1][0], 2);

// almost along a diagonal: still a handful of points, not a loop over billions of diagonals
assert.ok(drapeSegment(bumpy, [0, 0], [2, 2 + 1e-11]).length < 20);

// outside the grid: nothing
assert.equal(drapeSegment(ridge, [3, 0], [4, 1]).length, 0);
// a polyline that leaves the grid and comes back gives two pieces; one that stays inside one piece
assert.equal(
  drapeLine(ridge, [
    [0.5, 0.5],
    [3, 0.5],
    [3, 1.5],
    [0.5, 1.5],
  ]).length,
  2,
);
assert.equal(
  drapeLine(ridge, [
    [0.2, 0.2],
    [1.8, 0.2],
    [1.8, 1.8],
  ]).length,
  1,
);

console.log('terrainDrape ok');
