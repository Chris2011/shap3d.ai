import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHumanData, unpack } from '../src/data.ts';
import { growHair, headOf, keepHair } from '../src/hair.ts';
import { hairChains, swing, times, type HairJoint } from '../src/hairRig.ts';
import { weightsOfPiece } from '../src/rig.ts';

type Vec3 = [number, number, number];
const body = readHumanData(await unpack(new Blob([readFileSync(new URL('../assets/makehuman.s3dh', import.meta.url))])));
const skin = Array.from({ length: body.positions.length / 3 }, (_, k): Vec3 => [
  body.positions[k * 3],
  body.positions[k * 3 + 1],
  body.positions[k * 3 + 2],
]);
const chainsOf = (given: Parameters<typeof keepHair>[0]) => {
  const grown = growHair(keepHair(given)!, body.positions, body.triangles, skin);
  assert.equal(grown.hangs.length, grown.vertices.length);
  return { grown, ...hairChains(grown, headOf(body.positions, skin)) };
};

test('what hangs long gets bones, parents first, with weights up to 1; short hair gets none', () => {
  for (const [given, parts] of [
    [{ style: 'ponytail' }, ['ponytail']],
    [{ style: 'long' }, ['hairback', 'hairside']],
    [{ beard: 'full', beardLength: 0.15 }, ['beard']],
  ] as const) {
    const { joints, weights } = chainsOf(given);
    assert.deepEqual([...new Set(joints.map(({ name }) => name.replace(/\d.*/, '')))], parts);
    const seen = new Set(['head', 'jaw']);
    for (const { name, parent, head, tail } of joints) {
      assert.ok(seen.has(parent), `${name} after ${parent}`);
      seen.add(name);
      assert.ok(Math.hypot(...head.map((value, k) => value - tail[k])) > 0.02, name);
    }
    assert.ok(weights.size > 500);
    for (const list of weights.values()) {
      const sum = list.reduce((all, [, weight]) => all + weight, 0);
      assert.ok(sum > 0 && sum < 1 + 1e-9);
      assert.ok(list.every(([name]) => seen.has(name)));
    }
  }
  for (const given of [{ style: 'short' }, { style: 'buzz' }, { beard: 'full' }]) {
    assert.equal(chainsOf(given).joints.length, 0);
  }
});

test('what the hair bones do not hold stays with the bones under its root', () => {
  const indexOf = new Map([
    ['head', 0],
    ['ponytail01', 1],
  ]);
  const byVertex = new Map<number, [number, number][]>([[7, [[0, 1]]]]);
  const piece = {
    refs: (): [number, number][] => [[7, 1]],
    bones: (index: number): [string, number][] => (index ? [['ponytail01', 0.25]] : []),
  };
  assert.deepEqual(weightsOfPiece(piece, 0, byVertex, indexOf), [[0, 1]]);
  assert.deepEqual(weightsOfPiece(piece, 1, byVertex, indexOf), [
    [0, 0.75],
    [1, 0.25],
  ]);
  // a human built before there were hair bones
  assert.deepEqual(weightsOfPiece(piece, 1, byVertex, new Map([['head', 0]])), [[0, 1]]);
});

const UNIT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const aroundX = (angle: number) => [
  1,
  0,
  0,
  0,
  0,
  Math.cos(angle),
  Math.sin(angle),
  0,
  0,
  -Math.sin(angle),
  Math.cos(angle),
  0,
  0,
  0,
  0,
  1,
];
const tail: HairJoint[] = [
  { name: 'a', parent: 'head', head: [0, 0.1, 1], tail: [0, 0.15, 0.9] },
  { name: 'b', parent: 'a', head: [0, 0.15, 0.9], tail: [0, 0.15, 0.8] },
];
const most = (turns: Record<string, { rx: number; ry: number; rz: number }>) =>
  Math.max(...Object.values(turns).flatMap(({ rx, ry, rz }) => [rx, ry, rz].map(Math.abs)));

test('swinging: still while the head is still, behind a move, quiet again after it', () => {
  assert.ok(swing(tail, () => UNIT, 10, 24).every((turns) => most(turns) < 1e-6));
  // half a metre to the side within half a second, then standing
  const slide = (frame: number) => [...UNIT.slice(0, 12), Math.min(0.5, (frame / 12) * 0.5), 0, 0, 1];
  const turns = swing(tail, slide, 120, 24);
  // it trails: the tail's end stays behind towards −x, a turn about y
  assert.ok(turns[4].a.ry > 3, `${turns[4].a.ry}`);
  assert.ok(Math.min(...turns.slice(12, 30).map((turn) => turn.a.ry)) < -1);
  assert.ok(most(turns[119]) < 0.5, `${most(turns[119])}`);
  // stiff hair moves less
  const largest = (softness: number) => Math.max(...swing(tail, slide, 40, 24, { softness }).map(most));
  assert.ok(largest(0) < largest(1));
  // torn to and fro it does not fold
  const torn = (frame: number) => [...UNIT.slice(0, 12), frame % 4 < 2 ? 0 : 1, 0, 0, 1];
  assert.ok(swing(tail, torn, 60, 24, { softness: 1 }).every((turn) => most(turn) < 51));
});

test('a tilted head: the hair hangs down more than it tilts; body parts stay outside', () => {
  const tilt = (frame: number) => aroundX(Math.min(1, frame / 24));
  const end = (frames: Record<string, { rx: number }>[]) => frames[frames.length - 1].a.rx + frames[frames.length - 1].b.rx;
  const free = end(swing(tail, tilt, 120, 24));
  assert.ok(free < -5, `${free}`);
  // a wall in its way, carried by a bone that stays
  const wall = { bone: 'neck', from: [-1, -0.7, 0.5] as Vec3, to: [1, -0.7, 0.5] as Vec3, radius: 0.1 };
  const moved = (frame: number, bone: string) => (bone === 'neck' ? UNIT : tilt(frame));
  const turns = swing(tail, moved, 120, 24, { capsules: [wall] });
  assert.ok(turns.every((turn) => Number.isFinite(most(turn))));
  assert.ok(end(turns) > free + 5, `${end(turns)} with a wall, ${free} without`);
  assert.deepEqual(times(UNIT, aroundX(1)), aroundX(1));
});
