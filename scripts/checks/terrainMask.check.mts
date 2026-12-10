// Self-check of bounding a terrain by an outline – run with: node scripts/checks/terrainMask.check.mts
import assert from 'node:assert/strict';
import { drapeLine } from '../../src/plugins/builtin/terrain/drape.ts';
import { clipConvex, insideMask, loopsOf, regionsOf, simplifyLine, type Point2 } from '../../src/plugins/builtin/terrain/stamp.ts';

const square = (x: number, y: number, size: number): Point2[] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];
const sides = (loop: Point2[]) => loop.map((point, index) => [point, loop[(index + 1) % loop.length]]);
const area = (polygon: number[][]) =>
  polygon.reduce((sum, [x, y], index) => {
    const [nx, ny] = polygon[(index + 1) % polygon.length];
    return sum + (x * ny - nx * y) / 2;
  }, 0);

// loops from loose, shuffled, turned-round lines; an open line and a stray one are left out
const loose = sides(square(0, 0, 4)).map((side, index) => (index % 2 ? [...side].reverse() : side));
const stray = [
  [
    [9, 9],
    [10, 9],
  ],
] as Point2[][];
const [loop, ...none] = loopsOf([loose[2], loose[0], ...stray, loose[3], loose[1]]);
assert.equal(none.length, 0);
assert.equal(loop.length, 4);
assert.equal(Math.abs(area(loop)), 16);
assert.equal(loopsOf(loose.slice(0, 3)).length, 0);
// two faces side by side: their common side is no boundary
const pair = loopsOf([...sides(square(0, 0, 2)), ...sides(square(2, 0, 2))]);
assert.equal(pair.length, 1);
assert.equal(Math.abs(area(pair[0])), 8);

// a hole, and an island in it
const mask = [square(0, 0, 10), square(2, 2, 6), square(4, 4, 2)];
assert.ok(insideMask([1, 1], mask) && !insideMask([3, 3], mask) && insideMask([5, 5], mask) && !insideMask([11, 5], mask));
assert.deepEqual(
  regionsOf(mask).map(({ holes }) => holes.length),
  [1, 0],
);

// a triangle of the ground cut by a triangle of the mask: the shared part, on the ground's own slope
const ground = [
  [0, 0, 0],
  [4, 0, 4],
  [0, 4, 0],
] as [number, number, number][];
const cut = clipConvex(ground, [
  [1, -1],
  [9, -1],
  [1, 9],
]);
assert.ok(Math.abs(area(cut) - 4.5) < 1e-9);
assert.ok(cut.every(([x, , z]) => Math.abs(z - x) < 1e-9 && x >= 1 - 1e-9));
assert.equal(
  clipConvex(ground, [
    [8, 8],
    [9, 8],
    [8, 9],
  ]).length,
  0,
);

// a draped line ends at the boundary and goes on behind the hole
const grid = {
  columns: 10,
  rows: 10,
  cellX: 1,
  cellY: 1,
  heights: new Array(121).fill(0),
  mask: { edges: mask.slice(0, 2).flatMap(sides) as [Point2, Point2][], inside: (point: Point2) => insideMask(point, mask.slice(0, 2)) },
};
const pieces = drapeLine(grid, [
  [0.5, 5.3],
  [9.5, 5.3],
]);
assert.deepEqual(
  pieces.map((piece) => [piece[0][0], piece[piece.length - 1][0]].map((x) => Math.round(x * 1e6) / 1e6)),
  [
    [0.5, 2],
    [8, 9.5],
  ],
);

// a ring of areas around a yard that touches it at a corner: the yard still counts as a hole
const touching = regionsOf([
  square(0, 0, 10),
  [
    [0, 0],
    [5, 2],
    [2, 5],
  ],
]);
assert.deepEqual(
  touching.map(({ holes }) => holes.length),
  [1],
);

// simplifying: a short side goes, and the area beside it gets the very same corner; a spike goes; a line keeps its ends
const simplify = simplifyLine(0.1);
const first = simplify(
  [
    [0, 0],
    [4, 0],
    [4, 0.05],
    [4, 4],
    [0, 4],
  ],
  true,
);
assert.deepEqual(first, [
  [0, 0],
  [4, 0],
  [4, 4],
  [0, 4],
]);
const second = simplify(
  [
    [4, 0.04],
    [8, 0],
    [8, 4],
    [4.02, 4],
  ],
  true,
);
assert.deepEqual(second[0], [4, 0]);
assert.deepEqual(second[3], [4, 4]);
assert.deepEqual(
  simplifyLine(0)(
    [
      [0, 0],
      [4, 0],
      [6, 0],
      [4, 0],
      [4, 4],
    ],
    true,
  ),
  [
    [0, 0],
    [4, 0],
    [4, 4],
  ],
);
assert.deepEqual(
  simplifyLine(0.1)(
    [
      [0, 0],
      [0.01, 0],
      [1, 0],
      [1, 0.02],
    ],
    false,
  ),
  [
    [0, 0],
    [1, 0],
  ],
);

console.log('terrainMask ok');
