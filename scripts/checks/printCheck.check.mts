// Self-check of the 3D printing check – run with: node scripts/checks/printCheck.check.mts
import assert from 'node:assert/strict';
import { faceGeometry, printCheck, printable, type CheckFace } from '../../src/core/printCheck.ts';

import { wallThickness, type WallFace } from '../../src/core/wallThickness.ts';

import * as THREE from 'three';
import { buildMarks, MARK_COLORS } from '../../src/engine/printMarks.ts';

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

// walls: a plate 1 × 1 m and 2 mm thick, far from the origin; each side as its two triangles
const plate = (thickness: number, lift = 0): WallFace[] =>
  cubeFaces.map(([loop], id) => {
    const points = loop.map((index) => cubePoints[index].map((value, axis) => 500 + (axis === 2 ? value * thickness + lift : value)));
    return { id, triangles: [0, 1, 2, 0, 2, 3].flatMap((corner) => points[corner]) };
  });
const near = (value: number | null, expected: number) =>
  assert.ok(value !== null && Math.abs(value - expected) < 1e-5, `${value} ≠ ${expected}`);
const thin = wallThickness(plate(0.002), 0.003);
near(thin.thinnest, 0.002);
assert.deepEqual(thin.thinFaces, [0, 1], 'top and bottom, not the narrow sides');
assert.deepEqual(wallThickness(plate(0.002), 0.001).thinFaces, [], 'thick enough');
assert.deepEqual(wallThickness(plate(0.0008), 0.0008).thinFaces, [], 'just thick enough');
// two plates with a gap between them: the gap is no wall
near(wallThickness([...plate(0.01), ...plate(0.01, 0.0005 + 0.01)], 0.001).thinnest, 0.01);
// a box with a pocket: the floor under the pocket is thin, found from both sides
const pocket: V3[] = [
  ...cubePoints,
  ...(
    [
      [0.48, 0.48],
      [0.52, 0.48],
      [0.52, 0.52],
      [0.48, 0.52],
    ] as const
  ).flatMap(([x, y]): V3[] => [
    [x, y, 1],
    [x, y, 0.004],
  ]),
];
const quad = (id: number, loop: number[]): WallFace => ({ id, triangles: [0, 1, 2, 0, 2, 3].flatMap((corner) => pocket[loop[corner]]) });
const top = [
  [4, 5, 10, 8],
  [5, 6, 12, 10],
  [6, 7, 14, 12],
  [7, 4, 8, 14],
];
const withPocket = [
  ...[0, 2, 3, 4, 5].map((index) => quad(index, cubeFaces[index][0])),
  { id: 1, triangles: top.flatMap((loop) => quad(1, loop).triangles) },
  ...[8, 10, 12, 14].map((start, index) => quad(6 + index, [start, index === 3 ? 8 : start + 2, index === 3 ? 9 : start + 3, start + 1])),
  quad(10, [9, 11, 13, 15]),
];
const pocketWalls = wallThickness(withPocket, 0.005);
near(pocketWalls.thinnest, 0.004);
assert.deepEqual(pocketWalls.thinFaces, [0, 10]);
// open below the top: no wall to measure; nothing at all
assert.equal(wallThickness([plate(1)[1]], 1).thinnest, null);
assert.deepEqual(wallThickness([], 1), { thinFaces: [], thinnest: null });
// a wedge of 20° is thin only where it is – its tip does not count at 60°
const prism = (height: number): WallFace[] => {
  const points: V3[] = [
    [0, 0, 0],
    [1, 0, 0],
    [0.5, 0, height],
    [0, 1, 0],
    [1, 1, 0],
    [0.5, 1, height],
  ];
  return [
    [0, 1, 2],
    [3, 5, 4],
    [0, 3, 4, 0, 4, 1],
    [1, 4, 5, 1, 5, 2],
    [2, 5, 3, 2, 3, 0],
  ].map((loop, id) => ({
    id,
    triangles: loop.flatMap((corner) => points[corner]),
  }));
};
assert.deepEqual(wallThickness(prism(Math.sqrt(3) / 2), 0.05).thinFaces, []);

// the findings in colour: two triangles of one square, moved up by 1 – thin wins over an overhang
const square = {
  faces: new Map([[7, { id: 7, outer: [0, 1, 2, 3], holes: [] }]]),
  positionOf: (id: number) =>
    new THREE.Vector3(
      ...(
        [
          [0, 0, 0],
          [1, 0, 0],
          [1, 1, 0],
          [0, 1, 0],
        ] as V3[]
      )[id],
    ),
  faceTriangles: () => [0, 1, 2, 0, 2, 3],
};
const none = { openEdges: [], crowdedEdges: [], flippedFaces: [], overhangFaces: [], thinFaces: [] };
const marksOf = (found: object) => buildMarks(square as never, new THREE.Matrix4().makeTranslation(0, 0, 1), { ...none, ...found });
assert.equal(marksOf({}).children.length, 0);
const marks = marksOf({ overhangFaces: [7], thinFaces: [7, 99], openEdges: [[0, 1]] });
assert.equal(marks.children.length, 2, 'faces and open edges');
const marked = (marks.children[0] as THREE.Mesh).geometry;
assert.equal(marked.getAttribute('position').count, 6);
assert.equal(marked.getAttribute('position').getZ(0), 1);
const red = new THREE.Color().fromBufferAttribute(marked.getAttribute('color') as THREE.BufferAttribute, 0);
assert.equal(`#${red.getHexString()}`, MARK_COLORS.thinFaces);
console.log('printCheck ok');
