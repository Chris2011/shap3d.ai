// Self-check of the sketch solver – run with: node scripts/checks/sketch.check.mts
import assert from 'node:assert/strict';
import { sketchOfOutline, solveSketch, withLength, type Point2 } from '../../src/core/sketch.ts';

const near = (actual: Point2[], expected: Point2[]) =>
  actual.every(([x, y], index) => Math.abs(x - expected[index][0]) < 1e-6 && Math.abs(y - expected[index][1]) < 1e-6);

// a rectangle 2 × 1: fixed corner, four sides horizontal or vertical, two lengths – not four
const rectangle = sketchOfOutline([
  [0, 0],
  [2, 0],
  [2, 1],
  [0, 1],
]);
const kinds = rectangle.constraints.map((constraint) => constraint.kind);
assert.equal(kinds.filter((kind) => kind === 'length').length, 2, kinds.join());
assert.ok(solveSketch(rectangle).solved);

// the width made 3: it stays a rectangle, the corner at the origin stays
const width = rectangle.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 0);
const wider = withLength(rectangle, width, 3)!;
assert.ok(
  near(wider.points, [
    [0, 0],
    [3, 0],
    [3, 1],
    [0, 1],
  ]),
  JSON.stringify(wider.points),
);

// an L-shape: changing one leg keeps every corner square and every other length
const ell = sketchOfOutline([
  [0, 0],
  [3, 0],
  [3, 1],
  [1, 1],
  [1, 2],
  [0, 2],
]);
const leg = ell.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 1);
assert.ok(leg >= 0, 'the second side has a length');
const taller = withLength(ell, leg, 1.5)!;
assert.ok(taller, 'solved');
const sides = taller.lines.map(([a, b]) => [taller.points[b][0] - taller.points[a][0], taller.points[b][1] - taller.points[a][1]]);
assert.ok(
  sides.every(([x, y]) => Math.abs(x) < 1e-6 || Math.abs(y) < 1e-6),
  'still only horizontal and vertical sides',
);
assert.ok(Math.abs(Math.hypot(...sides[1]) - 1.5) < 1e-6);
assert.ok(Math.abs(Math.hypot(...sides[0]) - 3) < 1e-6, 'the bottom keeps its length');

// a triangle at a slant: no sides to hold straight, all three lengths; one changed, the others stay
const triangle = sketchOfOutline([
  [0, 0],
  [4, 1],
  [1, 3],
]);
const first = triangle.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 0);
const bigger = withLength(triangle, first, 5)!;
const lengths = bigger.lines.map(([a, b]) =>
  Math.hypot(bigger.points[b][0] - bigger.points[a][0], bigger.points[b][1] - bigger.points[a][1]),
);
assert.ok(
  Math.abs(lengths[0] - 5) < 1e-6 && Math.abs(lengths[1] - Math.hypot(3, 2)) < 1e-6 && Math.abs(lengths[2] - Math.hypot(1, 3)) < 1e-6,
);

// what cannot be: a triangle side longer than the other two together
const third = triangle.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 2);
assert.equal(withLength(triangle, third, 100), null);

console.log('sketch ok');
