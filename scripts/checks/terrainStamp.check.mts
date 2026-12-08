// Self-check of stamping a footprint into a terrain – run with: node scripts/checks/terrainStamp.check.mts
import assert from 'node:assert/strict';
import { convexHull, distanceOutside, pointInPolygon, stampHeights } from '../../src/plugins/builtin/terrain/stamp.ts';

const square: [number, number][] = [
  [4, 4],
  [6, 4],
  [6, 6],
  [4, 6],
];
assert.ok(pointInPolygon([5, 5], square));
assert.ok(!pointInPolygon([7, 5], square));
assert.equal(distanceOutside([5, 5], [square]), 0);
assert.equal(distanceOutside([8, 5], [square]), 2);

// an L-shape stays an L: the inner corner is outside
const l: [number, number][] = [
  [0, 0],
  [4, 0],
  [4, 2],
  [2, 2],
  [2, 4],
  [0, 4],
];
assert.ok(!pointInPolygon([3, 3], l));
assert.equal(convexHull([...l, [1, 1]]).length, 5);

// a 10 × 10 m grid of 1 m cells, all at 3 m: the 2 × 2 m square stamped at 1 m, 2 m of transition
const grid = { columns: 10, rows: 10, cellX: 1, cellY: 1 };
const flat = new Array(121).fill(3);
const at = (heights: number[], i: number, j: number) => heights[j * 11 + i];
const flare = stampHeights(flat, grid, [square], 1, 2, 'flare');
assert.equal(at(flare, 5, 5), 1);
assert.equal(at(flare, 4, 4), 1);
assert.equal(at(flare, 7, 5), 2); // 1 m out: halfway
assert.equal(at(flare, 8, 5), 3); // 2 m out: the terrain's own
assert.equal(at(flare, 0, 0), 3);
const blend = stampHeights(flat, grid, [square], 1, 2, 'blend');
assert.equal(at(blend, 7, 5), 2); // the middle is the same
assert.equal(at(blend, 5, 3), 2); // 1 m out on the other side too: also halfway
// eased: close to the footprint flatter than the straight slope
const fineFlat = new Array(41 * 41).fill(3);
const fine = stampHeights(fineFlat, { columns: 40, rows: 40, cellX: 0.25, cellY: 0.25 }, [square], 1, 2, 'blend');
const fineFlare = stampHeights(fineFlat, { columns: 40, rows: 40, cellX: 0.25, cellY: 0.25 }, [square], 1, 2, 'flare');
assert.ok(fine[20 * 41 + 25] < fineFlare[20 * 41 + 25]);
// no transition: a hard edge
assert.equal(at(stampHeights(flat, grid, [square], 1, 0, 'flare'), 7, 5), 3);

console.log('terrainStamp ok');
