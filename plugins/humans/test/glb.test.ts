import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { quaternionOf, writeGlb, type GlbFigure } from '../src/glb.ts';

type Vec3 = [number, number, number];
const turn = (angle: number, about: Vec3, head: Vec3) =>
  new THREE.Matrix4()
    .makeTranslation(...head)
    .multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...about).normalize(), angle))
    .multiply(new THREE.Matrix4().makeTranslation(-head[0], -head[1], -head[2]));

/** an arm of two bones along z with a triangle at its tip */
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
        [0, 0, 0.5],
      ],
      faces: [
        [0, 1, 2],
        [0, 1, 3],
      ],
      faceUvs: [[0, 0, 1, 0, 0, 1], null],
      material: { name: 'Skin', color: '#ff8000', opacity: 1 },
      weights: (index) => (index < 3 ? [[1, 1]] : []),
    },
  ],
  motion,
});
const load = async (bytes: Uint8Array<ArrayBuffer>) => {
  const { scene, animations } = await new GLTFLoader().parseAsync(bytes.buffer, '');
  return { scene, animations, mesh: scene.getObjectByProperty('isSkinnedMesh', true) as THREE.SkinnedMesh };
};

test('a glTF reader gets skeleton, skin and motion: the tip ends where the bones put it', async () => {
  const rest = [new THREE.Matrix4(), new THREE.Matrix4()];
  const posed = [turn(-0.7, [1, 0.3, 0], [0, 0, 0]), turn(1.2, [0.2, 1, 0.4], [0, 0, 1])];
  const frames = [rest, posed].map((frame) => frame.map(({ elements }) => elements));
  const { scene, animations, mesh } = await load(writeGlb(figure({ fps: 10, frames })));
  assert.deepEqual(
    mesh.skeleton.bones.map(({ name }) => name),
    ['upper', 'lower'],
  );
  const tip = () => {
    scene.updateMatrixWorld(true);
    return mesh.getVertexPosition(0, new THREE.Vector3());
  };
  // z up becomes y up
  assert.ok(tip().distanceTo(new THREE.Vector3(0, 2, 0)) < 1e-5);
  assert.equal(animations.length, 1);
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(animations[0]).setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  mixer.update(0.1);
  const { x, y, z } = new THREE.Vector3(0, 0, 2).applyMatrix4(posed[0].clone().multiply(posed[1]));
  assert.ok(tip().distanceTo(new THREE.Vector3(x, z, -y)) < 1e-5, `${tip().toArray()}`);
});

test('without motion there is no animation, and what hangs on no bone goes with the first', async () => {
  const still = [0, 1].map(() => [0, 1].map(() => new THREE.Matrix4().elements));
  for (const motion of [undefined, { fps: 24, frames: still }]) {
    const { animations, mesh } = await load(writeGlb(figure(motion)));
    assert.equal(animations.length, 0);
    const { skinIndex, skinWeight, position } = mesh.geometry.attributes;
    const loose = Array.from({ length: position.count }, (_, k) => k).find((k) => Math.abs(position.getY(k) - 0.5) < 1e-6)!;
    assert.deepEqual([skinIndex.getX(loose), skinWeight.getX(loose)], [0, 1]);
  }
});

test('turns of nearly half a circle about every axis keep their quaternion', () => {
  const axes: Vec3[] = [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
    [1, 2, 3],
  ];
  for (const about of axes) {
    const expected = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(about[0], about[2], -about[1]).normalize(), 3.1);
    const read = new THREE.Quaternion(...quaternionOf(turn(3.1, about, [0, 0, 0]).elements));
    assert.ok(Math.abs(Math.abs(expected.dot(read)) - 1) < 1e-9, `${about}`);
  }
});

test('morph targets: named, all 0, and a vertex moves by its offset at full weight', async () => {
  const arm = figure();
  arm.morphNames = ['jawOpen', 'still'];
  arm.pieces[0].morphs = [new Map([[0, [0.1, 0, 0]]])];
  const { mesh } = await load(writeGlb(arm));
  assert.deepEqual(Object.keys(mesh.morphTargetDictionary!), ['jawOpen', 'still']);
  assert.deepEqual(mesh.morphTargetInfluences, [0, 0]);
  const first = Array.from({ length: mesh.geometry.attributes.position.count }, (_, k) => k).find(
    (k) => Math.abs(mesh.geometry.attributes.position.getY(k) - 2) < 1e-6 && Math.abs(mesh.geometry.attributes.position.getX(k)) < 1e-6,
  )!;
  mesh.updateMatrixWorld(true);
  mesh.morphTargetInfluences![0] = 1;
  assert.ok(mesh.getVertexPosition(first, new THREE.Vector3()).distanceTo(new THREE.Vector3(0.1, 2, 0)) < 1e-5);
});
