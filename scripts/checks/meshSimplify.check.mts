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

console.log('mesh simplify ok');
