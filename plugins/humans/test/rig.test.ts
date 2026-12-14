import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHumanData, readHumanMap, unpack } from '../src/data.ts';
import { blendWeights, jointsOf, readRig, sideOf, weightsByVertex } from '../src/rig.ts';

const unpacked = async (name: string) => unpack(new Blob([readFileSync(new URL(`../assets/${name}`, import.meta.url))]));

test('the default skeleton: 163 bones, parents first, every joint on a vertex the plugin keeps', async () => {
  const rig = readRig(new TextDecoder().decode(await unpacked('rig.s3dh')));
  assert.equal(rig.bones.length, 163);
  const seen = new Set<string>();
  for (const [name, parent] of rig.bones) {
    assert.ok(!parent || seen.has(parent), `${name} before ${parent}`);
    seen.add(name);
  }
  const body = readHumanData(await unpacked('makehuman.s3dh'));
  const helpers = readHumanData(await unpacked('helpers.s3dh'));
  const map = readHumanMap(await unpacked('map.s3dh'));
  const where = new Map<number, [number, number, number]>();
  map.body.forEach((old, k) => where.set(old, [body.positions[k * 3], body.positions[k * 3 + 1], body.positions[k * 3 + 2]]));
  map.helpers.forEach((old, k) => where.set(old, [helpers.positions[k * 3], helpers.positions[k * 3 + 1], helpers.positions[k * 3 + 2]]));
  const joints = jointsOf(rig, (index) => where.get(index));
  assert.ok(joints.every((joint) => joint.head && joint.tail));
  // the left upper arm lies on the figure's left (+x), the head above the pelvis
  const named = new Map(joints.map((joint) => [joint.name, joint]));
  assert.ok(named.get('upperarm01.L')!.head![0] > 0.1);
  assert.ok(named.get('head')!.head![2] > named.get('root')!.head![2]);
});

test('weights: mixed by the shares, the strongest four, summing to 1', () => {
  const rig = { bones: [], weights: { a: [1, 1, 2, 0.5], b: [2, 0.5], c: [3, 1] } };
  const byVertex = weightsByVertex(rig, ['a', 'b', 'c']);
  assert.deepEqual(byVertex.get(2), [
    [0, 0.5],
    [1, 0.5],
  ]);
  assert.deepEqual(blendWeights([[1, 1]], byVertex), [[0, 1]]);
  const mixed = blendWeights(
    [
      [1, 0.5],
      [3, 0.5],
    ],
    byVertex,
  );
  assert.deepEqual(mixed.map(([bone]) => bone).sort(), [0, 2]);
  assert.ok(Math.abs(mixed.reduce((sum, [, weight]) => sum + weight, 0) - 1) < 1e-9);
  assert.deepEqual(blendWeights([[9, 1]], byVertex), []);
  assert.deepEqual(sideOf('upperarm01.L'), { side: 'L', mirror: 'upperarm01.R' });
  assert.deepEqual(sideOf('spine01'), {});
});
