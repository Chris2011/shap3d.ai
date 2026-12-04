// Self-check of the sketch solver – run with: node scripts/checks/sketch.check.mts
import assert from 'node:assert/strict';
import {
  arcCentresOf,
  arcsOf,
  isArc,
  loopConstraint,
  loopsOf,
  sketchAgain,
  sketchOfOutline,
  solveSketch,
  tangentConstraint,
  withConstraint,
  withLength,
  withoutConstraint,
  type Point2,
  type Sketch,
} from '../../src/core/sketch.ts';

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

// conditions set by hand: the triangle's second side gives up its length and is made as long as the first
const second = triangle.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 1);
const equal = withConstraint(withoutConstraint(triangle, second), { kind: 'equal', lines: [0, 1] }) as Sketch;
assert.equal(typeof equal, 'object');
const sideLength = (sketch: Sketch, line: number) => {
  const [a, b] = sketch.lines[line].map((point) => sketch.points[point]);
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};
assert.ok(Math.abs(sideLength(equal, 0) - sideLength(equal, 1)) < 1e-6);
// what already holds is refused as redundant (the rectangle's opposite sides are parallel by its right angles)
assert.equal(withConstraint(rectangle, { kind: 'parallel', lines: [0, 2] }), 'redundant');
// what cannot hold with the rest: the third side given back a length longer than the other two together
assert.equal(withConstraint(withoutConstraint(triangle, third), { kind: 'length', line: 2, value: 100 }), 'conflict');
// a length taken away and set again elsewhere: the rectangle's height given instead of its width
const freer = withoutConstraint(rectangle, width);
const height = withConstraint(freer, { kind: 'length', line: 0, value: 2.5 });
assert.equal(typeof height, 'object');
assert.ok(Math.abs(sideLength(height as Sketch, 0) - 2.5) < 1e-6);

// a plate 4 × 2 with a square hole and a round one: the hole keeps its shape and place when the plate gets wider
const round: Point2[] = Array.from({ length: 24 }, (_, index) => [
  3 + 0.3 * Math.cos((index * Math.PI) / 12),
  1 + 0.3 * Math.sin((index * Math.PI) / 12),
]);
const plate = sketchOfOutline(
  [
    [0, 0],
    [4, 0],
    [4, 2],
    [0, 2],
  ],
  [
    [
      [0.5, 0.5],
      [1.5, 0.5],
      [1.5, 1.5],
      [0.5, 1.5],
    ],
    round,
  ],
);
assert.equal(plate.holes!.length, 2);
assert.equal(plate.lines.length, 4 + 4 + 24);
const plateLengths = plate.constraints.filter((constraint) => constraint.kind === 'length');
assert.deepEqual(
  plateLengths.map((constraint) => (constraint as { line: number }).line),
  [0, 1, 4, 5],
  'two for the plate, two for the square hole, none for the round one',
);
const widerPlate = withLength(
  plate,
  plate.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 0),
  5,
)!;
assert.ok(near(widerPlate.points.slice(4, 8), plate.points.slice(4, 8)), 'the square hole stays');
assert.ok(near(widerPlate.points.slice(8, 32), round), 'the round hole stays');
const hole = withLength(
  plate,
  plate.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 4),
  0.6,
)!;
assert.ok(Math.abs(sideLength(hole, 4) - 0.6) < 1e-6 && Math.abs(sideLength(hole, 0) - 4) < 1e-6, 'the hole changes, the plate not');

// the square hole's place: its corner 0.5 m right of and above the plate's – moved to 1 m right, it keeps its size
const placeX = plate.constraints.findIndex((constraint) => constraint.kind === 'distanceX');
assert.ok(placeX >= 0 && plate.constraints.some((constraint) => constraint.kind === 'distanceY'), 'the hole has its place');
assert.equal((plate.constraints[placeX] as { value: number }).value, 0.5);
const moved = withLength(plate, placeX, 1)!;
assert.ok(
  near(moved.points.slice(4, 8), [
    [1, 0.5],
    [2, 0.5],
    [2, 1.5],
    [1, 1.5],
  ]),
  JSON.stringify(moved.points.slice(4, 8)),
);
assert.ok(near(moved.points.slice(0, 4), plate.points.slice(0, 4)), 'the plate stays');

