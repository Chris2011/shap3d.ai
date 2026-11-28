import assert from 'node:assert/strict';
import { test } from 'node:test';
import { holeCentres, holeOutline, rowDirection, type Vec } from '../src/drilling.ts';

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
