import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluate } from '../src/curves.ts';
import type { Tracks } from '../src/data.ts';
import { SPREAD, ease, explodeOffsets, keyOffset, sceneExplode, type Vec } from '../src/explode.ts';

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

test('a part is keyed from where it is at the frame to its offset, and back to its rest', () => {
  const tracks: Tracks = {};
  const at = (frame: number) => (['x', 'y', 'z'] as const).map((channel) => evaluate(tracks[channel]!, frame));
  keyOffset(tracks, [1, 2, 3], [3, 0, -1], 1, 25);
  assert.deepEqual(
    [at(1), at(25), at(40)],
    [
      [1, 2, 3],
      [4, 2, 2],
      [4, 2, 2],
    ],
  );
  // it stays apart until it goes together
  keyOffset(tracks, [1, 2, 3], [0, 0, 0], 49, 73);
  assert.deepEqual(
    [at(25), at(37), at(49), at(73)],
    [
      [4, 2, 2],
      [4, 2, 2],
      [4, 2, 2],
      [1, 2, 3],
    ],
  );
  // another move over the same frames takes its place, from where the part is then
  const half = at(13);
  keyOffset(tracks, [1, 2, 3], [0, 9, 0], 13, 30);
  assert.deepEqual([at(13), at(30)], [half, [1, 11, 3]]);
  assert.deepEqual(
    tracks.x!.keys.map((key) => key.frame),
    [1, 13, 30, 49, 73],
  );
});

test('what a scene keeps of the exploded view is read with care', () => {
  assert.deepEqual(sceneExplode({ amount: 0.5, parts: [3, 4] }), { amount: 0.5, parts: [3, 4] });
  assert.deepEqual(sceneExplode({ amount: 7, parts: [3, 'x', null] }), { amount: 1, parts: [3] });
  for (const nothing of [undefined, null, 5, {}, { amount: 0, parts: [3] }, { amount: NaN, parts: [3] }, { amount: 1, parts: 3 }]) {
    assert.equal(sceneExplode(nothing), undefined);
  }
});
