import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { hexOf, stepTree, triangleCount, type OcctResult } from '../src/stepMesh.ts';
import { stepText } from './stepFixture.ts';

const require = createRequire(import.meta.url);
const read = async (text: string): Promise<OcctResult> => {
  const occt = await require('occt-import-js')();
  return occt.ReadStepFile(new TextEncoder().encode(text), { linearUnit: 'meter' });
};

test('a STEP file of two parts: a tree with their names, triangles in metres and their colours', async () => {
  const result = await read(
    stepText([
      { name: 'Plate', at: [0, 0, 0], size: [100, 60, 10], color: [0.8, 0.2, 0.1] },
      { name: 'Block', at: [20, 20, 10], size: [30, 20, 40], color: [0.1, 0.4, 0.9] },
    ]),
  );
  assert.ok(result.success);
  const tree = stepTree(result, 'boxes')!;
  assert.equal(tree.name, 'boxes');
  assert.equal(tree.mesh, null);
  assert.deepEqual(
    tree.children.map((child) => child.name),
    ['Plate', 'Block'],
  );
  const [plate, block] = tree.children;
  assert.equal(triangleCount(tree), 24);
  assert.deepEqual(new Set(plate.mesh!.colors), new Set(['#cc3319']));
  assert.deepEqual(new Set(block.mesh!.colors), new Set(['#1966e5']));
  const top = Math.max(...block.mesh!.vertices.map(([, , z]) => z));
  assert.ok(Math.abs(top - 0.05) < 1e-9);
  assert.ok(plate.mesh!.faces.every((face) => face.every((index) => plate.mesh!.vertices[index])));
});

test('colours: linear channels back to sRGB; empty nodes left out', () => {
  assert.equal(hexOf([0, 0.21586, 1]), '#0080ff');
  const empty: OcctResult = { success: true, root: { name: 'A', meshes: [], children: [{ name: 'B', meshes: [], children: [] }] }, meshes: [] };
  assert.equal(stepTree(empty, 'x'), null);
});