// the round hole is a circle about its centre (the point after its corners): its diameter and its place change it
const circle = plate.constraints.findIndex((constraint) => constraint.kind === 'circle');
assert.ok(circle >= 0, 'the round hole is a circle');
assert.ok(Math.abs((plate.constraints[circle] as { value: number }).value - 0.3) < 1e-9);
const centrePlace = plate.constraints.findIndex((constraint) => constraint.kind === 'distanceX' && constraint.points[1] === 32);
assert.ok(centrePlace >= 0, 'the round hole has its place: its centre');
const biggerHole = withLength(plate, circle, 0.45)!;
assert.ok(
  biggerHole.points.slice(8, 32).every(([x, y]) => Math.abs(Math.hypot(x - 3, y - 1) - 0.45) < 1e-6),
  'every corner on the bigger circle, the centre where it was',
);
const shifted = withLength(plate, centrePlace, 2.5)!;
assert.ok(
  near(
    shifted.points.slice(8, 32),
    round.map(([x, y]) => [x - 0.5, y] as Point2),
  ),
  'moved whole, still round',
);

// taken away and given back from the form: the round hole's diameter and the square hole's place, at what they are
const noCircle = withoutConstraint(plate, circle);
const circleAgain = loopConstraint(noCircle, 'circle', 2);
assert.equal(circleAgain.kind, 'circle');
assert.ok(Math.abs((circleAgain as { value: number }).value - 0.3) < 1e-9 && (circleAgain as { centre: number }).centre === 32);
assert.equal(typeof withConstraint(noCircle, circleAgain), 'object');
const noPlace = withoutConstraint(plate, placeX);
const placeAgain = loopConstraint(noPlace, 'distanceX', 1);
assert.deepEqual(placeAgain, { kind: 'distanceX', points: [0, 4], value: 0.5 });
assert.equal(typeof withConstraint(noPlace, placeAgain), 'object');
assert.equal(withConstraint(plate, loopConstraint(plate, 'distanceX', 1)), 'redundant', 'a place set twice');
// measured from corner 2 instead (bottom right): the square hole follows that corner when the plate gets wider
const fromRight = loopConstraint(noPlace, 'distanceX', 1, 1);
assert.deepEqual(fromRight, { kind: 'distanceX', points: [1, 4], value: -3.5 });
const heldRight = withConstraint(noPlace, fromRight) as Sketch;
const widerRight = withLength(
  heldRight,
  heldRight.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 0),
  5,
)!;
assert.ok(
  Math.abs(widerRight.points[4][0] - 1.5) < 1e-6 && Math.abs(widerRight.points[1][0] - 5) < 1e-6,
  JSON.stringify(widerRight.points[4]),
);
assert.deepEqual(
  loopsOf(plate).map((loop) => loop.length),
  [4, 4, 24],
);

// drawn anew: the rectangle's top right corner cut off – the bottom keeps its length 2, the new sides get theirs
const cut = sketchAgain(rectangle, [
  [0, 0],
  [2, 0],
  [2, 0.5],
  [1.5, 1],
  [0, 1],
]);
assert.ok(
  cut.constraints.some((constraint) => constraint.kind === 'length' && constraint.line === 0 && constraint.value === 2),
  JSON.stringify(cut.constraints),
);
assert.ok(
  cut.constraints.some((constraint) => constraint.kind === 'length' && constraint.line === 2),
  'the cut has its length',
);
assert.ok(solveSketch(cut).solved);
// as fixed as the rectangle was: every point decided (a fixed point counts twice)
const rows = (sketch: Sketch) => sketch.constraints.reduce((sum, constraint) => sum + (constraint.kind === 'fixed' ? 2 : 1), 0);
assert.equal(rows(cut), 2 * cut.points.length);
// the top made longer: the cut keeps its length and turns, the bottom stays
const longerTop = withLength(
  cut,
  cut.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === 3),
  1.6,
)!;
assert.ok(longerTop && Math.abs(sideLength(longerTop, 0) - 2) < 1e-6 && Math.abs(sideLength(longerTop, 2) - Math.SQRT1_2) < 1e-6);
// the outline read from another corner: still the one fixed point, the old one
const turned = sketchAgain(rectangle, [
  [2, 0.5],
  [1.5, 1],
  [0, 1],
  [0, 0],
  [2, 0],
]);
assert.equal(rows(turned), 2 * turned.points.length, JSON.stringify(turned.constraints));
assert.deepEqual(
  turned.constraints.filter((constraint) => constraint.kind === 'fixed'),
  [{ kind: 'fixed', point: 3, at: [0, 0] }],
);
// what was left free stays free: the width taken away, drawn again as it was – no length comes back on the bottom
const again = sketchAgain(freer, rectangle.points);
assert.ok(
  !again.constraints.some((constraint) => constraint.kind === 'length' && constraint.line === 0),
  JSON.stringify(again.constraints),
);
assert.equal(again.constraints.length, freer.constraints.length);

