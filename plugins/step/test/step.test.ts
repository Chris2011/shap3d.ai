import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { hexOf, stepTree, triangleCount, type OcctResult } from '../src/stepMesh.ts';
import { isClosed, writeStep, type Point, type StepFace } from '../src/writeStep.ts';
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
  const empty: OcctResult = {
    success: true,
    root: { name: 'A', meshes: [], children: [{ name: 'B', meshes: [], children: [] }] },
    meshes: [],
  };
  assert.equal(stepTree(empty, 'x'), null);
});

/** a box's faces, counter-clockwise from outside, in metres */
const boxFaces = (x0: number, y0: number, z0: number, sx: number, sy: number, sz: number, color: string | null): StepFace[] => {
  const [x1, y1, z1] = [x0 + sx, y0 + sy, z0 + sz];
  const c: Point[] = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  return [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ].map((loop) => ({ outer: loop.map((index) => c[index]), holes: [], color }));
};

test('written and read back: a solid box, a plate with a hole as surfaces, their names, sizes and colours', async () => {
  const plate: StepFace = {
    outer: [
      [0, 0, 0],
      [0.2, 0, 0],
      [0.2, 0.1, 0],
      [0, 0.1, 0],
    ],
    holes: [
      [
        [0.05, 0.03, 0],
        [0.05, 0.07, 0],
        [0.09, 0.07, 0],
        [0.09, 0.03, 0],
      ],
    ],
    color: '#336699',
  };
  const box = boxFaces(0.3, 0, 0, 0.05, 0.04, 0.03, '#cc3319');
  assert.ok(isClosed(box));
  assert.ok(!isClosed([plate]));
  const { text, parts } = writeStep(
    [
      { name: 'Würfel', faces: box },
      { name: 'Platte', faces: [plate] },
    ],
    { name: 'test', application: 'Shap3D.ai', date: '2026-12-07T00:00:00' },
  );
  assert.equal(parts, 2);
  assert.ok(text.includes(String.raw`'W\X2\00FC\X0\rfel'`));
  const tree = stepTree(await read(text), 'test')!;
  const [solid, sheet] = tree.children;
  assert.equal(solid.name, 'Würfel');
  assert.equal(sheet.name, 'Platte');
  assert.equal(solid.mesh!.faces.length, 12);
  assert.deepEqual(new Set(solid.mesh!.colors), new Set(['#cc3319']));
  assert.deepEqual(new Set(sheet.mesh!.colors), new Set(['#336699']));
  const xs = solid.mesh!.vertices.map(([x]) => x);
  assert.ok(Math.abs(Math.min(...xs) - 0.3) < 1e-9 && Math.abs(Math.max(...xs) - 0.35) < 1e-9);
  // the hole stays open: the plate's triangles cover 0.02 − 0.0016 m²
  const area = sheet.mesh!.faces.reduce((sum, [a, b, c]) => {
    const [p, q, r] = [a, b, c].map((index) => sheet.mesh!.vertices[index]);
    return sum + Math.abs((q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1])) / 2;
  }, 0);
  assert.ok(Math.abs(area - 0.0184) < 1e-9);
});
