// A figure from a file: its bones become groups inside each other, its points lie where the bones hold them and keep the
// weights of the file. Run: node --experimental-strip-types scripts/checks/importRig.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as ImportModule from '../../src/engine/importMesh.ts';
import type * as DocumentModule from '../../src/core/document.ts';
import type { Instance } from '../../src/core/model.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { sceneToEntities } = await load<typeof ImportModule>('/src/engine/importMesh.ts');
  const { Model } = await load<typeof DocumentModule>('/src/core/document.ts');

  // y up, an armature scaled as Mixamo writes it: a flat arm along x with three bones, the forearm bent up by 90° in the
  // file; a ring hangs on the hand without weights
  const scene = new THREE.Group();
  const armature = new THREE.Group();
  armature.name = 'Armature';
  armature.scale.setScalar(0.01);
  const bone = (name: string, x: number) => {
    const made = new THREE.Bone();
    made.name = name;
    made.position.x = x;
    return made;
  };
  const upper = bone('LeftArm', 0);
  const fore = bone('LeftForeArm', 100);
  const hand = bone('LeftHand', 100);
  const other = bone('RightArm', -50);
  upper.add(fore, other);
  fore.add(hand);
  armature.add(upper);
  const geometry = new THREE.PlaneGeometry(200, 20, 4, 1).translate(100, 0, 0);
  const { position } = geometry.attributes;
  const index: number[] = [];
  const weight: number[] = [];
  for (let k = 0; k < position.count; k++) {
    const x = position.getX(k);
    index.push(0, 1, 0, 0);
    weight.push(...(x < 99 ? [1, 0] : x > 101 ? [0, 1] : [0.5, 0.5]), 0, 0);
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  const skin = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ name: 'Skin', color: '#cc9977' }));
  skin.name = 'Body';
  armature.add(skin);
  scene.add(armature);
  scene.updateMatrixWorld(true);
  skin.bind(new THREE.Skeleton([upper, fore, hand, other]));
  const ring = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), new THREE.MeshStandardMaterial({ name: 'Gold', color: '#ddaa22' }));
  ring.name = 'Ring';
  hand.add(ring);
  fore.rotation.z = Math.PI / 2;
  scene.updateMatrixWorld(true);

  const model = new Model();
  const result = await sceneToEntities(scene, model, new THREE.Matrix4().makeRotationX(Math.PI / 2), 'figure');
  assert.equal(result.bones, 4);
  const root = result.build();
  const inside = (instances: Iterable<Instance>, name: string) => [...instances].find((instance) => instance.name === name)!;
  const data = (instance: Instance) => instance.pluginData!.animation as Record<string, any>;
  const near = (point: number[], wanted: number[], what: string) =>
    assert.ok(new THREE.Vector3(...point).distanceTo(new THREE.Vector3(...wanted)) < 1e-6, `${what}: ${point}`);

  const figure = inside(root.instances.values(), 'figure');
  assert.deepEqual(data(figure).rig, { poses: [] });
  const parts = figure.definition.entities.instances;
  assert.deepEqual([...parts.values()].map(({ name }) => name).sort(), ['Body', 'LeftArm', 'Ring']);
  // the bones, in metres and z up: the arm bent at (1, 0, 0), the hand above it
  const arm = inside(parts.values(), 'LeftArm');
  near(data(arm).pivot, [0, 0, 0], 'arm');
  assert.deepEqual([data(arm).bone.side, data(arm).bone.mirror], ['L', 'RightArm']);
  const forearm = inside(arm.definition.entities.instances.values(), 'LeftForeArm');
  near(data(forearm).pivot, [1, 0, 0], 'elbow');
  near(data(forearm).bone.tail, [1, 0, 1], 'forearm points at the hand');
  assert.equal(data(forearm).bone.mirror, undefined, 'no partner in the skeleton');
  const palm = inside(forearm.definition.entities.instances.values(), 'LeftHand');
  near(data(palm).bone.tail, [1, 0, 1.5], 'the last bone goes on');
  // the points as posed: the forearm's end 1 m above the elbow – all of them, though the arm is flat
  const body = inside(parts.values(), 'Body');
  const points = [...body.definition.entities.vertices.values()].map((vertex) => vertex.position);
  assert.equal(points.length, 10, 'points inside a plane stay');
  assert.ok(Math.abs(Math.max(...points.map(({ z }) => z)) - 1) < 1e-6, 'bent up');
  // the weights
  const { weights } = data(body);
  assert.deepEqual(weights.bones, ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm']);
  const decode = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer;
  const places = new Float32Array(decode(weights.points));
  const shares = new Uint8Array(decode(weights.shares));
  for (let at = 0; at < 10; at++) {
    const [x, , z] = places.subarray(at * 3);
    const shareOfArm = shares[at * 4];
    const wanted = z > 0.3 ? 0 : x < 0.9 && Math.abs(z) < 0.11 ? 255 : 128;
    assert.equal(shareOfArm, wanted, `point at ${x}, ${z}`);
    assert.ok(points.some((point) => point.distanceTo(new THREE.Vector3(...places.subarray(at * 3, at * 3 + 3))) < 1e-6));
  }
  // the ring moves with the hand alone
  const held = data(inside(parts.values(), 'Ring')).weights;
  assert.equal(new Uint16Array(decode(held.joints))[0], 2);
  assert.equal(new Uint8Array(decode(held.shares))[0], 255);

  // its motion: the armature walks 1 m along x while the shoulder turns by 200° about z of the file (up is y there)
  const walker = new THREE.Group();
  const frameNode = new THREE.Group();
  frameNode.name = 'Rig';
  frameNode.scale.setScalar(0.01);
  const shoulder = bone('Shoulder', 100);
  const elbow = bone('Elbow', 100);
  shoulder.add(elbow);
  const strip = new THREE.PlaneGeometry(200, 20, 4, 1).translate(200, 0, 0);
  const corners = strip.attributes.position.count;
  strip.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(corners * 4), 4));
  strip.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(corners * 4).fill(0.25), 4));
  const sleeve = new THREE.SkinnedMesh(strip, new THREE.MeshStandardMaterial({ name: 'Skin' }));
  frameNode.add(shoulder, sleeve);
  walker.add(frameNode);
  walker.updateMatrixWorld(true);
  sleeve.bind(new THREE.Skeleton([shoulder, elbow]));
  const turnAt = (degrees: number) =>
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, THREE.MathUtils.degToRad(degrees))).toArray();
  walker.animations = [
    new THREE.AnimationClip('Nothing', 1, []),
    new THREE.AnimationClip('Walk', 2, [
      new THREE.VectorKeyframeTrack('Rig.position', [0, 2], [0, 0, 0, 1, 0, 0]),
      new THREE.QuaternionKeyframeTrack('Shoulder.quaternion', [0, 1, 2], [...turnAt(0), ...turnAt(100), ...turnAt(200)]),
    ]),
  ];
  const upright = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const walked = await sceneToEntities(walker, new Model(), upright, 'walker');
  assert.deepEqual([walked.motion!.name, walked.motion!.count, walked.motion!.end], ['Walk', 2, 49]);
  const walkerIn = inside(walked.build().instances.values(), 'walker').definition.entities.instances.values();
  const shoulderIn = inside(walkerIn, 'Shoulder');
  const { tracks } = data(shoulderIn);
  // z of the file is −y here; the turn goes on past 180° instead of jumping back
  assert.deepEqual(Object.keys(tracks).sort(), ['ry', 'x']);
  assert.deepEqual(tracks.x.keys, [
    { frame: 1, value: 1, interp: 'linear' },
    { frame: 49, value: 2, interp: 'linear' },
  ]);
  assert.ok(tracks.ry.keys.length <= 4, `${tracks.ry.keys.length} keys for an even turn`);
  assert.ok(Math.abs(tracks.ry.keys.at(-1).value + 200) < 0.01, `turned by ${tracks.ry.keys.at(-1).value}`);
  // what hangs on it does not move by itself, and the figure rests where the file has it
  assert.deepEqual(data(inside(shoulderIn.definition.entities.instances.values(), 'Elbow')).tracks, {});
  near(data(shoulderIn).pivot, [1, 0, 0], 'shoulder at rest');

  // a figure over the limit of triangles is made coarser, its points keep weights of the file
  const tube = new THREE.CylinderGeometry(0.1, 0.1, 2, 300, 400, true);
  const count = tube.attributes.position.count;
  tube.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  tube.setAttribute(
    'skinWeight',
    new THREE.Float32BufferAttribute(
      Float32Array.from({ length: count * 4 }, (_, k) => (k % 4 ? 0 : 1)),
      4,
    ),
  );
  const only = bone('Only', 0);
  const big = new THREE.Group();
  const heavy = new THREE.SkinnedMesh(tube, new THREE.MeshStandardMaterial({ name: 'Skin' }));
  heavy.name = 'Heavy';
  big.add(only, heavy);
  big.updateMatrixWorld(true);
  heavy.bind(new THREE.Skeleton([only]));
  const coarse = await sceneToEntities(big, new Model(), new THREE.Matrix4(), 'big');
  assert.equal(coarse.simplifiedFrom, 240_000);
  const heavyIn = inside(inside(coarse.build().instances.values(), 'big').definition.entities.instances.values(), 'Heavy');
  assert.ok(heavyIn.definition.entities.vertices.size > 1000);
  assert.equal(data(heavyIn).skin, true);
} finally {
  await server.close();
}
console.log('import rig ok');
