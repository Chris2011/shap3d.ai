// Self-check of the shell's inside – run with: node scripts/checks/shellOffset.check.mts
import assert from 'node:assert/strict';
import { offsetCorners, type PlaneFace, type Vec } from '../../src/core/shellOffset.ts';

const close = (a: Vec, b: Vec, tolerance = 1e-6) => a.every((value, index) => Math.abs(value - b[index]) < tolerance);

// a box 2 × 1 × 1: its inside 0.1 in from every face
const box: Vec[] = [
  [0, 0, 0],
  [2, 0, 0],
  [2, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [2, 0, 1],
  [2, 1, 1],
  [0, 1, 1],
];
const boxFaces: PlaneFace[] = [
  { normal: [0, 0, -1], corners: [0, 3, 2, 1] },
  { normal: [0, 0, 1], corners: [4, 5, 6, 7] },
  { normal: [0, -1, 0], corners: [0, 1, 5, 4] },
  { normal: [1, 0, 0], corners: [1, 2, 6, 5] },
  { normal: [0, 1, 0], corners: [2, 3, 7, 6] },
  { normal: [-1, 0, 0], corners: [3, 0, 4, 7] },
];
const inside = offsetCorners(box, boxFaces, 0.1);
assert.ok(close(inside[0], [0.1, 0.1, 0.1]));
assert.ok(close(inside[6], [1.9, 0.9, 0.9]));

// the bottom split in two coplanar faces: the corner in the middle of the long edge stays in the middle
const split: Vec[] = [...box, [1, 0, 0], [1, 1, 0]];
const splitFaces: PlaneFace[] = [
  { normal: [0, 0, -1], corners: [0, 9, 8] },
  { normal: [0, 0, -1], corners: [8, 9, 3, 0].reverse() },
  ...boxFaces.slice(1),
  { normal: [0, -1, 0], corners: [0, 8, 1, 5, 4] },
];
const splitInside = offsetCorners(split, splitFaces, 0.1);
assert.ok(close(splitInside[8], [1, 0.1, 0.1], 1e-3), `middle corner ${splitInside[8]}`);

// an L-shaped prism (a concave corner): the inner corner moves out of the room's corner by the thickness both ways
const l: Vec[] = [
  [0, 0, 0],
  [2, 0, 0],
  [2, 1, 0],
  [1, 1, 0],
  [1, 2, 0],
  [0, 2, 0],
];
const lPoints: Vec[] = [...l, ...l.map(([x, y]): Vec => [x, y, 1])];
const lFaces: PlaneFace[] = [
  { normal: [0, 0, -1], corners: [0, 5, 4, 3, 2, 1] },
  { normal: [0, 0, 1], corners: [6, 7, 8, 9, 10, 11] },
  { normal: [0, -1, 0], corners: [0, 1, 7, 6] },
  { normal: [1, 0, 0], corners: [1, 2, 8, 7] },
  { normal: [0, 1, 0], corners: [2, 3, 9, 8] },
  { normal: [1, 0, 0], corners: [3, 4, 10, 9] },
  { normal: [0, 1, 0], corners: [4, 5, 11, 10] },
  { normal: [-1, 0, 0], corners: [5, 0, 6, 11] },
];
const lInside = offsetCorners(lPoints, lFaces, 0.1);
assert.ok(close(lInside[3], [0.9, 0.9, 0.1]), `concave corner ${lInside[3]}`);
assert.ok(close(lInside[1], [1.9, 0.1, 0.1]));
console.log('shellOffset: all checks passed');
