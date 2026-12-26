import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blendTracks, headingTurn, onwardBy, travels, turnedTracks } from '../src/blend.ts';
import { evaluate } from '../src/curves.ts';
import type { Track, Tracks } from '../src/data.ts';
import { rotationOf, transpose as transposed } from '../src/joint.ts';

const line = (...keys: [number, number][]): Track => ({ keys: keys.map(([frame, value]) => ({ frame, value, interp: 'linear' })) });
const RANGE = { start: 1, fromEnd: 21, toEnd: 31, frames: 10 };

test('a motion goes over into another: the first as it was, both mixed, the second behind it', () => {
  const from: Tracks = { x: line([1, 0], [21, 20]), z: line([1, 5], [21, 5]) };
  const to: Tracks = { x: line([1, 100], [31, 130]) };
  const { x, z } = blendTracks(from, to, () => 1, RANGE);
  const at = (frame: number) => Math.round(evaluate(x!, frame) * 1e3) / 1e3;
  // 21 + 31 − 1 frames less the 10 in which both play
  assert.deepEqual([x!.keys[0].frame, x!.keys.at(-1)!.frame], [1, 41]);
  assert.deepEqual([at(1), at(6), at(11)], [0, 5, 10]);
  assert.equal(at(16), (15 + 105) / 2, 'half of each in the middle');
  assert.deepEqual([at(21), at(31), at(41)], [110, 120, 130]);
  // only the first has it: it goes to its rest
  assert.deepEqual([evaluate(z!, 11), evaluate(z!, 21), evaluate(z!, 41)], [5, 1, 1]);
});

test('turns are mixed the short way round and no channel jumps', () => {
  const from: Tracks = { rz: line([1, 170], [21, 170]) };
  const to: Tracks = { rz: line([1, -170], [31, -170]) };
  const { rx, rz } = blendTracks(from, to, () => 0, RANGE);
  assert.ok(Math.abs(evaluate(rz!, 16) - 180) < 1e-3, `rz ${evaluate(rz!, 16)}`);
  assert.ok(Math.abs(evaluate(rz!, 41) - 190) < 1e-3 && Math.abs(evaluate(rx!, 16)) < 1e-3);
  // about two axes, and half a turn: a turn all the way, that ends where the second one is
  for (const [a, b] of [
    [
      [90, 0, 0],
      [0, 90, 0],
    ],
    [
      [0, 0, 0],
      [180, 0, 0],
    ],
    [
      [0, 0, 0],
      [180, 90, 0],
    ],
  ]) {
    const still = (angles: number[]): Tracks => ({ rx: line([1, angles[0]]), ry: line([1, angles[1]]), rz: line([1, angles[2]]) });
    const mixed = blendTracks(still(a), still(b), () => 0, RANGE);
    const turn = (frame: number) =>
      rotationOf(...(['rx', 'ry', 'rz'].map((name) => evaluate(mixed[name]!, frame)) as [number, number, number]));
    const step = (one: number[][], other: number[][]) => {
      const trace = one.flat().reduce((sum, part, k) => sum + part * other.flat()[k], 0);
      return (Math.acos(Math.max(-1, Math.min(1, (trace - 1) / 2))) * 180) / Math.PI;
    };
    for (let frame = 2; frame <= 41; frame++) {
      assert.ok(step(turn(frame - 1), turn(frame)) < 30, `${a} to ${b}: frame ${frame}`);
    }
    assert.ok(step(turn(41), rotationOf(...(b as [number, number, number]))) < 0.1, `${a} to ${b} arrives`);
  }
});

test('visibility switches in the middle; a motion shorter than the frames asked for is mixed as long as it is', () => {
  const { visible } = blendTracks({}, { visible: { keys: [{ frame: 1, value: 0, interp: 'constant' }] } }, () => 1, RANGE);
  assert.deepEqual(visible!.keys, [
    { frame: 1, value: 1, interp: 'constant' },
    { frame: 16, value: 0, interp: 'constant' },
  ]);
  const { x } = blendTracks({ x: line([1, 0], [5, 0]) }, { x: line([1, 4], [21, 4]) }, () => 0, {
    start: 1,
    fromEnd: 5,
    toEnd: 21,
    frames: 50,
  });
  assert.deepEqual([x!.keys[0].value, evaluate(x!, 5), x!.keys.at(-1)!.frame], [0, 4, 21]);
});

