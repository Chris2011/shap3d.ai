import assert from 'node:assert/strict';
import { arcPoints, lineTextLayout, pointAlong, polylineLength } from '../../plugins/layout/src/lineTypes.ts';

// a 100 mm line, 0.35 mm wide, with "G": dashes and gaps fill it exactly, the texts sit in the gaps
const layout = lineTextLayout(100, 0.35, 'G')!;
assert.ok(layout.offsets.length >= 3);
const period = layout.dash + layout.gap;
layout.offsets.forEach((offset, index) => assert.ok(Math.abs(offset - (index * period + layout.dash + layout.gap / 2)) < 1e-9));
assert.ok(100 - layout.offsets.length * period >= layout.size * 4 - 1e-9, 'the line ends on a dash');

// too short or no text: a plain line
assert.equal(lineTextLayout(5, 0.35, 'G'), null);
assert.equal(lineTextLayout(100, 0.35, '  '), null);

// texts read upright: a line drawn right to left is turned round
assert.equal(
  pointAlong(
    [
      [10, 0],
      [0, 0],
    ],
    5,
  ).angle,
  0,
);
assert.deepEqual(
  pointAlong(
    [
      [0, 0],
      [0, 10],
      [10, 10],
    ],
    15,
  ),
  { x: 5, y: 10, angle: 0 },
);

// a quarter arc of radius 10 is about 15.7 mm long
assert.ok(Math.abs(polylineLength(arcPoints({ cx: 0, cy: 0, r: 10, start: 0, end: 90 })) - (Math.PI * 10) / 2) < 0.02);

console.log('layout line text ok');
