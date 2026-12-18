// Self-check of the FBX export – run with: node scripts/checks/fbx.check.mts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { fbxOfScene } from '../../src/plugins/builtin/imports/fbxExport.ts';

const material = (name: string, color: string, opacity = 1) => {
  const made = new THREE.MeshStandardMaterial({ color, opacity, transparent: opacity < 1 });
  made.name = name;
  return made;
};
const red = material('Red', '#ff0000');
const glass = material('Glass', '#336699', 0.25);
const box = (size: number, look: THREE.Material) => new THREE.Mesh(new THREE.BoxGeometry(size, size, size).toNonIndexed(), look);

// a group in a group: moved, turned about all axes, the inner one mirrored and stretched unevenly
const root = new THREE.Group();
root.name = 'House';
root.add(box(1, red), box(0.5, glass));
const outer = new THREE.Group();
outer.name = 'Outer';
outer.position.set(1, 2, 3);
outer.rotation.set(0.4, -0.9, 2.1);
const inner = new THREE.Group();
inner.name = 'Inner';
inner.position.set(-0.5, 0.25, 4);
inner.rotation.set(-1, 0.3, 0.2);
inner.scale.set(-1, 2, 0.5);
inner.add(box(0.8, red));
outer.add(inner);
root.add(outer);
root.updateMatrixWorld(true);

const bytes = fbxOfScene(root, () => undefined);
const read = new FBXLoader().parse(bytes.buffer, '');
read.updateMatrixWorld(true);
const named = (name: string) => read.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhongMaterial[]>;

// the tree stays: the names, and what hangs in what
assert.equal(named('Outer').parent, named('House'));
assert.equal(named('Inner').parent, named('Outer'));
// two materials on one mesh, one shared with another group
const [first, second] = named('House').material;
assert.deepEqual([first.name, first.color.getHexString(), first.opacity], ['Red', 'ff0000', 1]);
assert.deepEqual([second.name, second.color.getHexString(), second.opacity], ['Glass', '336699', 0.25]);
assert.deepEqual(
  named('House').geometry.groups.map(({ count, materialIndex }) => [count, materialIndex]),
  [
    [36, 0],
    [36, 1],
  ],
);
// every corner lies where it was: z up in metres → y up in centimetres
const before = (inner.children[0] as THREE.Mesh).geometry.attributes.position;
const after = named('Inner').geometry.attributes;
assert.equal(after.position.count, before.count);
for (let k = 0; k < before.count; k++) {
  const { x, y, z } = new THREE.Vector3().fromBufferAttribute(before, k).applyMatrix4(inner.matrixWorld);
  const point = new THREE.Vector3().fromBufferAttribute(after.position, k).applyMatrix4(named('Inner').matrixWorld);
  assert.ok(point.distanceTo(new THREE.Vector3(x * 100, z * 100, -y * 100)) < 1e-3, `corner ${k}`);
}
console.log('fbx: ok');
