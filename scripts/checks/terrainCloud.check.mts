// Self-check of terrains from point clouds – run with: node scripts/checks/terrainCloud.check.mts
import assert from 'node:assert/strict';
import { boundsOf, heightsFromCloud, parsePoints, type Point3 } from '../../src/plugins/builtin/terrain/contours.ts';

// the ways surveys write points; headers, counts and broken lines are skipped
assert.deepEqual(parsePoints('x y z\n3\n1 2 3\n4.5\t5 -6 255 0 0\r\n\n1 2\n'), [
  [1, 2, 3],
  [4.5, 5, -6],
]);
assert.deepEqual(parsePoints('1,2,3\n1.5, 2.5, 3.5'), [
  [1, 2, 3],
  [1.5, 2.5, 3.5],
]);
assert.deepEqual(parsePoints('1,5;2,5;3,5\n1.5;2;3'), [
  [1.5, 2.5, 3.5],
  [1.5, 2, 3],
]);
assert.deepEqual(parsePoints('1,5 2,5 3,5\n1e2 2 3'), [
  [1.5, 2.5, 3.5],
  [100, 2, 3],
]);

// a scan's worth of points: no stack overflow, both as a few thinned points and straight onto the grid
const slope = Array.from({ length: 300_000 }, (_, n): Point3 => {
  const x = ((n * 0.6180339887) % 1) * 10,
    y = ((n * 0.7548776662) % 1) * 10;
  return [x, y, x / 2];
});
const { min, max } = boundsOf(slope);
assert.ok(min[2] >= 0 && max[2] <= 5);
for (const cells of [20, 100]) {
  const heights = heightsFromCloud(slope, [0, 0], 10, 10, cells, cells);
  assert.equal(heights.length, (cells + 1) ** 2);
  const middle = heights[(cells / 2) * (cells + 1) + cells / 2];
  assert.ok(Math.abs(middle - 2.5) < 0.02, `${middle}`);
}

console.log('terrainCloud ok');
