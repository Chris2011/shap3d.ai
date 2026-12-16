import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lift, lowestOf, readHumanData, readHumanMap, shapeVertices, unpack } from '../src/data.ts';
import { targetWeights, valuesOf } from '../src/macro.ts';
import { bulgeOf, MUSCLES, shapeMuscles, skinOfBody, widening } from '../src/muscles.ts';
import { jointsOf, readRig } from '../src/rig.ts';

type Vec3 = [number, number, number];
const unpacked = async (name: string) => unpack(new Blob([readFileSync(new URL(`../assets/${name}`, import.meta.url))]));

const bodyOf = async (values: Record<string, number>) => {
  const body = readHumanData(await unpacked('makehuman.s3dh'));
  const helpers = readHumanData(await unpacked('helpers.s3dh'));
  const map = readHumanMap(await unpacked('map.s3dh'));
  const weights = targetWeights(valuesOf(values));
  const [positions, helped] = [shapeVertices(body, weights), shapeVertices(helpers, weights)];
  const by = -lowestOf(positions);
  lift(positions, by);
  lift(helped, by);
  const point = (from: ArrayLike<number>, k: number): Vec3 => [from[k * 3], from[k * 3 + 1], from[k * 3 + 2]];
  const where = new Map<number, Vec3>();
  map.body.forEach((old, k) => where.set(old, point(positions, k)));
  map.helpers.forEach((old, k) => where.set(old, point(helped, k)));
  const vertices = Array.from({ length: positions.length / 3 }, (_, k) => point(positions, k));
  const joints = jointsOf(readRig(new TextDecoder().decode(await unpacked('rig.s3dh'))), (index) => where.get(index));
  return {
    vertices,
    triangles: body.triangles,
    bones: new Map(joints.map(({ name, head, tail }) => [name, { head: head!, tail: tail! }])),
    height: vertices.reduce((top, vertex) => Math.max(top, vertex[2]), 0),
    strength: valuesOf(values).muscle,
  };
};

test('the distance to the skin: the nearest triangle that way, 0 where there is none', () => {
  const body = {
    vertices: [
      [1, -1, -1],
      [1, 1, -1],
      [1, 0, 2],
      [3, -1, -1],
      [3, 1, -1],
      [3, 0, 2],
    ] as Vec3[],
    triangles: [3, 4, 5, 0, 1, 2],
  };
  const toSkin = skinOfBody(body);
  assert.ok(Math.abs(toSkin([0, 0, 0], [1, 0, 0]) - 1) < 1e-9);
  assert.ok(Math.abs(toSkin([0, 0, 0], [1, 0, 0], true) - 3) < 1e-9);
  assert.equal(toSkin([0, 0, 0], [-1, 0, 0]), 0);
});

for (const [who, values] of [
  ['the average', {}],
  ['a thin child', { age: 0.2, weight: 0, muscle: 0 }],
  ['a heavy man', { gender: 1, weight: 1, muscle: 1 }],
] as [string, Record<string, number>][]) {
  test(`muscles of ${who} body: on known bones, under the skin, weights summing to 1`, async () => {
    const body = await bodyOf(values);
    const toSkin = skinOfBody(body);
    const { vertices, faces, weights, list } = shapeMuscles(body);
    assert.equal(list.length, MUSCLES.length * 2);
    assert.equal(new Set(MUSCLES.map(({ ta }) => ta)).size, MUSCLES.length, 'every name once');
    assert.ok(vertices.every((vertex) => vertex.every(Number.isFinite)));
    assert.ok(faces.every((face) => face.every((index) => index < vertices.length)));
    assert.ok(weights.every((parts) => parts.every(([bone]) => body.bones.has(bone))));
    assert.ok(weights.every((parts) => Math.abs(parts.reduce((sum, [, weight]) => sum + weight, 0) - 1) < 1e-9));
    // a point is inside when a ray from it leaves the body an odd number of times – counted hit by hit
    const hits = (from: Vec3) => {
      let [count, x] = [0, from[0]];
      for (let step = toSkin(from, [1, 0, 0]); step; step = toSkin([x, from[1], from[2]], [1, 0, 0])) {
        x += step;
        count++;
      }
      return count;
    };
    const sample = vertices.filter((_, k) => k % 23 === 0);
    const outside = sample.filter((vertex) => hits(vertex) % 2 === 0).length;
    assert.ok(outside / sample.length < 0.05, `${outside} of ${sample.length} outside`);
  });
}

test('a muscle widens as it shortens and pushes out what lies over its belly, not what moves with other bones', () => {
  const strand = {
    line: [
      [0, 0, 0.3],
      [0, 0, 0],
    ] as Vec3[],
    bones: ['upper', 'lower'],
    middles: [
      [0, 0, 0.3],
      [0, 0, 0.15],
      [0, 0, 0],
    ] as Vec3[],
    radii: [0.004, 0.02, 0.004],
  };
  const raised = (by: number) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, by, 1];
  assert.equal(
    widening(strand, () => undefined),
    0,
  );
  const shorter = widening(strand, (bone) => (bone === 'lower' ? raised(0.1) : raised(0)));
  assert.ok(Math.abs(shorter - (Math.sqrt(1.5) - 1)) < 1e-9);
  assert.ok(widening(strand, (bone) => raised(bone === 'lower' ? -0.1 : 0)) < 0);
  const offsets = bulgeOf(
    strand,
    [
      { id: 1, at: [0.03, 0, 0.15], weights: [['upper', 1]] },
      { id: 2, at: [0.03, 0, 0.15], weights: [['chest', 1]] },
      { id: 3, at: [0.5, 0, 0.15], weights: [['upper', 1]] },
    ],
    0.5,
  );
  assert.deepEqual([...offsets.keys()], [1]);
  assert.ok(offsets.get(1)![0] > 0.01 && offsets.get(1)![1] === 0);
});
