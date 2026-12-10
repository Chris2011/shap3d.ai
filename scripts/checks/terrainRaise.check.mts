// Self-check of raising or lowering a terrain by an exact amount – run with: node scripts/checks/terrainRaise.check.mts
import assert from 'node:assert/strict';
import { crossesFence, falloff, quakeHeights, raiseHeights, slopeHeight } from '../../src/plugins/builtin/terrain/raise.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

near(falloff(0, 4), 1);
near(falloff(2, 4), 0.5);
near(falloff(4, 4), 0);

// 10 × 10 m of 1 m cells at 3 m: raised by 2 m at (5, 5) with a radius of 4 m
const grid = { columns: 10, rows: 10, cellX: 1, cellY: 1 };
const flat = new Array(121).fill(3);
const at = (heights: number[], i: number, j: number) => heights[j * 11 + i];
const up = raiseHeights(flat, grid, 5, 5, 4, 2);
near(at(up, 5, 5), 5); // the middle by exactly the amount
near(at(up, 7, 5), 4); // half the radius: half the amount
near(at(up, 9, 5), 3); // at the radius: untouched
near(at(up, 0, 0), 3);
assert.equal(flat[60], 3); // a new array, the old one stays
// lowered the same way
near(at(raiseHeights(flat, grid, 5, 5, 4, -1.5), 5, 5), 1.5);

// a quake: by the amount where it is most, both up and down, smooth from one grid point to the next; one seed, one ground
const fine = { columns: 100, cellX: 0.5, cellY: 0.5 };
const still = new Array(101 * 81).fill(3);
const shaken = quakeHeights(still, fine, 0.5, 10, 7);
const [lowest, highest] = [Math.min(...shaken) - 3, Math.max(...shaken) - 3];
near(Math.max(-lowest, highest), 0.5);
assert.ok(lowest < -0.1 && highest > 0.1);
assert.ok(shaken.every((height, index) => index % 101 === 100 || Math.abs(height - shaken[index + 1]) < 0.2));
assert.deepEqual(quakeHeights(still, fine, 0.5, 10, 7), shaken);
assert.notDeepEqual(quakeHeights(still, fine, 0.5, 10, 8), shaken);
assert.deepEqual(quakeHeights(still, fine, 0, 10, 7), still);

// an even slope: halfway is half as high, level across it and beyond its ends
near(slopeHeight([0, 0, 1], [10, 0, 3], 5, 0), 2);
near(slopeHeight([0, 0, 1], [10, 0, 3], 5, 7), 2);
near(slopeHeight([0, 0, 1], [10, 0, 3], -4, 0), 1);
near(slopeHeight([0, 0, 1], [10, 0, 3], 14, 2), 3);
near(slopeHeight([2, 2, 5], [2, 2, 9], 0, 0), 5); // no line at all

// a fence stops what lies behind it, as far as it reaches
const fence: [number, number][][] = [
  [
    [5, 0],
    [5, 4],
    [8, 4],
  ],
];
assert.ok(crossesFence([0, 2], [9, 2], fence));
assert.ok(!crossesFence([0, 2], [4, 2], fence)); // on this side
assert.ok(!crossesFence([0, 6], [9, 6], fence)); // past its end
assert.ok(crossesFence([0, 2], [5, 2], fence)); // the fence itself is behind it
assert.ok(!crossesFence([5, 2], [9, 2], fence)); // starting on it
assert.ok(crossesFence([7, 3], [7, 5], fence)); // its second side
assert.ok(!crossesFence([5, 1], [5, 3], fence)); // along it
assert.ok(!crossesFence([0, 2], [9, 2], []));

console.log('terrainRaise ok');
