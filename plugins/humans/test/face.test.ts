import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fromRotationVector, rotationVector } from '../src/bvh.ts';
import { unpack } from '../src/data.ts';
import { expressionPose, faceBones, parseMhpose, readFaceUnits } from '../src/face.ts';

const face = async () =>
  readFaceUnits(new TextDecoder().decode(await unpack(new Blob([readFileSync(new URL('../assets/face.s3dh', import.meta.url))]))));

test("MakeHuman's 59 face units, each turning bones of the face", async () => {
  const units = await face();
  assert.equal(units.units.length, 59);
  assert.ok(units.units.includes('JawDrop') && units.units.includes('LeftBrowDown'));
  assert.ok(units.poses.every((pose) => Object.keys(pose).length > 0));
  assert.ok(faceBones(units).includes('jaw'));
});

test('expressions: the jaw drops with JawDrop, half as far at half the weight; nothing at rest', async () => {
  const units = await face();
  const full = expressionPose(units, { JawDrop: 1 });
  const half = expressionPose(units, { JawDrop: 0.5 });
  const angle = (turn: { rx: number; ry: number; rz: number }) => Math.hypot(turn.rx, turn.ry, turn.rz);
  assert.ok(angle(full.jaw) > 5);
  assert.ok(Math.abs(angle(half.jaw) - angle(full.jaw) / 2) < 0.5);
  assert.deepEqual(expressionPose(units, {}), {});
  const read = parseMhpose('{"name": "joy", "unit_poses": {"JawDrop": 0.3, "Unknown": 1}}', units);
  assert.deepEqual(read, { name: 'joy', weights: { JawDrop: 0.3 } });
});

test('rotation vectors go to matrices and back', () => {
  const vector: [number, number, number] = [0.3, -0.2, 0.5];
  rotationVector(fromRotationVector(vector)).forEach((value, k) => assert.ok(Math.abs(value - vector[k]) < 1e-9));
});
