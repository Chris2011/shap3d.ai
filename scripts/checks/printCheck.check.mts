// Self-check of the 3D printing check – run with: node scripts/checks/printCheck.check.mts
import assert from 'node:assert/strict';
import { faceGeometry, printCheck, printable, type CheckFace } from '../../src/core/printCheck.ts';

type V3 = [number, number, number];

/** a body from points and faces (outlines as point indices, facing out unless said) */
const body = (points: V3[], loops: number[][][]) => {
  const faces: CheckFace[] = loops.map((face, id) => ({
    id,
    loops: face,
    ...faceGeometry(face.map((loop) => loop.map((index) => points[index]))),
  }));
  return { faces, at: (id: number) => points[id] };
};

// a cube from 0 to 1, its faces facing out
const cubePoints: V3[] = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];
const cubeFaces = [[[0, 3, 2, 1]], [[4, 5, 6, 7]], [[0, 1, 5, 4]], [[1, 2, 6, 5]], [[2, 3, 7, 6]], [[3, 0, 4, 7]]];

const cube = body(cubePoints, cubeFaces);
const clean = printCheck(cube.faces, cube.at);
assert.ok(printable(clean));
assert.deepEqual([clean.openEdges.length, clean.crowdedEdges.length, clean.flippedFaces.length, clean.overhangFaces.length], [0, 0, 0, 0]);

// the top missing: four open edges
const open = body(cubePoints, cubeFaces.slice(0, 1).concat(cubeFaces.slice(2)));
assert.equal(printCheck(open.faces, open.at).openEdges.length, 4);

// one side turned round: that face is the flipped one
const turned = body(
  cubePoints,
  cubeFaces.map((face, index) => (index === 3 ? [[...face[0]].reverse()] : face)),
);
assert.deepEqual(printCheck(turned.faces, turned.at).flippedFaces, [3]);

// all turned round (inside out): every face is flipped
const inside = body(
  cubePoints,
  cubeFaces.map((face) => [[...face[0]].reverse()]),
);
assert.equal(printCheck(inside.faces, inside.at).flippedFaces.length, 6);

// a thin post with a wide block on it: the block's bottom faces down above the plate – an overhang; the post's bottom
// lies on the plate and does not count
const box = (x1: number, y1: number, z0: number, z1: number, start: number) => {
  const points: V3[] = [
    [0, 0, z0],
    [x1, 0, z0],
    [x1, y1, z0],
    [0, y1, z0],
    [0, 0, z1],
    [x1, 0, z1],
    [x1, y1, z1],
    [0, y1, z1],
  ];
  return { points, faces: cubeFaces.map((face) => [face[0].map((index) => index + start)]) };
};
const post = box(0.2, 0.2, 0, 1, 0);
const block = box(1, 1, 1, 2, 8);
const tower = body([...post.points, ...block.points], [...post.faces, ...block.faces]);
const towerCheck = printCheck(tower.faces, tower.at);
assert.deepEqual(towerCheck.overhangFaces, [6]);
assert.ok(Math.abs(towerCheck.overhangArea - 1) < 1e-9);
// even at 89° a face straight down stays an overhang
assert.equal(printCheck(tower.faces, tower.at, 89).overhangFaces.length, 1);

// a face shared by three: a crowded edge
const fin = body([...cubePoints, [2, 0, 0], [2, 0, 1]], [...cubeFaces, [[1, 8, 9, 5]]]);
assert.ok(printCheck(fin.faces, fin.at).crowdedEdges.length >= 1);

// a hole through a face (its loop in any direction) keeps the edges paired with the faces around it
const ring = faceGeometry([
  [
    [0, 0, 0],
    [4, 0, 0],
    [4, 4, 0],
    [0, 4, 0],
  ],
  [
    [1, 1, 0],
    [3, 1, 0],
    [3, 3, 0],
    [1, 3, 0],
  ],
]);
assert.ok(Math.abs(ring.area - 12) < 1e-9 && ring.normal[2] === 1);
console.log('printCheck ok');
