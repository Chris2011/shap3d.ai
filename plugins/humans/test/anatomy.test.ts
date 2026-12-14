import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { unpack } from '../src/data.ts';
import { rotationOf } from '../../animation/src/joint.ts';
import { ANATOMY_BONES, ANATOMY_JOINTS, anatomyLimits, boneAxes, humanAnatomy } from '../src/anatomy.ts';
import { readRig } from '../src/rig.ts';

const rigBones = async () => {
  const packed = readFileSync(new URL('../assets/rig.s3dh', import.meta.url));
  return new Set(readRig(new TextDecoder().decode(await unpack(new Blob([packed])))).bones.map(([name]) => name));
};

test('206 bones of a grown-up, counted by region', () => {
  assert.equal(ANATOMY_BONES.length, 206);
  const count = (region: string) => ANATOMY_BONES.filter((bone) => bone.region === region).length;
  assert.deepEqual(
    ['skull', 'ear', 'hyoid', 'spine', 'thorax', 'shoulder', 'arm', 'hand', 'pelvis', 'leg', 'foot'].map(count),
    [22, 6, 1, 26, 25, 4, 6, 54, 2, 8, 52],
  );
  assert.equal(new Set(ANATOMY_BONES.map((bone) => bone.ta)).size, 206, 'every Latin name once');
});

test('every bone and joint moves with a bone of the skeleton; the ranges hold their rest', async () => {
  const names = await rigBones();
  for (const bone of ANATOMY_BONES) {
    assert.ok(names.has(bone.follows), `${bone.ta} → ${bone.follows}`);
  }
  for (const joint of ANATOMY_JOINTS.filter((entry) => entry.carrier)) {
    assert.ok(names.has(joint.carrier!), `${joint.ta} → ${joint.carrier}`);
  }
  for (const [bone, { limits }] of anatomyLimits()) {
    for (const [axis, [low, high]] of Object.entries(limits)) {
      assert.ok(low <= 0 && high >= 0 && low <= high, `${bone} ${axis}`);
    }
  }
  // a knee bends one way, the right hip mirrors the left
  assert.deepEqual(anatomyLimits().get('lowerleg01.L')!.limits.rx, [0, 140]);
  assert.deepEqual(anatomyLimits().get('upperleg01.R')!.limits.ry, [-30, 45]);
});

test('an arm hanging 45° out: its axes turned along it, the shoulder’s sideways range counted from straight down', () => {
  const left = boneAxes([0.2, 0, 1.4], [0.4, 0, 1.2], anatomyLimits().get('upperarm01.L')!);
  assert.deepEqual(left.axes, [-90, 0, -45]);
  assert.deepEqual(left.limits.rz, [-135, 75]);
  const right = boneAxes([-0.2, 0, 1.4], [-0.4, 0, 1.2], anatomyLimits().get('upperarm01.R')!);
  assert.deepEqual(right.axes, [-90, 0, 45]);
  assert.deepEqual(right.limits.rz, [-75, 135]);
  // a forearm reaching forward too: its own y lies along it, its z back
  const forearm = boneAxes([0.4, 0, 1.2], [0.5, -0.3, 1.0], anatomyLimits().get('lowerarm02.L')!);
  const frame = rotationOf(...forearm.axes);
  const along = [0.1, -0.3, -0.2].map((value) => value / Math.hypot(0.1, 0.3, 0.2));
  assert.ok(
    [0, 1, 2].every((i) => Math.abs(frame[i][1] - along[i]) < 1e-3),
    JSON.stringify(forearm.axes),
  );
  assert.ok(frame[1][2] > 0, 'z points back');
  // an elbow bent 40° forward at rest may straighten again: its range counts from in line with the upper arm
  const bent = boneAxes(
    [0, 0, 1],
    [0, -Math.sin((40 * Math.PI) / 180), 1 - Math.cos((40 * Math.PI) / 180)],
    anatomyLimits().get('lowerarm01.L')!,
    [0, 0, -1],
  );
  assert.deepEqual(bent.limits.rx, [-110, 40]);
  // an elbow counts from its rest: only the axes turn
  const elbow = boneAxes([0.4, 0, 1.2], [0.6, 0, 1], anatomyLimits().get('lowerarm01.L')!);
  assert.deepEqual(elbow.limits, anatomyLimits().get('lowerarm01.L')!.limits);
});

test('s3d.humanAnatomy by region: the leg has its 8 bones and the joints its bones turn in', () => {
  const { bones, joints } = humanAnatomy(null, 'leg');
  assert.equal(bones.length, 8);
  assert.deepEqual(joints.map((entry) => entry.english).sort(), [
    'hip joint, left',
    'hip joint, right',
    'knee joint, left',
    'knee joint, right',
    'tibiofibular joint, left',
    'tibiofibular joint, right',
  ]);
  assert.equal(humanAnatomy(null).bones.length, 206);
});
