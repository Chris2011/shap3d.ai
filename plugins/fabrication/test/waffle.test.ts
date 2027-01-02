import assert from 'node:assert/strict';
import { test } from 'node:test';
import { layoutPlates, sheetsSvg } from '../src/sheets.ts';
import { planeAxes, signedArea, type Axis, type Plate, type Point2 } from '../src/slicing.ts';
import { cutSlots, waffle } from '../src/waffle.ts';

const area = (outlines: Point2[][]) => outlines.reduce((sum, outline) => sum + signedArea(outline), 0);
const near = (value: number, wanted: number, what = '') => assert.ok(Math.abs(value - wanted) < 1e-9, `${what} ${value} ≠ ${wanted}`);

/** a surface over (i, j) as triangles facing out */
const surface = (at: (i: number, j: number) => number[], across: number, down: number) => {
  const triangles: number[] = [];
  for (let i = 0; i < across; i++) {
    for (let j = 0; j < down; j++) {
      const [p, q, r, s] = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
      triangles.push(...p, ...r, ...q, ...p, ...s, ...r);
    }
  }
  return triangles;
};
/** a ball of radius 0.1 around (0.02, 0.03, 0.01), stretched along x */
const ball = surface(
  (i, j) => {
    const [turn, tilt] = [((i % 24) * Math.PI) / 12, (j * Math.PI) / 16];
    const ring = j % 16 ? Math.sin(tilt) : 0;
    return [0.02 + 0.15 * ring * Math.cos(turn), 0.03 + 0.1 * ring * Math.sin(turn), 0.01 + 0.1 * Math.cos(tilt)];
  },
  24,
  16,
);
/** a box 0.3 × 0.2 × 0.1 */
const box = (() => {
  const corner = (index: number) => [index & 1 ? 0.3 : 0, index & 2 ? 0.2 : 0, index & 4 ? 0.1 : 0];
  const quads = ['0231', '4576', '0154', '2673', '0462', '1375'].map((quad) => [...quad].map(Number));
  return quads.flatMap(([a, b, c, d]) => [a, b, c, a, c, d].flatMap(corner));
})();

const inside = (outlines: Point2[][], [x, y]: Point2) => {
  let odd = false;
  for (const outline of outlines) {
    outline.forEach(([x1, y1], index) => {
      const [x2, y2] = outline[(index + 1) % outline.length];
      if (y1 > y !== y2 > y && x < x1 + ((x2 - x1) * (y - y1)) / (y2 - y1)) {
        odd = !odd;
      }
    });
  }
  return odd;
};
/** is the point of the model in the plate's plane solid */
const solid = (plate: Plate, point: number[]) => {
  const [, u, v] = planeAxes(plate.axis);
  return inside(plate.outlines, [point[u], point[v]]);
};

test('a slot from the top takes its width out, through a slanted edge too', () => {
  const square: Point2[][] = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ],
  ];
  const [slotted, ...rest] = cutSlots(square, [{ left: 0.4, right: 0.6, floor: 0.5 }]);
  assert.equal(rest.length, 0);
  assert.equal(slotted.length, 8);
  near(signedArea(slotted), 0.9);
  const wedge: Point2[][] = [
    [
      [0, 0],
      [1, 0],
      [1, 1],
    ],
  ];
  // over the slot the edge runs from 0.4 to 0.6
  near(area(cutSlots(wedge, [{ left: 0.4, right: 0.6, floor: 0.2 }])), 0.5 - 0.2 * 0.3);
  // all through: two pieces
  assert.equal(cutSlots(square, [{ left: 0.4, right: 0.6, floor: -1 }]).length, 2);
  // beside it: nothing changes
  near(area(cutSlots(square, [{ left: 2, right: 3, floor: 0.5 }])), 1);
});

test('a box: both stacks numbered through, each slotted half its height at every crossing', () => {
  for (const [axis, cross] of ['xy', 'yx', 'xz', 'zx', 'yz', 'zy'].map((pair) => [...pair] as [Axis, Axis])) {
    const plates = waffle(box, { axis, cross, spacing: 0.05, thickness: 0.004 });
    const size = { x: 0.3, y: 0.2, z: 0.1 };
    const count = { x: 6, y: 4, z: 2 };
    const third = [...'xyz'].find((name) => name !== axis && name !== cross) as Axis;
    assert.deepEqual(
      plates.map(({ number }) => number),
      Array.from({ length: count[axis] + count[cross] }, (_, index) => index + 1),
    );
    for (const plate of plates) {
      const other = plate.axis === axis ? cross : axis;
      near(area(plate.outlines), size[other] * size[third] - (count[other] * 0.004 * size[third]) / 2, `${axis}${cross}`);
      assert.equal(plate.outlines.length, 1);
      assert.ok(inside(plate.outlines, plate.mark!.at), 'the number lies on the plate, beside the slots');
    }
  }
});

test('a ball: where two plates meet, one of them is solid and never both', () => {
  const settings = { axis: 'x', cross: 'y', spacing: 0.03, thickness: 0.004 } as const;
  const plates = waffle(ball, settings);
  const whole = [...waffle(ball, { ...settings, cross: '' }), ...waffle(ball, { ...settings, axis: 'y', cross: '' })];
  assert.equal(plates.length, whole.length);
  const [first, second] = (['x', 'y'] as const).map((axis) => plates.filter((plate) => plate.axis === axis));
  let met = 0;
  for (const a of first) {
    for (const b of second) {
      // over the whole thickness of both
      for (const side of [-0.0019, 0, 0.0019]) {
        for (let z = -0.0895; z < 0.11; z += 0.005) {
          const [inA, inB] = [solid(a, [a.at, b.at + side, z]), solid(b, [a.at + side, b.at, z])];
          assert.ok(!(inA && inB), `both at ${a.number}/${b.number}, ${z}`);
          if (side === 0 && solid(whole[a.number - 1], [a.at, b.at, z])) {
            assert.ok(inA || inB, `a hole at ${a.number}/${b.number}, ${z}`);
            met++;
          }
        }
      }
    }
  }
  assert.ok(met > 500, `${met} points`);
});

test('one stack stays as it was; material as thick as the spacing gives no plates, nor do too many', () => {
  const settings = { axis: 'z', cross: '', spacing: 0.02, thickness: 0.004 } as const;
  assert.equal(waffle(box, settings).length, 5);
  assert.deepEqual(waffle(box, { ...settings, cross: 'z' }), waffle(box, settings));
  assert.deepEqual(waffle(box, { ...settings, cross: 'x', thickness: 0.02 }), []);
  assert.deepEqual(waffle(box, { ...settings, cross: 'x', spacing: 0.0025, thickness: 0.001 }), []);
});

test('the number is written beside the slots, no bigger than the room there', () => {
  const plates = waffle(box, { axis: 'x', cross: 'y', spacing: 0.0667, thickness: 0.004 });
  const sheet = { width: 0.6, height: 0.4, gap: 0.005 };
  const layout = layoutPlates(plates, sheet);
  const svg = sheetsSvg(layout, sheet, String);
  const [, x] = /<text x="([\d.]+)"/.exec(svg)!;
  const { plate, dx } = layout.placed[0];
  near(Number(x), Math.round((plate.mark!.at[0] + dx) * 1e5) / 100);
  assert.equal(plates.filter((candidate) => candidate.axis === 'y').length, 3, 'a slot in the middle');
});
