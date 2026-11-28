import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_JOINT, jointCut } from '../src/joinery.ts';

// the end face of a board 100 mm wide and 19 mm thick
const end = { u0: 0, u1: 0.1, v0: 0, v1: 0.019 };

test('a tenon: centred in the thickness, shoulders at both sides, the rest pushed back by its length', () => {
  const cut = jointCut({ ...DEFAULT_JOINT, kind: 'tenon', thickness: 0.006, shoulder: 0.01, length: 0.03 }, end, 0, 0)!;
  assert.ok(cut.keep);
  assert.deepEqual(cut.pockets, []);
  assert.ok(Math.abs(cut.keep!.u0 - 0.01) < 1e-12 && Math.abs(cut.keep!.u1 - 0.09) < 1e-12);
  assert.ok(Math.abs((cut.keep!.v0 + cut.keep!.v1) / 2 - 0.0095) < 1e-12 && Math.abs(cut.keep!.v1 - cut.keep!.v0 - 0.006) < 1e-12);
  assert.equal(cut.depth, 0.03);
  // as thick as the board: nothing would be left to push back
  assert.equal(jointCut({ ...DEFAULT_JOINT, kind: 'tenon', thickness: 0.019 }, end, 0, 0), null);
});

test('a mortise: a slot round the cursor, only when it lies on the face', () => {
  const side = { u0: 0, u1: 0.6, v0: 0, v1: 0.1 };
  const cut = jointCut({ ...DEFAULT_JOINT, kind: 'mortise', length: 0.08, thickness: 0.006, depth: 0.03 }, side, 0.3, 0.05)!;
  assert.equal(cut.pockets.length, 1);
  assert.ok(Math.abs(cut.pockets[0].u1 - cut.pockets[0].u0 - 0.08) < 1e-12);
  assert.equal(jointCut({ ...DEFAULT_JOINT, kind: 'mortise', length: 0.08 }, side, 0.02, 0.05), null, 'off the end');
});

test('fingers: every other strip is a gap; the mating board starts the other way', () => {
  const settings = { ...DEFAULT_JOINT, kind: 'fingers' as const, count: 5, depth: 0.019 };
  const first = jointCut({ ...settings, startWithFinger: true }, end, 0, 0)!;
  const second = jointCut({ ...settings, startWithFinger: false }, end, 0, 0)!;
  assert.deepEqual(
    first.pockets.map((pocket) => +pocket.u0.toFixed(4)),
    [0.02, 0.06],
  );
  assert.deepEqual(
    second.pockets.map((pocket) => +pocket.u0.toFixed(4)),
    [0, 0.04, 0.08],
  );
  // together the gaps of both boards cover the face once
  const covered = [...first.pockets, ...second.pockets].reduce((sum, pocket) => sum + (pocket.u1 - pocket.u0), 0);
  assert.ok(Math.abs(covered - 0.1) < 1e-12);
  assert.ok(first.pockets.every((pocket) => pocket.v0 === 0 && pocket.v1 === 0.019), 'right through the thickness');
});
