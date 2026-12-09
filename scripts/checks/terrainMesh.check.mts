// Self-check of a terrain from a mesh's triangles – run with: node scripts/checks/terrainMesh.check.mts
import assert from 'node:assert/strict';
import { heightsFromTriangles } from '../../src/plugins/builtin/terrain/contours.ts';

const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} ≠ ${expected}`);

// a 2 × 2 m ramp (two triangles, z = x / 2) on a grid of 4 × 4 cells
const ramp: [number, number, number][][] = [
  [
    [0, 0, 0],
    [2, 0, 1],
    [2, 2, 1],
  ],
  [
    [0, 0, 0],
    [2, 2, 1],
    [0, 2, 0],
  ],
];
const at = (heights: number[], i: number, j: number) => heights[j * 5 + i];
const plain = heightsFromTriangles(ramp as never, [0, 0], 2, 2, 4, 4);
near(at(plain, 0, 2), 0);
near(at(plain, 2, 1), 0.5);
near(at(plain, 4, 4), 1);

// a roof over the ramp: the top counts; a wall (upright, nothing seen from above) changes nothing
const roof = [
  [
    [0.9, 0.9, 3],
    [1.6, 0.9, 3],
    [0.9, 1.6, 3],
  ],
];
const wall = [
  [
    [0, 1, 0],
    [2, 1, 0],
    [2, 1, 5],
  ],
];
const covered = heightsFromTriangles([...ramp, ...roof, ...wall] as never, [0, 0], 2, 2, 4, 4);
near(at(covered, 2, 2), 3); // under the roof
near(at(covered, 4, 2), 1); // beside it: the ramp
near(at(covered, 0, 4), 0);

// beside every triangle the nearest known height spreads out
const half = heightsFromTriangles([ramp[0]] as never, [0, 0], 2, 2, 4, 4);
near(at(half, 0, 4), at(half, 0, 0)); // the corner off the triangle takes a neighbour's height
assert.ok(half.every((height) => Number.isFinite(height)));

console.log('terrainMesh ok');
