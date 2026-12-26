import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Point } from '../src/ik.ts';
import { autoWeights, segmentDistance, shapeOffsets, storedWeights, withShape } from '../src/weights.ts';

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

test('shapes: points shared, found again by place; one of the same name made anew', () => {
  const first = withShape(undefined, 'Smile', 0, [
    [
      [1, 0, 0],
      [0, 0, 0.5],
    ],
    [
      [2, 0, 0],
      [0, 0, 0.25],
    ],
  ]);
  const both = withShape(first, 'Blink', 0.5, [
    [
      [2, 0, 0],
      [0, 1, 0],
    ],
    [
      [3, 0, 0],
      [0, 2, 0],
    ],
  ]);
  const points: [number, Point][] = [
    [7, [1, 0, 1e-6]],
    [8, [2, 0, 0]],
    [9, [3, 0, 0]],
    [10, [4, 0, 0]],
  ];
  assert.equal(Buffer.from(both.points, 'base64').length, 3 * 12, 'three places, one shared');
  assert.deepEqual(
    shapeOffsets(both, points).map((moved) => Object.fromEntries(moved)),
    [
      { 7: [0, 0, 0.5], 8: [0, 0, 0.25] },
      { 8: [0, 1, 0], 9: [0, 2, 0] },
    ],
  );
  const again = withShape(both, 'Smile', 1, []);
  assert.deepEqual(
    again.list.map(({ name, amount }) => [name, amount]),
    [
      ['Blink', 0.5],
      ['Smile', 1],
    ],
  );
});

test('weights of a file: found by place, bones by name, a bone twice added up, unknown points and bones left out, a loose one stays loose', () => {
  const base64 = (array: Float32Array | Uint16Array | Uint8Array) => Buffer.from(array.buffer).toString('base64');
  const stored = {
    bones: ['Arm', 'Hand', 'Gone'],
    points: base64(Float32Array.from([0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0])),
    joints: base64(Uint16Array.from([0, 1, 0, 0, 1, 1, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0])),
    shares: base64(Uint8Array.from([204, 51, 0, 0, 100, 155, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0])),
  };
  const weights = storedWeights(
    stored,
    [
      [7, [1e-6, 0, -1e-6]],
      [8, [1, 0, 0]],
      [9, [2, 0, 0]],
      [10, [1, 0.5, 0]],
      [11, [3, 0, 0]],
    ],
    new Map([
      ['Hand', 0],
      ['Arm', 1],
    ]),
  );
  assert.deepEqual(
    [...weights],
    [
      [
        7,
        [
          [1, 0.8],
          [0, 0.2],
        ],
      ],
      [8, [[0, 1]]],
      [11, []],
    ],
  );
});
