// Self-check of roads on a terrain – run with: node scripts/checks/terrainRoad.check.mts
import assert from 'node:assert/strict';
import { LIFT, chainLines, densify, evenOut, gradeRoad, roadEdges, roundCorners } from '../../src/plugins/builtin/terrain/road.ts';

type P = [number, number, number];
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

// shuffled and turned-round lines become one path; a ring is one path; a fork ends paths
const p = (x: number, y = 0): P => [x, y, 0];
assert.deepEqual(
  chainLines([
    [p(2), p(1)],
    [p(0), p(1)],
    [p(2), p(3)],
  ]).map((path) => path.length),
  [4],
);
const ring = chainLines([
  [p(0), p(1)],
  [p(1), p(1, 1)],
  [p(1, 1), p(0)],
]);
assert.deepEqual(
  ring.map((path) => path.length),
  [4],
);
assert.deepEqual(ring[0][0], ring[0][3]);
assert.equal(
  chainLines([
    [p(0), p(1)],
    [p(1), p(2)],
    [p(1), p(1, 1)],
    [p(2), p(3)],
  ]).length,
  3,
);

// points no farther apart than the step, corners kept
const dense = densify([p(0), p(4), p(4, 3)], 1);
assert.equal(dense.length, 8);
assert.ok(dense.some(([x, y]) => x === 4 && y === 0));

// a corner rounded: the ends stay, the corner itself goes, a straight point stays as it is
const round = roundCorners([p(0), p(5), p(10), p(10, 10)], 3);
assert.deepEqual(round.slice(0, 2), [p(0), p(5)]);
assert.deepEqual(round[round.length - 1], p(10, 10));
assert.equal(round.length, 12);
assert.ok(round.every(([x, y]) => Math.hypot(x - 10, y) > 0.5));
near(round[2][0], 7.75); // the short side limits it

// evening out: an even slope stays, a bump gets lower, the ends keep their height
const slope = Array.from({ length: 21 }, (_, n): P => [n * n * 0.05, 0, n * n * 0.01]);
evenOut(slope, 4).forEach(([, , z], n) => near(z, slope[n][2]));
const bump = Array.from({ length: 21 }, (_, n): P => [n, 0, n === 10 ? 2 : 0]);
const even = evenOut(bump, 4);
assert.ok(even[10][2] < 1 && even[10][2] > 0);
near(even[0][2], 0);
near(even[20][2], 0);

// a road straight up a slope that falls to one side: level across, its own ground beyond
const grid = { columns: 20, rows: 20, cellX: 1, cellY: 1 };
const ground = Array.from({ length: 441 }, (_, index) => (index % 21) * 0.1 + Math.floor(index / 21) * 0.5);
const road = gradeRoad(
  ground,
  grid,
  [
    [0, 10, 5],
    [20, 10, 7],
  ],
  2,
  3,
);
const at = (heights: number[], i: number, j: number) => heights[j * 21 + i];
for (const j of [8, 9, 10, 11, 12]) {
  near(at(road, 5, j), 5.5);
}
near(at(road, 5, 15), at(ground, 5, 15)); // 5 m out: its own
near(at(road, 5, 14), 5.5 + ((at(ground, 5, 14) - 5.5) * 2) / 3); // two thirds of the side
near(
  at(
    gradeRoad(
      ground,
      grid,
      [
        [0, 10, 5],
        [20, 10, 7],
      ],
      2,
      0,
    ),
    5,
    13,
  ),
  at(ground, 5, 13),
); // no side: a hard edge

// the roadway: level across, over the ground everywhere; nothing runs backwards inside a sharp bend
const bend = densify([p(0), p(10), p(10, 10)], 0.5);
const hill = (x: number, y: number) => y * 0.2 + x * 0.1;
const { left, right } = roadEdges(bend, 4, hill);
assert.equal(left.length, bend.length);
left.forEach(([x, y, z], n) => {
  if (n === 5) {
    near(z, right[n][2]);
    near(z, hill(x, y) + LIFT); // the higher side sets the height
  }
  near(Math.min(z - hill(x, y), 0), 0);
});
for (let n = 1; n < left.length; n++) {
  const [dx, dy] = [bend[n][0] - bend[n - 1][0], bend[n][1] - bend[n - 1][1]];
  assert.ok((left[n][0] - left[n - 1][0]) * dx + (left[n][1] - left[n - 1][1]) * dy >= -1e-9);
}

console.log('terrainRoad ok');
