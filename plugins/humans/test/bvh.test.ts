import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { eulerXYZ, jointPositions, parseBvh, poseOfFrame } from '../src/bvh.ts';

const tpose = parseBvh(readFileSync(new URL('./fixtures/tpose.bvh', import.meta.url), 'utf8'));

test("MakeHuman's T pose: the joints read, the arms lifted to the shoulders' height", () => {
  assert.equal(tpose.frames.length, 1);
  assert.ok(tpose.joints.some((joint) => joint.name === 'upperarm01.L'));
  const rest = jointPositions({ ...tpose, frames: [tpose.frames[0].map(() => 0)] }, 0);
  const posed = jointPositions(tpose, 0);
  // at rest the wrists hang below the shoulders, in the pose they are level with them, out to the sides (Z up, x left)
  assert.ok(rest.get('wrist.L')![2] < rest.get('upperarm01.L')![2] - 2);
  assert.ok(Math.abs(posed.get('wrist.L')![2] - posed.get('upperarm01.L')![2]) < 0.2);
  assert.ok(posed.get('wrist.L')![0] > 6 && posed.get('wrist.R')![0] < -6);
  // the left arm goes up with a negative turn about y, the right one with a positive one
  const pose = poseOfFrame(tpose, 0);
  assert.ok(pose['upperarm01.L'].ry < -20 && pose['upperarm01.R'].ry > 20);
});

test('angles: X, Y, Z in that order give back what made them', () => {
  const text = `HIERARCHY\nROOT a\n{\n OFFSET 0 0 0\n CHANNELS 3 Xrotation Yrotation Zrotation\n End Site\n {\n  OFFSET 0 0 1\n }\n}\nMOTION\nFrames: 1\nFrame Time: 0.04\n10 20 30\n`;
  assert.deepEqual(poseOfFrame(parseBvh(text), 0), { a: { rx: 10, ry: 20, rz: 30 } });
  assert.deepEqual(eulerXYZ([1, 0, 0, 0, 1, 0, 0, 0, 1]), { rx: 0, ry: 0, rz: 0 });
});
