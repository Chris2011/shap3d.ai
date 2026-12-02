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

console.log('mesh simplify ok');
