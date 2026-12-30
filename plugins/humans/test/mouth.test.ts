import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lift, lowestOf, readHumanData, readHumanMap, shapeVertices, unpack } from '../src/data.ts';
import { ageOf, targetWeights, valuesOf } from '../src/macro.ts';
import { makeMouth, mouthRefs, placeMouth, type MouthMesh } from '../src/mouth.ts';
import { readRig, weightsByVertex, weightsOfPiece } from '../src/rig.ts';

type Vec3 = [number, number, number];
const unpacked = async (name: string) => unpack(new Blob([readFileSync(new URL(`../assets/${name}`, import.meta.url))]));
const helpers = readHumanData(await unpacked('helpers.s3dh'));
const map = readHumanMap(await unpacked('map.s3dh'));
const slots = new Map(Array.from(map.helpers, (old, k) => [old, k]));
const placeIn = (positions: ArrayLike<number>) => (index: number) => {
  const from = slots.get(index)! * 3;
  return [positions[from], positions[from + 1], positions[from + 2]] as Vec3;
};
const mouth = makeMouth(placeIn(helpers.positions));
const middleOf = (points: Vec3[]) => [0, 1, 2].map((axis) => points.reduce((sum, point) => sum + point[axis], 0) / points.length);

test('teeth, gums and tongue are closed bodies with their faces outwards', () => {
  for (const [name, { vertices, faces }] of Object.entries(mouth)) {
    const edges = new Set(faces.flatMap(([a, b, c]) => [`${a},${b}`, `${b},${c}`, `${c},${a}`]));
    assert.equal(edges.size, faces.length * 3, `${name}: an edge twice in one direction`);
    for (const edge of edges) {
      assert.ok(edges.has(edge.split(',').toReversed().join(',')), `${name}: open at ${edge}`);
    }
    const volume = faces.reduce((sum, corners) => {
      const [p, q, r] = corners.map((corner) => vertices[corner]);
      return sum + (p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
    }, 0);
    assert.ok(volume > 0, name);
  }
  // 32 teeth of 50 points each
  assert.equal(mouth.teeth.vertices.length, 32 * 50);
});

test('hung on the helpers they are where they were made, and go along when the body moves, grows and changes', () => {
  const same = placeMouth(mouth.teeth, placeIn(helpers.positions));
  assert.ok(same.every((point, k) => Math.hypot(...point.map((value, axis) => value - mouth.teeth.vertices[k][axis])) < 1e-6));
  // twice as big and a metre up: so are they
  const grown = placeMouth(mouth.tongue, (index) => {
    const [x, y, z] = placeIn(helpers.positions)(index);
    return [x * 2, y * 2, z * 2 + 1];
  });
  assert.ok(grown.every((point, k) => Math.abs(point[2] - mouth.tongue.vertices[k][2] * 2 - 1) < 1e-6));
  // a child's mouth: smaller, with the teeth still in front of the tongue
  const positions = shapeVertices(helpers, targetWeights(valuesOf({ age: ageOf(6) })));
  lift(positions, -lowestOf(positions));
  const [teeth, tongue] = [mouth.teeth, mouth.tongue].map((mesh) => placeMouth(mesh, placeIn(positions)));
  const width = (points: Vec3[]) => Math.max(...points.map(([x]) => x)) - Math.min(...points.map(([x]) => x));
  assert.ok(width(teeth) < width(mouth.teeth.vertices) && width(teeth) > 0.03, `${width(teeth)}`);
  assert.ok(Math.min(...teeth.map(([, y]) => y)) < Math.min(...tongue.map(([, y]) => y)));
});

test('the upper teeth hang on the head, the lower ones on the jaw, the tongue on its own bones', async () => {
  const rig = readRig(new TextDecoder().decode(await unpacked('rig.s3dh')));
  const names = rig.bones.map(([name]) => name);
  const byVertex = weightsByVertex(rig, names);
  const indexOf = new Map(names.map((name, index) => [name, index]));
  const boneOf = (mesh: MouthMesh, index: number) => {
    const weights = weightsOfPiece({ refs: mouthRefs(mesh) }, index, byVertex, indexOf);
    assert.ok(Math.abs(weights.reduce((sum, [, weight]) => sum + weight, 0) - 1) < 1e-6);
    return names[weights.toSorted((a, b) => b[1] - a[1])[0][0]];
  };
  const { teeth, tongue } = mouth;
  const bones = teeth.vertices.map((_, index) => boneOf(teeth, index));
  assert.ok(bones.slice(0, 800).every((bone) => bone === 'head') && bones.slice(800).every((bone) => bone === 'jaw'));
  assert.ok(middleOf(teeth.vertices.slice(0, 800))[2] > middleOf(teeth.vertices.slice(800))[2]);
  assert.ok(tongue.vertices.every((_, index) => boneOf(tongue, index).startsWith('tongue')));
});
