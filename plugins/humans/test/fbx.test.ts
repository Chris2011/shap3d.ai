import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { eulerOf } from '../../../src/engine/fbxFile.ts';
import { writeFbx } from '../src/fbx.ts';
import type { GlbFigure } from '../src/glb.ts';

type Vec3 = [number, number, number];
const turn = (angle: number, about: Vec3, head: Vec3) =>
  new THREE.Matrix4()
    .makeTranslation(...head)
    .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...about).normalize(), angle))
    .multiply(new THREE.Matrix4().makeTranslation(-head[0], -head[1], -head[2]));

/** an arm of two bones along z, a triangle at its tip and, as a second piece in another material, one hanging loose */
const figure = (motion?: GlbFigure['motion']): GlbFigure => ({
  name: 'Arm',
  joints: [
    { name: 'upper', parent: -1, head: [0, 0, 0] },
    { name: 'lower', parent: 0, head: [0, 0, 1] },
  ],
  pieces: [
    {
      vertices: [
        [0, 0, 2],
        [0.1, 0, 2],
        [0, 0.2, 2],
      ],
      faces: [[0, 1, 2]],
      faceUvs: [[0, 0, 1, 0, 0, 0.25]],
      material: { name: 'Skin', color: '#ff8000', opacity: 1 },
      weights: () => [[1, 1]],
      morphs: [new Map([[0, [0.1, 0, 0]]])],
    },
    {
      vertices: [
        [0, 0, 0.5],
        [1, 0, 0.5],
        [1, 1, 0.5],
        [0, 1, 0.5],
      ],
      faces: [[0, 1, 2, 3]],
      faceUvs: [null],
      material: { name: 'Glass', color: '#0000ff', opacity: 0.25 },
      weights: () => [],
    },
  ],
  motion,
  morphNames: ['jawOpen', 'still'],
});
const load = (bytes: Uint8Array<ArrayBuffer>) => {
  const scene = new FBXLoader().parse(bytes.buffer, '');
  return { scene, mesh: scene.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh };
};
/** the app's point (metres, z up) in the file (centimetres, y up) */
const inFile = ({ x, y, z }: THREE.Vector3) => new THREE.Vector3(x * 100, z * 100, -y * 100);

test('an FBX reader gets skeleton, skin and motion: the tip ends where the bones put it, in every frame', () => {
  // the lower bone goes on turning past half a circle and through the place where y stands at a right angle
  const poses = Array.from({ length: 25 }, (_, k) => [
    turn(-0.7, [1, 0.3, 0], [0, 0, 0]),
    turn((k * Math.PI) / 12, [0, 0.01, 1], [0, 0, 1]),
  ]);
  const frames = [[new THREE.Matrix4(), new THREE.Matrix4()], ...poses].map((frame) => frame.map(({ elements }) => elements));
  const { scene, mesh } = load(writeFbx(figure({ fps: 10, frames })));
  assert.deepEqual(
    mesh.skeleton.bones.map(({ name }) => name),
    ['upper', 'lower'],
  );
  const tip = () => {
    scene.updateMatrixWorld(true);
    return mesh.getVertexPosition(1, new THREE.Vector3());
  };
  assert.ok(tip().distanceTo(new THREE.Vector3(10, 200, 0)) < 1e-3, `${tip().toArray()}`);
  assert.equal(scene.animations.length, 1);
  assert.ok(Math.abs(scene.animations[0].duration - 2.5) < 1e-6);
  const mixer = new THREE.AnimationMixer(scene);
  mixer.clipAction(scene.animations[0]).play();
  poses.slice(0, -1).forEach(([upper, lower], k) => {
    mixer.setTime((k + 1) / 10);
    const expected = inFile(new THREE.Vector3(0.1, 0, 2).applyMatrix4(upper.clone().multiply(lower)));
    assert.ok(tip().distanceTo(expected) < 1e-2, `frame ${k + 1}: ${tip().toArray()} – ${expected.toArray()}`);
  });
});

test('materials by face, uvs upwards, what hangs on no bone goes with the first; no motion, no animation', () => {
  const still = [0, 1].map(() => [0, 1].map(() => new THREE.Matrix4().elements));
  for (const motion of [undefined, { fps: 24, frames: still }]) {
    const { scene, mesh } = load(writeFbx(figure(motion)));
    assert.equal(scene.animations.length, 0);
    const [skin, glass] = mesh.material as unknown as THREE.MeshPhongMaterial[];
    assert.deepEqual([skin.name, skin.color.getHexString(), skin.opacity], ['Skin', 'ff8000', 1]);
    assert.deepEqual([glass.name, glass.color.getHexString(), glass.opacity], ['Glass', '0000ff', 0.25]);
    assert.deepEqual(
      mesh.geometry.groups.map(({ count, materialIndex }) => [count, materialIndex]),
      [
        [3, 0],
        [6, 1],
      ],
    );
    const { uv, skinIndex, skinWeight, normal } = mesh.geometry.attributes;
    assert.deepEqual([uv.getX(2), uv.getY(2)], [0, 0.25]);
    assert.deepEqual([skinIndex.getX(3), skinWeight.getX(3)], [0, 1]);
    assert.deepEqual([skinIndex.getX(0), skinWeight.getX(0)], [1, 1]);
    assert.ok(Math.abs(normal.getY(0) - 1) < 1e-6);
  }
});

test('blend shapes: named, all 0, and a vertex moves by its offset at full weight', () => {
  const { scene, mesh } = load(writeFbx(figure()));
  assert.deepEqual(Object.keys(mesh.morphTargetDictionary!), ['jawOpen', 'still']);
  assert.deepEqual(mesh.morphTargetInfluences, [0, 0]);
  scene.updateMatrixWorld(true);
  mesh.morphTargetInfluences![0] = 1;
  assert.ok(mesh.getVertexPosition(0, new THREE.Vector3()).distanceTo(new THREE.Vector3(10, 200, 0)) < 1e-3);
});

test('the turns about x, y and z make the quaternion again – where y stands at a right angle too', () => {
  const turns = [
    [0.4, -0.9, 2.8],
    [-3, 1.2, 0.1],
    [0.7, Math.PI / 2, 0.3],
    [-1.1, -Math.PI / 2, 0.6],
  ];
  for (const [x, y, z] of turns) {
    const expected = new THREE.Quaternion().setFromEuler(new THREE.Euler(x, y, z, 'ZYX'));
    const [a, b, c] = eulerOf(expected.toArray()).map((angle) => (angle * Math.PI) / 180);
    const read = new THREE.Quaternion().setFromEuler(new THREE.Euler(a, b, c, 'ZYX'));
    assert.ok(Math.abs(Math.abs(expected.dot(read)) - 1) < 1e-6, `${[x, y, z]}`);
  }
});
