import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fabrik, solveChain, solveTwoBones, type Point } from '../src/ik.ts';

const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const near = (actual: number, expected: number, within = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≠ ${expected}`);
const lengthsOf = (points: Point[]) => points.slice(1).map((point, k) => distance(point, points[k]));

// an arm hanging down: shoulder, elbow, hand – 0.3 m and 0.25 m
const shoulder: Point = [0, 0, 1.4],
  elbow: Point = [0, 0, 1.1],
  hand: Point = [0, 0, 0.85];

test('two bones: the hand reaches the target, both bones keep their length', () => {
  const target: Point = [0.2, -0.3, 1.3];
  const [newElbow, newHand] = solveTwoBones(shoulder, elbow, hand, target);
  near(distance(newHand, target), 0, 1e-6);
  near(distance(shoulder, newElbow), 0.3);
  near(distance(newElbow, newHand), 0.25);
});

test('two bones: the pole decides where the elbow bends – behind or in front', () => {
  const target: Point = [0, -0.2, 1.1];
  const [back] = solveTwoBones(shoulder, elbow, hand, target, [0, 1, 1.1]);
  const [front] = solveTwoBones(shoulder, elbow, hand, target, [0, -1, 1.1]);
  assert.ok(back[1] > 0, `elbow ${back}`);
  assert.ok(front[1] < -0.2, `elbow ${front}`);
});

test('out of reach the arm points straight at the target; too close it folds without breaking', () => {
  const far: Point = [0, -2, 1.4];
  const [newElbow, newHand] = solveTwoBones(shoulder, elbow, hand, far);
  near(newElbow[2], 1.4, 1e-4);
  near(newHand[1], -0.55, 1e-4);
  const [closeElbow, closeHand] = solveTwoBones(shoulder, elbow, hand, [0, 0, 1.4]);
  near(distance(shoulder, closeElbow), 0.3);
  near(distance(closeElbow, closeHand), 0.25);
  assert.ok(closeHand.every(Number.isFinite));
});

test('FABRIK: a chain of four reaches a target within reach and keeps every length', () => {
  const spine: Point[] = [
    [0, 0, 0],
    [0, 0, 0.2],
    [0, 0, 0.4],
    [0, 0, 0.6],
    [0, 0, 0.8],
  ];
  const target: Point = [0.3, 0.1, 0.6];
  const solved = fabrik(spine, target);
  assert.deepEqual(solved[0], [0, 0, 0]);
  near(distance(solved[4], target), 0, 1e-4);
  lengthsOf(solved).forEach((value) => near(value, 0.2, 1e-6));
});

test('a long chain with a pole: joints turn to its side, lengths and reach stay', () => {
  const tail: Point[] = [
    [0, 0, 0],
    [0.2, 0, 0],
    [0.4, 0, 0],
    [0.6, 0, 0],
  ];
  const target: Point = [0.4, 0, 0.1];
  const solved = solveChain(tail, target, [0.2, 0, 1]);
  near(distance(solved[3], target), 0, 1e-3);
  lengthsOf(solved).forEach((value) => near(value, 0.2, 1e-6));
  assert.ok(solved[1][2] > 0 || solved[2][2] > 0);
  // one bone just turns towards the target
  const one = solveChain(
    [
      [0, 0, 0],
      [1, 0, 0],
    ],
    [0, 3, 0],
  );
  near(one[1][1], 1);
});
