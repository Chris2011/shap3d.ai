// More strands for the view and smaller pictures that keep their holes. Run:
// node --experimental-strip-types scripts/checks/hair.check.mts
import assert from 'node:assert/strict';
import { cutOutMipmaps, type Pixels } from '../../src/core/cutOutMipmaps.ts';
import { moreStrands, type StrandCorners } from '../../src/engine/hairShading.ts';

// ---- strands: one strip of two steps, and a big sheet that is no strand
const mesh: StrandCorners = {
  positions: [],
  normals: [],
  uvs: [],
  frontColors: [],
  backColors: [],
  vertices: [],
  triangles: [],
  opacities: [],
  frontMaterials: [],
  backMaterials: [],
};
const corner = (vertex: number, x: number, z: number, u: number, v: number) => {
  mesh.positions.push(x, 0, z);
  mesh.normals.push(0, -1, 0);
  mesh.uvs.push(u, v);
  mesh.frontColors.push(1, 1, 1);
  mesh.backColors.push(1, 1, 1);
  mesh.vertices.push(vertex);
};
const triangle = (id: number) => {
  mesh.triangles.push(id);
  mesh.opacities.push(1);
  mesh.frontMaterials.push('hair');
  mesh.backMaterials.push('hair');
};
for (let step = 0; step < 2; step++) {
  const [z0, z1, v0, v1, at] = [1 - step * 0.1, 0.9 - step * 0.1, 1 - step / 2, 0.5 - step / 2, step * 2];
  corner(at, 0, z0, 0, v0);
  corner(at + 1, 0.01, z0, 0.2, v0);
  corner(at + 3, 0.01, z1, 0.2, v1);
  triangle(at);
  corner(at, 0, z0, 0, v0);
  corner(at + 3, 0.01, z1, 0.2, v1);
  corner(at + 2, 0, z1, 0, v1);
  triangle(at + 1);
}
for (let k = 0; k < 100; k++) {
  corner(1000 + k, k, 5, 0, 1);
  corner(1001 + k, k, 6, 1, 1);
  corner(1002 + k, k, 7, 1, 0);
  triangle(500 + k);
}
const before = structuredClone(mesh);
moreStrands(mesh, 4);
assert.equal(mesh.triangles.length, 104 + 3 * 4, 'only the strip is drawn again');
assert.deepEqual(mesh.positions.slice(0, before.positions.length), before.positions);
for (const [list, per] of [
  [mesh.positions, 9],
  [mesh.normals, 9],
  [mesh.uvs, 6],
  [mesh.vertices, 3],
  [mesh.frontColors, 9],
  [mesh.opacities, 1],
] as const) {
  assert.equal(list.length, mesh.triangles.length * per);
}
assert.ok(mesh.positions.every(Number.isFinite));
// copies stay within a strand's width, hang on the same vertices, and are the same every time
for (let k = 104 * 3; k < mesh.vertices.length; k++) {
  const from = (k - 104 * 3) % 12;
  assert.equal(mesh.vertices[k], before.vertices[from]);
  const far = Math.hypot(...[0, 1, 2].map((axis) => mesh.positions[k * 3 + axis] - before.positions[from * 3 + axis]));
  assert.ok(far > 0 && far < 0.01, `${far}`);
}
const again = structuredClone(before);
moreStrands(again, 4);
assert.deepEqual(again.positions, mesh.positions);

// ---- smaller pictures: single hairs two pixels wide, every sixteenth column
const picture: Pixels = { width: 256, height: 128, data: new Uint8ClampedArray(256 * 128 * 4) };
for (let y = 0; y < 128; y++) {
  for (let x = 0; x < 256; x++) {
    picture.data.set(x % 16 < 2 ? [200, 100, 50, 255] : [0, 0, 0, 0], (y * 256 + x) * 4);
  }
}
const levels = cutOutMipmaps(picture)!;
assert.deepEqual([levels[0].width, levels.at(-1)!.width, levels.length], [128, 1, 8]);
// (from 32 pixels on there is no room for the gaps any more)
for (const level of levels.slice(0, 2)) {
  const solid = [];
  for (let k = 3; k < level.data.length; k += 4) {
    if (level.data[k] >= 128) {
      solid.push(k);
    }
  }
  const share = solid.length / (level.data.length / 4);
  assert.ok(share > 0.1 && share < 0.3, `${level.width}: ${share}`);
  // the hairs keep their colour, the empty places' black does not creep in
  assert.ok(solid.every((k) => Math.abs(level.data[k - 3] - 200) <= 2));
}
assert.equal(cutOutMipmaps({ width: 16, height: 16, data: new Uint8ClampedArray(1024).fill(255) }), null);
console.log('hair: ok');
