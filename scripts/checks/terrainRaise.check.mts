// Self-check of raising or lowering a terrain by an exact amount – run with: node scripts/checks/terrainRaise.check.mts
import assert from 'node:assert/strict';
import { falloff, raiseHeights } from '../../src/plugins/builtin/terrain/raise.ts';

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

console.log('terrainRaise ok');
