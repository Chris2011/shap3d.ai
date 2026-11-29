import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyMatrix, cutLines, floorNormal, levelMatrix, type Vec } from '../src/scanMath.ts';

const close = (a: Vec, b: Vec, tolerance = 1e-9) => a.every((value, index) => Math.abs(value - b[index]) < tolerance);

test('three floor points: the normal points up, whichever way they were picked', () => {
  assert.ok(close(floorNormal([0, 0, 0], [1, 0, 0], [0, 1, 0])!, [0, 0, 1]));
  assert.ok(close(floorNormal([0, 0, 0], [0, 1, 0], [1, 0, 0])!, [0, 0, 1]));
  assert.equal(floorNormal([0, 0, 0], [1, 1, 1], [2, 2, 2]), null);
});

test('a tilted floor is turned flat onto the ground, about the first point', () => {
  // a floor tilted 30° about the x axis, lifted to z = 2
  const tilt = Math.PI / 6;
  const onFloor = (u: number, v: number): Vec => [u + 3, v * Math.cos(tilt) + 1, v * Math.sin(tilt) + 2];
  const [a, b, c] = [onFloor(0, 0), onFloor(2, 0), onFloor(0, 2)];
  const m = levelMatrix(a, b, c)!;
  for (const point of [a, b, c, onFloor(1.5, -0.7)]) {
    assert.ok(Math.abs(applyMatrix(m, point)[2]) < 1e-9, `${point} not on the ground`);
  }
  // the first point keeps its place across the ground, distances stay
  const [la, lb, lc] = [a, b, c].map((point) => applyMatrix(m, point));
  assert.ok(close(la, [a[0], a[1], 0]));
  assert.ok(Math.abs(Math.hypot(lb[0] - la[0], lb[1] - la[1]) - 2) < 1e-9 && Math.abs(Math.hypot(lc[0] - la[0], lc[1] - la[1]) - 2) < 1e-9);
  // a flat floor only drops
  assert.ok(close(applyMatrix(levelMatrix([1, 1, 5], [2, 1, 5], [1, 2, 5])!, [4, 4, 6]), [4, 4, 1]));
});

test('a height cuts the triangles into joined lines – closed round a box, open over a gap', () => {
  // the four sides of a 2 × 1 box from z 0 to 1, two triangles each, no top or bottom
  const corner = (x: number, y: number, z: number) => [x, y, z];
  const side = (a: number[], b: number[]) => [
    ...corner(a[0], a[1], 0),
    ...corner(b[0], b[1], 0),
    ...corner(b[0], b[1], 1),
    ...corner(a[0], a[1], 0),
    ...corner(b[0], b[1], 1),
    ...corner(a[0], a[1], 1),
  ];
  const ring = [side([0, 0], [2, 0]), side([2, 0], [2, 1]), side([2, 1], [0, 1]), side([0, 1], [0, 0])].flat();
  const [line] = cutLines(ring, 0.5);
  assert.equal(cutLines(ring, 0.5).length, 1);
  assert.deepEqual(line[0], line[line.length - 1], 'closed round');
  const span = (axis: 0 | 1) => Math.max(...line.map((point) => point[axis])) - Math.min(...line.map((point) => point[axis]));
  assert.ok(Math.abs(span(0) - 2) < 1e-9 && Math.abs(span(1) - 1) < 1e-9);
  // one side missing: one open line along the other three
  const open = cutLines(ring.slice(18), 0.5);
  assert.equal(open.length, 1);
  assert.notDeepEqual(open[0][0], open[0][open[0].length - 1]);
  assert.deepEqual(cutLines(ring, 3), []);
});
