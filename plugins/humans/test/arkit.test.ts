import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ARKIT, arkitMorphs, withArkit } from '../src/arkit.ts';
import { unpack } from '../src/data.ts';
import { readFaceUnits } from '../src/face.ts';

const face = async () =>
  readFaceUnits(new TextDecoder().decode(await unpack(new Blob([readFileSync(new URL('../assets/face.s3dh', import.meta.url))]))));

test("ARKit's 52 shapes in Apple's order, each of units MakeHuman has, the right ones mirroring the left", async () => {
  const units = new Set((await face()).units);
  const names = Object.keys(ARKIT);
  assert.equal(names.length, 52);
  assert.deepEqual(names.slice(0, 3), ['eyeBlinkLeft', 'eyeLookDownLeft', 'eyeLookInLeft']);
  assert.deepEqual(names.slice(14, 18), ['jawForward', 'jawLeft', 'jawRight', 'jawOpen']);
  assert.equal(names[51], 'tongueOut');
  for (const [name, weights] of Object.entries(ARKIT)) {
    assert.ok(
      Object.keys(weights).every((unit) => units.has(unit)),
      name,
    );
  }
  assert.deepEqual(ARKIT.eyeLookInRight, { RightEyeturnLeft: 1 });
  assert.deepEqual(withArkit({ jawOpen: 0.5, JawDrop: 0.25, LeftBrowDown: 1 }), { JawDrop: 0.75, LeftBrowDown: 1 });
});

test('a shape moves the points on the bones it turns – the jaw opens down – and nothing else', async () => {
  const joints = [
    { name: 'head', parent: -1, head: [0, 0, 1.6] as [number, number, number] },
    { name: 'jaw', parent: 0, head: [0, -0.05, 1.65] as [number, number, number] },
  ];
  const points: [number, number, number][] = [
    [0, -0.12, 1.55],
    [0, 0, 1.75],
  ];
  const morphs = arkitMorphs(await face(), joints, points, (index) => [[index ? 0 : 1, 1]]);
  const open = morphs[Object.keys(ARKIT).indexOf('jawOpen')];
  assert.deepEqual([...open.keys()], [0]);
  assert.ok(open.get(0)![2] < -0.005, `${open.get(0)}`);
});
