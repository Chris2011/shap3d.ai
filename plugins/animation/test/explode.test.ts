import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SPREAD, ease, explodeOffsets, type Vec } from '../src/explode.ts';

test('the parts move away from the middle of all, in proportion to their distance', () => {
  const centres: Vec[] = [
    [-1, 0, 0],
    [1, 0, 0],
    [0, 2, 0],
    [0, -2, 0],
  ];
  assert.ok(explodeOffsets(centres, 0).every((offset) => offset.every((value) => value === 0)));
  const full = explodeOffsets(centres, 1);
  assert.deepEqual(full[0], [-SPREAD, 0, 0]);
  assert.deepEqual(full[2], [0, 2 * SPREAD, 0]);
  // half way is half as far; more than 100 % is kept to 100 %
  assert.deepEqual(explodeOffsets(centres, 0.5)[1], [SPREAD / 2, 0, 0]);
  assert.deepEqual(explodeOffsets(centres, 3), full);
});

test('a part in the middle rises; no parts, no offsets; the move is eased', () => {
  const offsets = explodeOffsets(
    [
      [0, 0, 0],
      [1, 0, 0],
      [-1, 0, 0],
    ],
    1,
    2,
  );
  assert.deepEqual(offsets[0], [0, 0, 2 * SPREAD]);
  assert.deepEqual(explodeOffsets([], 1), []);
  assert.deepEqual([ease(0), ease(0.5), ease(1), ease(2)], [0, 0.5, 1, 1]);
});
