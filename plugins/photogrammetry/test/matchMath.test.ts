import assert from 'node:assert/strict';
import { test } from 'node:test';
import { intersect, solveMatch, type Point2 } from '../src/matchMath.ts';
import type { Vec } from '../src/scanMath.ts';

const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const size = Math.hypot(...a);
  return [a[0] / size, a[1] / size, a[2] / size];
};

/** a camera at `eye` looking at `target`, turned `roll` about its view, `focal` pixels: what it shows of a point */
const camera = (eye: Vec, target: Vec, focal: number, roll = 0) => {
  const forward = unit(sub(target, eye));
  const right0 = unit(cross(forward, [0, 0, 1]));
  const down0 = cross(forward, right0);
  const [c, s] = [Math.cos(roll), Math.sin(roll)];
  const right = right0.map((v, i) => c * v + s * down0[i]) as Vec;
  const down = down0.map((v, i) => c * v - s * right0[i]) as Vec;
  const show = (point: Vec): Point2 => {
    const local = sub(point, eye);
    const z = dot(local, forward);
    return [(focal * dot(local, right)) / z, (focal * dot(local, down)) / z];
  };
  // the level camera the app would use instead, seeing the same point
  const showLevel = (point: Vec): Point2 => {
    const local = sub(point, eye);
    const z = dot(local, forward);
    return [(focal * dot(local, right0)) / z, (focal * dot(local, down0)) / z];
  };
  return { show, showLevel };
};

const matchOf = (show: (point: Vec) => Point2) =>
  solveMatch({
    red: [
      [show([0, 0, 0]), show([3, 0, 0])],
      [show([0, 0, 2]), show([3, 0, 2])],
    ],
    green: [
      [show([0, 0, 0]), show([0, 3, 0])],
      [show([0, 0, 2]), show([0, 3, 2])],
    ],
    origin: show([0, 0, 0]),
    lengthPoint: show([1.5, 0, 0]),
    length: 1.5,
  });

const near = (a: number[], b: number[], tolerance = 1e-6) => a.every((value, index) => Math.abs(value - b[index]) < tolerance);

test('two lines meet where they cross', () => {
  assert.deepEqual(
    intersect(
      [
        [0, 0],
        [1, 1],
      ],
      [
        [0, 2],
        [1, 1],
      ],
    ),
    [1, 1],
  );
  assert.equal(
    intersect(
      [
        [0, 0],
        [1, 0],
      ],
      [
        [0, 1],
        [1, 1],
      ],
    ),
    null,
  );
});

test('a level photo gives back its camera: place, focal length, no roll', () => {
  const eye: Vec = [6, -5, 1.6];
  const { show } = camera(eye, [0.5, 0.5, 0.8], 1200);
  const match = matchOf(show)!;
  assert.ok(near(match.position, eye), `${match.position}`);
  assert.ok(Math.abs(match.focal - 1200) < 1e-6);
  assert.ok(Math.abs(match.roll) < 1e-9);
  assert.ok(near(match.forward, unit(sub([0.5, 0.5, 0.8], eye))));
});

test('a turned photo: the roll comes back, and the photo turned by it fits the level camera', () => {
  const [eye, target]: Vec[] = [
    [-4, -7, 2.5],
    [1, 1, 0.5],
  ];
  const roll = 0.07;
  const { show, showLevel } = camera(eye, target, 900, roll);
  const match = matchOf(show)!;
  assert.ok(near(match.position, eye));
  assert.ok(Math.abs(match.roll - roll) < 1e-9, `${match.roll}`);
  // canvas rotate(roll): (x, y) → (x cos − y sin, x sin + y cos)
  const point: Vec = [2, 1, 1.2];
  const [x, y] = show(point);
  const turned = [x * Math.cos(match.roll) - y * Math.sin(match.roll), x * Math.sin(match.roll) + y * Math.cos(match.roll)];
  assert.ok(near(turned, showLevel(point)), `${turned} vs ${showLevel(point)}`);
});

test('no camera from parallel lines', () => {
  assert.equal(
    solveMatch({
      red: [
        [
          [0, 0],
          [1, 0],
        ],
        [
          [0, 1],
          [1, 1],
        ],
      ],
      green: [
        [
          [0, 0],
          [-1, 0.2],
        ],
        [
          [0, 1],
          [-1, 0.9],
        ],
      ],
      origin: [0, 0],
      lengthPoint: [1, 0],
      length: 1,
    }),
    null,
  );
});