test('a motion that gets somewhere goes on from there, one on the spot stays', () => {
  const walk: Tracks = { x: line([1, 0], [21, 20]) };
  const run: Tracks = { x: line([1, 0], [31, 60]) };
  const onward = (from: Tracks, to: Tracks, range = RANGE) =>
    blendTracks(
      from,
      to,
      () => 0,
      range,
      onwardBy(from, to, () => 0, range),
    ).x!;
  const x = onward(walk, run);
  assert.deepEqual([evaluate(x, 1), evaluate(x, 11)], [0, 10]);
  for (let frame = 2; frame <= 41; frame++) {
    const step = evaluate(x, frame) - evaluate(x, frame - 1);
    assert.ok(step > 0.99 && step < 2.01, `between both speeds: ${step} at frame ${frame}`);
  }
  assert.ok(Math.abs(evaluate(x, 41) - evaluate(x, 21) - 40) < 1e-6, 'then the second one as it is');
  // to a halt: it stays where the walk has brought it and does not slide back, with or without keys of its own
  for (const still of [{}, { x: line([1, 7], [31, 7]) }]) {
    const halt = onward(walk, still);
    for (let frame = 2; frame <= 41; frame++) {
      assert.ok(evaluate(halt, frame) >= evaluate(halt, frame - 1) - 1e-9, `back at frame ${frame}`);
    }
    assert.ok(evaluate(halt, 41) > 12 && evaluate(halt, 41) < 20);
  }
  const cut = onward(walk, run, { ...RANGE, frames: 0 });
  assert.deepEqual(
    [21, 22, 51].map((frame) => Math.round(evaluate(cut, frame) * 1e3) / 1e3),
    [20, 22, 80],
  );
  const sway: Tracks = { x: line([1, 0], [6, 1], [16, -1], [21, 0]) };
  assert.ok(travels(walk, 1, 21, () => 0) && !travels(sway, 1, 21, () => 0));
});

test('a figure that has turned goes on the way it faces', () => {
  const none = () => 0;
  // it walks along x, its front, while it turns to the left, the second motion runs along x
  const from: Tracks = { x: line([1, 0], [21, 20]), rz: line([1, 0], [16, 90]) };
  const run: Tracks = { x: line([1, 0], [31, 60]), z: line([1, 1], [31, 1]) };
  const upright = rotationOf(0, 0, 0);
  const turn = headingTurn(from, run, none, RANGE, upright)!;
  const second = turnedTracks(run, turn, none, 1, 31);
  const { x, y, z, rz } = blendTracks(from, second, none, RANGE, onwardBy(from, second, none, RANGE));
  const steps = [30, 41].map((frame) => [x, y, z, rz].map((track) => evaluate(track!, frame)));
  assert.ok(Math.abs(steps[1][0] - steps[0][0]) < 1e-3 && Math.abs(steps[1][1] - steps[0][1] - 22) < 1e-3, `runs along y: ${steps}`);
  assert.ok(Math.abs(steps[1][3] - 90) < 0.02, 'and faces there');
  // in a parent that has y up: the turn is about its y
  const lying = rotationOf(90, 0, 0);
  const [, up] = transposed(headingTurn({ ry: line([1, 0], [21, 90]) }, {}, none, RANGE, lying)!);
  assert.ok(Math.hypot(up[0], up[1] - 1, up[2]) < 1e-9, `its y stays: ${up}`);
  // swaying hips have not turned, and what rolls has no front
  assert.equal(headingTurn({ rz: line([1, 0], [21, 12]) }, {}, none, RANGE, upright), null);
  assert.equal(headingTurn({ rx: line([1, 0], [21, 170]) }, {}, none, RANGE, upright), null);
});
