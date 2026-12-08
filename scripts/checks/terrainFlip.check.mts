// Self-check of turning a terrain cell's diagonal ("Flip Edge") – run with: node scripts/checks/terrainFlip.check.mts
import assert from 'node:assert/strict';
import { drapeSegment, mainDiagonal, refineGrid, surfaceHeight, toggleFlip } from '../../src/plugins/builtin/terrain/drape.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

// one cell of 1 m: two opposite corners up (a saddle) – which diagonal it splits along decides the middle's height
const heights = [0, 2, 2, 0];
const plain = { columns: 1, rows: 1, cellX: 1, cellY: 1, heights };
const flipped = { ...plain, flipped: new Set([0]) };
assert.ok(mainDiagonal(plain, 0, 0));
assert.ok(!mainDiagonal(flipped, 0, 0));
near(surfaceHeight(plain, 0.5, 0.5), 0); // along the low corners: a valley
near(surfaceHeight(flipped, 0.5, 0.5), 2); // along the high corners: a ridge
// the corners stay where they are
near(surfaceHeight(flipped, 1, 0), 2);
near(surfaceHeight(flipped, 0, 0), 0);

// the cell list: toggling adds and removes, kept sorted
assert.deepEqual(toggleFlip([], 5), [5]);
assert.deepEqual(toggleFlip([2, 9], 5), [2, 5, 9]);
assert.deepEqual(toggleFlip([2, 5, 9], 5), [2, 9]);

// a line across a flipped cell is cut at its turned diagonal: between two points the surface is straight
const bumpy = { columns: 4, rows: 4, cellX: 0.5, cellY: 0.5, heights: Array.from({ length: 25 }, (_, n) => ((n * 7) % 5) * 0.3) };
const turned = { ...bumpy, flipped: new Set([0, 5, 6, 10, 15]) };
const line = drapeSegment(turned, [-1, 0.2], [3, 1.7]);
for (let n = 0; n < line.length - 1; n++) {
  const [x0, y0, z0] = line[n],
    [x1, y1, z1] = line[n + 1];
  for (const t of [0.25, 0.5, 0.75]) {
    near(surfaceHeight(turned, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t), z0 + (z1 - z0) * t);
  }
}

// adding detail keeps the flipped shape although the fine grid has no flips of its own
const fine = refineGrid(turned)!;
const fineGrid = { ...fine, cellX: 0.25, cellY: 0.25 };
for (const [x, y] of [
  [0.3, 0.2],
  [0.6, 0.9],
  [1.2, 1.4],
  [1.9, 0.1],
]) {
  near(surfaceHeight(fineGrid, x, y), surfaceHeight(turned, x, y));
}

console.log('terrainFlip ok');
