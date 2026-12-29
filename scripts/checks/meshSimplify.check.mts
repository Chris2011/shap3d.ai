// Self-check of making a too-fine mesh coarser before import – run with: node scripts/checks/meshSimplify.check.mts
// (Node has no Worker: the simplifier runs on the main thread here, as it does where workers cannot start.)
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { simplifyToLimit } from '../../src/engine/meshSimplify.ts';

const triangles = (mesh: THREE.Mesh) => (mesh.geometry.index?.count ?? mesh.geometry.getAttribute('position').count) / 3;

// a fine sphere – its UV seam doubles the corners along it, as files from scanners and generators do
const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128));
const before = triangles(sphere);
const box = new THREE.Box3().setFromObject(sphere);

assert.equal(await simplifyToLimit([sphere], before), 0, 'under the limit: left as it is');
assert.equal(await simplifyToLimit([sphere], 2000), before, 'over it: says how many there were');
assert.ok(triangles(sphere) <= 2000, `${triangles(sphere)} triangles`);
assert.ok(triangles(sphere) > 500, 'not thrown away');
const after = new THREE.Box3().setFromObject(sphere);
assert.ok(after.min.distanceTo(box.min) < 0.1 && after.max.distanceTo(box.max) < 0.1, 'same size and place');
assert.ok(sphere.geometry.getAttribute('uv'), 'keeps its texture coordinates');
// closed: the seam's corners are a rounding apart, yet no crack opens (every edge has two triangles)
const uses = new Map<string, number>();
const at = (vertex: number) => {
  const position = sphere.geometry.getAttribute('position');
  return [position.getX(vertex), position.getY(vertex), position.getZ(vertex)].map((value) => value.toFixed(6)).join();
};
for (let corner = 0; corner < sphere.geometry.index!.count; corner += 3) {
  const keys = [0, 1, 2].map((k) => at(sphere.geometry.index!.getX(corner + k)));
  for (let k = 0; k < 3; k++) {
    const edge = [keys[k], keys[(k + 1) % 3]].sort().join('|');
    uses.set(edge, (uses.get(edge) ?? 0) + 1);
  }
}
assert.equal([...uses.values()].filter((count) => count !== 2).length, 0, 'no crack along the seam');

// with a picture the seam stays: no triangle reaches across the whole picture from one side to the other
const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), new THREE.MeshStandardMaterial({ map: new THREE.Texture() }));
await simplifyToLimit([globe], 2000);
assert.ok(triangles(globe) <= 2000 && triangles(globe) > 500, `${triangles(globe)} triangles with a picture`);
const { index, attributes } = globe.geometry;
let torn = 0;
for (let corner = 0; corner < index!.count; corner += 3) {
  const us = [0, 1, 2].map((k) => attributes.uv.getX(index!.getX(corner + k)));
  torn += Math.max(...us) - Math.min(...us) > 0.5 ? 1 : 0;
}
assert.equal(torn, 0, 'the picture is not torn at its seam');

// a box next to something fine stays a box
const box12 = new THREE.Mesh(new THREE.BoxGeometry());
const fine = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128));
await simplifyToLimit([box12, fine], 2000);
assert.equal(triangles(box12), 12);
assert.ok(triangles(fine) + 12 <= 2000);

// several materials in one mesh, one with a picture and one on a few triangles: each keeps its place and share, without gaps between them
const coat = [
  new THREE.MeshStandardMaterial(),
  new THREE.MeshStandardMaterial({ map: new THREE.Texture() }),
  new THREE.MeshStandardMaterial(),
];
const mixed = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), coat);
const whole = mixed.geometry.index!.count;
mixed.geometry.addGroup(0, 60_000, 0);
mixed.geometry.addGroup(60_000, whole - 60_300, 1);
mixed.geometry.addGroup(whole - 300, 300, 2);
await simplifyToLimit([mixed], 6000);
const { groups } = mixed.geometry;
assert.ok(triangles(mixed) <= 6000 && triangles(mixed) > 2000, `${triangles(mixed)} triangles of three materials`);
assert.deepEqual(
  groups.map(({ materialIndex }) => materialIndex),
  [0, 1, 2],
);
assert.equal(groups[2].count, 300, 'the few triangles stay');
assert.equal(
  groups.reduce((sum, { count }) => sum + count, 0),
  mixed.geometry.index!.count,
);
const sides = new Map<string, number>();
const spot = (corner: number) => {
  const [position, vertex] = [mixed.geometry.getAttribute('position'), mixed.geometry.index!.getX(corner)];
  return [position.getX(vertex), position.getY(vertex), position.getZ(vertex)].map((value) => Math.round(value * 1e5) + 0).join();
};
for (let corner = 0; corner < mixed.geometry.index!.count; corner += 3) {
  const keys = [0, 1, 2].map((k) => spot(corner + k));
  for (let k = 0; k < 3; k++) {
    const edge = [keys[k], keys[(k + 1) % 3]].sort().join('|');
    sides.set(edge, (sides.get(edge) ?? 0) + 1);
  }
}
assert.equal([...sides.values()].filter((count) => count !== 2).length, 0, 'no gap where materials meet');

console.log('mesh simplify ok');
