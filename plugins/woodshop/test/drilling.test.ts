import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holeCentres, holeOutline, pocketHole, POCKET, rowDirection, type Vec } from '../src/drilling.ts';

const close = (a: Vec, b: Vec) => a.every((value, index) => Math.abs(value - b[index]) < 1e-9);

test('a row of holes in the 32 mm system', () => {
  const centres = holeCentres([0.037, 0.1, 0], [1, 0, 0], 5, 0.032);
  assert.equal(centres.length, 5);
  assert.ok(close(centres[4], [0.037 + 4 * 0.032, 0.1, 0]));
  assert.equal(holeCentres([0, 0, 0], [1, 0, 0], 0, 0.032).length, 1, 'at least one hole');
});

test('the row runs along the board axis laid into the face – or the other axis when that one stands across it', () => {
  // the top face of a board lying flat: its length (x) lies in the face
  assert.ok(close(rowDirection([0, 0, 1], [1, 0, 0], [0, 1, 0]), [1, 0, 0]));
  // an end face (normal x): the length stands across it, so the row runs across the board
  assert.ok(close(rowDirection([1, 0, 0], [1, 0, 0], [0, 1, 0]), [0, 1, 0]));
});

test('a hole outline: on the face plane, the given radius round the centre', () => {
  const centre: Vec = [0.2, 0.3, 0.019];
  const outline = holeOutline(centre, [0, 0, 1], 0.004, 24);
  assert.equal(outline.length, 24);
  for (const point of outline) {
    assert.ok(Math.abs(point[2] - 0.019) < 1e-12, 'on the face');
    assert.ok(Math.abs(Math.hypot(point[0] - 0.2, point[1] - 0.3) - 0.004) < 1e-12, 'on the circle');
  }
  // on a side face too
  const side = holeOutline([0, 0.1, 0.01], [-1, 0, 0], 0.004, 12);
  assert.ok(side.every((point) => Math.abs(point[0]) < 1e-12));
});

test('a pocket hole: its mouth on the face, coming out in the middle of the end, the wide bore stopping short of it', () => {
  // an 18 mm board lying flat, its top face at z = 0.018, its end at x = 0.5; drilled from the top near that end
  const hole = pocketHole([0.3, 0.1, 0.018], [0, 0, 1], [1, 0, 0], 0.2, 0.018);
  assert.ok(Math.abs(hole.mouth[2] - 0.018) < 1e-12, 'the mouth on the face');
  assert.ok(close(hole.exit, [0.5, 0.1, 0.009]), JSON.stringify(hole.exit));
  // 15° to the face, out of the board upwards and away from the end
  assert.ok(Math.abs(hole.axis[2] - Math.sin((15 * Math.PI) / 180)) < 1e-12 && hole.axis[0] < 0);
  const run = 0.009 / Math.sin((15 * Math.PI) / 180);
  assert.ok(Math.abs(hole.depth - Math.hypot(...hole.exit.map((value, index) => value - hole.origin[index])) - 0.002) < 1e-12);
  assert.ok(hole.boreDepth < hole.depth - POCKET.tip + 1e-12 && run > POCKET.tip);
  // the bore's rim just clear of the face where the axis starts: as high as the radius times cos 15°
  assert.ok(Math.abs(hole.origin[2] - 0.018 - (POCKET.bore / 2) * Math.cos((15 * Math.PI) / 180)) < 1e-12);
});
