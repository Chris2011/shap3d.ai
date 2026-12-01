// Self-check of cutting a pinched outline into simple loops – run with: node scripts/checks/loops.check.mts
import assert from 'node:assert/strict';
import { simpleLoops } from '../../src/core/loops.ts';

// a simple loop stays as it is
assert.deepEqual(simpleLoops([1, 2, 3, 4]), [[1, 2, 3, 4]]);
// a figure eight touching itself at 3: two loops through 3
assert.deepEqual(simpleLoops([1, 2, 3, 4, 5, 3]), [
  [3, 4, 5],
  [1, 2, 3],
]);
// touching itself twice: three loops, each passing every corner once
const loops = simpleLoops([1, 2, 5, 6, 2, 3, 7, 8, 3, 4]);
assert.equal(loops.length, 3);
assert.ok(loops.every((loop) => new Set(loop).size === loop.length && loop.length >= 3));
assert.deepEqual(
  loops.flat().sort((a, b) => a - b),
  [1, 2, 2, 3, 3, 4, 5, 6, 7, 8],
);
// a spike (back and forth over the same corner) leaves no loop of two
assert.deepEqual(simpleLoops([1, 2, 3, 2, 4, 5]), [[1, 2, 4, 5]]);
console.log('loops ok');
