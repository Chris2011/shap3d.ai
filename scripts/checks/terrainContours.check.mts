// Self-check of terrain from contour lines – run with: node scripts/checks/terrainContours.check.mts
import assert from 'node:assert/strict';
import { contourPoints, delaunay, sampleHeights, type Point3 } from '../../src/plugins/builtin/terrain/contours.ts';

// a square and its centre: 4 triangles, all counter-clockwise, none with the circumcircle holding another point
const square: [number, number][] = [
  [0, 0],
  [1, 0],
  [1, 1],
  [0, 1],
  [0.5, 0.5],
];
const triangles = delaunay(square);
assert.equal(triangles.length, 4);
for (const [a, b, c] of triangles) {
  const [ax, ay] = square[a],
    [bx, by] = square[b],
    [cx, cy] = square[c];
  assert.ok((bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0);
}
// random points: n points in general position give 2n − 2 − hull triangles, each Delaunay
const random: [number, number][] = Array.from({ length: 200 }, (_, index) => [
  (Math.sin(index * 12.9898) * 43.7) % 10,
  (Math.cos(index * 78.233) * 17.3) % 10,
]);
const many = delaunay(random);
for (const [a, b, c] of many) {
  const [ax, ay] = random[a],
    [bx, by] = random[b],
    [cx, cy] = random[c];
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const x = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d;
  const y = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  const r = (ax - x) ** 2 + (ay - y) ** 2;
  assert.ok(random.every(([px, py], index) => [a, b, c].includes(index) || (px - x) ** 2 + (py - y) ** 2 >= r * (1 - 1e-9)));
}

// long sides get points in between: 10 m in steps of 1 m – 11 points
assert.equal(
  contourPoints(
    [
      [
        [0, 0, 0],
        [10, 0, 0],
      ],
    ],
    1,
  ).length,
  11,
);

// two rings of contours: a square at 0 m (20 × 20) and one at 5 m inside (10 × 10) – a flat-topped hill
const ring = (half: number, z: number): Point3[] => [
  [10 - half, 10 - half, z],
  [10 + half, 10 - half, z],
  [10 + half, 10 + half, z],
  [10 - half, 10 + half, z],
  [10 - half, 10 - half, z],
];
const points = contourPoints([ring(10, 0), ring(5, 5)], 0.5);
const heights = sampleHeights(points, [0, 0], 20, 20, 20, 20);
const at = (i: number, j: number) => heights[j * 21 + i];
assert.equal(at(0, 0), 0);
assert.ok(Math.abs(at(10, 10) - 5) < 1e-9, `top ${at(10, 10)}`);
// on the slope between the rings: 2 m of 5 m up over 2 m of 5 m
assert.ok(Math.abs(at(10, 2) - 2) < 1e-9, `slope ${at(10, 2)}`);
assert.ok(heights.every((height) => height >= -1e-9 && height <= 5 + 1e-9));

// grid points outside the outline take the nearest height inside
const outside = sampleHeights(
  [
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
  ],
  [0, 0],
  2,
  2,
  2,
  2,
);
assert.deepEqual(outside, new Array(9).fill(1));

console.log('terrainContours ok');
