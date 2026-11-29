import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_JOINT, jointCut, type Outline } from '../src/joinery.ts';

const span = (outline: Outline, axis: 0 | 1) => [
  Math.min(...outline.map((corner) => corner[axis])),
  Math.max(...outline.map((corner) => corner[axis])),
];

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
  const [u0, u1] = span(cut.pockets[0], 0);
  assert.ok(Math.abs(u1 - u0 - 0.08) < 1e-12);
  assert.equal(jointCut({ ...DEFAULT_JOINT, kind: 'mortise', length: 0.08 }, side, 0.02, 0.05), null, 'off the end');
});

test('fingers: every other strip is a gap; the mating board starts the other way', () => {
  const settings = { ...DEFAULT_JOINT, kind: 'fingers' as const, count: 5, depth: 0.019 };
  const first = jointCut({ ...settings, startWithFinger: true }, end, 0, 0)!;
  const second = jointCut({ ...settings, startWithFinger: false }, end, 0, 0)!;
  assert.deepEqual(
    first.pockets.map((pocket) => +span(pocket, 0)[0].toFixed(4)),
    [0.02, 0.06],
  );
  assert.deepEqual(
    second.pockets.map((pocket) => +span(pocket, 0)[0].toFixed(4)),
    [0, 0.04, 0.08],
  );
  // together the gaps of both boards cover the face once
  const covered = [...first.pockets, ...second.pockets].reduce((sum, pocket) => sum + (span(pocket, 0)[1] - span(pocket, 0)[0]), 0);
  assert.ok(Math.abs(covered - 0.1) < 1e-12);
  assert.ok(
    first.pockets.every((pocket) => span(pocket, 1)[0] === 0 && span(pocket, 1)[1] === 0.019),
    'right through the thickness',
  );
});

test('dovetails: the tails flare towards the end, the sockets of the pins towards the face where the tails show – and they fit', () => {
  const settings = { ...DEFAULT_JOINT, count: 3, depth: 0.02, angle: 9.5 };
  // the tail board's wide face: 0.5 long (u), 0.14 wide (v); the cursor near its end at u = 0.5
  const wide = { u0: 0, u1: 0.5, v0: 0, v1: 0.14 };
  const tails = jointCut({ ...settings, kind: 'tails' }, wide, 0.48, 0.07)!;
  assert.equal(tails.through, true);
  assert.equal(tails.pockets.length, 4, 'gaps: one more than tails');
  const flare = 0.02 * Math.tan((9.5 * Math.PI) / 180);
  const step = 0.14 / 7;
  // an inner gap: as wide as a segment at the base (u = 0.48), narrower by two flares at the end (u = 0.5)
  const inner = tails.pockets[1];
  const widthAt = (outline: Outline, u: number) => {
    const vs = outline.filter((corner) => Math.abs(corner[0] - u) < 1e-12).map((corner) => corner[1]);
    return Math.max(...vs) - Math.min(...vs);
  };
  assert.ok(Math.abs(widthAt(inner, 0.48) - step) < 1e-12);
  assert.ok(Math.abs(widthAt(inner, 0.5) - (step - 2 * flare)) < 1e-12);
  // the edge gaps keep their outer side straight
  assert.ok(Math.abs(widthAt(tails.pockets[0], 0.5) - (step - flare)) < 1e-12);

  // the pin board's end: 0.14 wide (u), 0.02 thick (v) – as thick as the tails are long
  const end = { u0: 0, u1: 0.14, v0: 0, v1: 0.02 };
  const pins = jointCut({ ...settings, kind: 'pins' }, end, 0, 0)!;
  assert.equal(pins.pockets.length, 3, 'one socket per tail');
  assert.equal(pins.depth, 0.02);
  const socket = pins.pockets[0];
  const at = (outline: Outline, v: number) => {
    const us = outline.filter((corner) => Math.abs(corner[1] - v) < 1e-12).map((corner) => corner[0]);
    return Math.max(...us) - Math.min(...us);
  };
  // a tail is a segment wide at its base and two flares wider at the end – so is the socket at its two faces
  assert.ok(Math.abs(at(socket, 0.02) - step) < 1e-12, 'narrow face');
  assert.ok(Math.abs(at(socket, 0) - (step + 2 * flare)) < 1e-12, 'wide face');
  const flipped = jointCut({ ...settings, kind: 'pins', flip: true }, end, 0, 0)!;
  assert.ok(Math.abs(at(flipped.pockets[0], 0.02) - (step + 2 * flare)) < 1e-12, 'flipped: wide on the other face');
  // too steep for the segments: nothing
  assert.equal(jointCut({ ...settings, kind: 'pins', angle: 80 }, end, 0, 0), null);
});
