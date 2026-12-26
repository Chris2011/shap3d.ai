// Normals follow the shapes that move the points: soft surfaces stay soft, hard edges hard. Run:
// node --experimental-strip-types scripts/checks/shapedNormals.check.mts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { shapedNormals } from '../../src/engine/shapedNormals.ts';

const partOf = (geometry: THREE.BufferGeometry) => {
  const { position, normal } = geometry.toNonIndexed().attributes;
  return { positions: position.array, normals: normal.array };
};
const movedBy = (positions: ArrayLike<number>, move: (x: number, y: number, z: number) => number[]) =>
  new Float32Array(
    Array.from({ length: positions.length / 3 }, (_, k) => move(positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2])).flat(),
  );
const vectors = (list: ArrayLike<number>) =>
  Array.from({ length: list.length / 3 }, (_, k) => new THREE.Vector3(list[k * 3], list[k * 3 + 1], list[k * 3 + 2]));

// a soft plate pushed into a wave has the normals of the wave, also over the seam between two materials
const plate = partOf(new THREE.PlaneGeometry(2, 1, 60, 8));
const half = plate.positions.length / 2 - ((plate.positions.length / 2) % 9);
const halves = [
  { positions: plate.positions.slice(0, half), normals: plate.normals.slice(0, half) },
  { positions: plate.positions.slice(half), normals: plate.normals.slice(half) },
];
const wave = (x: number, y: number) => [x, y, 0.2 * Math.sin(3 * x)];
const waves = shapedNormals(halves)(halves.map(({ positions }) => movedBy(positions, wave) as Float32Array));
halves.forEach(({ positions }, part) =>
  vectors(waves[part]).forEach((normal, k) => {
    const { x, y } = vectors(positions)[k];
    if (Math.abs(x) < 0.99 && Math.abs(y) < 0.49) {
      const wanted = new THREE.Vector3(-0.6 * Math.cos(3 * x), 0, 1).normalize();
      assert.ok(normal.distanceTo(wanted) < 0.02, `${normal.toArray()} at ${x}`);
    }
  }),
);

// a box pulled askew keeps its hard edges: every corner has the normal of its own face
const box = partOf(new THREE.BoxGeometry(1, 1, 1));
const askew = movedBy(box.positions, (x, y, z) => [x + 0.5 * z, y, z]);
const [slanted] = shapedNormals([box])([askew]);
const corners = vectors(askew);
vectors(slanted).forEach((normal, k) => {
  const [a, b, c] = [0, 1, 2].map((n) => corners[k - (k % 3) + n]);
  const face = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  assert.ok(normal.distanceTo(face) < 1e-5, `corner ${k}`);
});

// what does not move keeps its normals to the last digit; a face without an area gets no NaN
const turn = shapedNormals([box]);
assert.deepEqual([...turn([box.positions])[0]], [...box.normals]);
assert.ok(turn([new Float32Array(box.positions.length)])[0].every((value) => Number.isFinite(value)));

// a head with a shape is done again for every frame
const head = partOf(new THREE.SphereGeometry(1, 160, 90));
const ready = shapedNormals([head]);
const swollen = movedBy(head.positions, (x, y, z) => [x * 1.2, y, z]);
ready([swollen]);
const begin = performance.now();
for (let k = 0; k < 10; k++) {
  ready([swollen]);
}
console.log(`shapedNormals: ok, ${head.positions.length / 9} triangles in ${((performance.now() - begin) / 10).toFixed(1)} ms`);