console.log('sketch ok');

// a rectangle 4 × 2 with every corner rounded (r = 0.5, 6 sides each): four arcs with their radius, the straight sides
// tangent to them – a bigger radius keeps the arcs round and the sides tangent
const rounded: Point2[] = [];
for (const [cx, cy, from] of [
  [3.5, 0.5, -90],
  [3.5, 1.5, 0],
  [0.5, 1.5, 90],
  [0.5, 0.5, 180],
]) {
  for (let step = 0; step <= 6; step++) {
    const angle = ((from + 15 * step) * Math.PI) / 180;
    rounded.push([cx + 0.5 * Math.cos(angle), cy + 0.5 * Math.sin(angle)]);
  }
}
assert.deepEqual(
  arcsOf(rounded).map((run) => run.length),
  [6, 6, 6, 6],
);
assert.deepEqual(arcsOf(rectangle.points), [], 'a rectangle has no arcs');
const roundedSketch = sketchOfOutline(rounded);
const arcs = roundedSketch.constraints.filter((constraint) => constraint.kind === 'circle');
assert.equal(arcs.length, 4);
assert.ok(arcs.every((arc) => isArc(roundedSketch, arc) && Math.abs((arc as { value: number }).value - 0.5) < 1e-9));
assert.equal(roundedSketch.constraints.filter((constraint) => constraint.kind === 'tangent').length, 8);
const firstArc = roundedSketch.constraints.findIndex((constraint) => constraint.kind === 'circle');
const roomier = withLength(roundedSketch, firstArc, 0.8)!;
assert.ok(roomier, 'a bigger radius fits');
const arc = roomier.constraints[firstArc] as { centre: number; points: number[] };
assert.ok(
  arc.points.every(
    (point) =>
      Math.abs(
        Math.hypot(roomier.points[point][0] - roomier.points[arc.centre][0], roomier.points[point][1] - roomier.points[arc.centre][1]) -
          0.8,
      ) < 1e-6,
  ),
  'the arc on its bigger circle',
);
assert.ok(solveSketch(roomier).solved, 'every condition holds, the tangents too');

// a tangent taken away and set again from the form: the side and the arc's centre are enough, the point is where they meet
const centres = arcCentresOf(roundedSketch);
assert.equal(centres.length, 4);
const tangent = roundedSketch.constraints.findIndex((constraint) => constraint.kind === 'tangent');
const given = roundedSketch.constraints[tangent] as { line: number; centre: number; point: number };
const untangent = withoutConstraint(roundedSketch, tangent);
assert.deepEqual(tangentConstraint(untangent, given.line, given.centre), roundedSketch.constraints[tangent]);
assert.equal(typeof withConstraint(untangent, tangentConstraint(untangent, given.line, given.centre)!), 'object');
assert.equal(
  tangentConstraint(
    roundedSketch,
    given.line,
    centres.find(
      (centre) =>
        centre !== given.centre &&
        roundedSketch.constraints.every(
          (constraint) => constraint.kind !== 'tangent' || constraint.line !== given.line || constraint.centre !== centre,
        ),
    )!,
  ),
  null,
  'a side that does not end on that arc',
);

console.log('arcs ok');
