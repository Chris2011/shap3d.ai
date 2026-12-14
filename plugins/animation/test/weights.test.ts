import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Point } from '../src/ik.ts';
import { autoWeights, segmentDistance } from '../src/weights.ts';

// an arm along x: upper arm 0 → 1, forearm 1 → 2
const segments: [Point, Point][] = [
  [
    [0, 0, 0],
    [1, 0, 0],
  ],
  [
    [1, 0, 0],
    [2, 0, 0],
  ],
];

test('distance to a segment: beside it, past its ends', () => {
  assert.equal(segmentDistance([0.5, 0.2, 0], ...segments[0]), 0.2);
  assert.equal(segmentDistance([-1, 0, 0], ...segments[0]), 1);
  assert.equal(segmentDistance([3, 0, 0], ...segments[0]), 2);
});

test('points follow their nearest bone; at the joint both, half each; weights sum to 1', () => {
  const weights = autoWeights(
    [
      [1, [0.3, 0.1, 0]],
      [2, [1.7, 0.1, 0]],
      [3, [1, 0.1, 0]],
    ],
    segments,
  );
  assert.deepEqual(weights.get(1), [[0, 1]]);
  assert.deepEqual(weights.get(2), [[1, 1]]);
  const joint = weights.get(3)!;
  assert.equal(joint.length, 2);
  assert.ok(Math.abs(joint[0][1] - 0.5) < 1e-9);
  for (const list of weights.values()) {
    assert.ok(Math.abs(list.reduce((sum, [, weight]) => sum + weight, 0) - 1) < 1e-9);
  }
  assert.equal(autoWeights([[1, [0, 0, 0]]], []).size, 0);
});
