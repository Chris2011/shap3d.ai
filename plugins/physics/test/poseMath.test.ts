import assert from 'node:assert/strict';
import { test } from 'node:test';
import { alongLine, turnAbout, withinLimits } from '../src/poseMath.ts';

test('turns about an axis: a quarter turn each way, signed by the axis', () => {
  assert.ok(Math.abs(turnAbout([1, 0, 0], [0, 1, 0], [0, 0, 1]) - 90) < 1e-9);
  assert.ok(Math.abs(turnAbout([1, 0, 0], [0, -1, 0], [0, 0, 1]) + 90) < 1e-9);
  assert.ok(Math.abs(turnAbout([1, 0, 0], [0, 1, 0], [0, 0, -1]) + 90) < 1e-9);
  // lengths do not matter
  assert.ok(Math.abs(turnAbout([2, 0, 0], [3, 3, 0], [0, 0, 1]) - 45) < 1e-9);
});

test('along a line: the ray passing over it at x = 2 gives t = 2; a ray along it gives nothing', () => {
  assert.ok(Math.abs(alongLine([0, 0, 0], [1, 0, 0], [2, -5, 3], [0, 1, 0])! - 2) < 1e-9);
  assert.equal(alongLine([0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 0]), null);
});

test('limits hold either end, and missing ones do not', () => {
  assert.equal(withinLimits(120, 0, 110), 110);
  assert.equal(withinLimits(-5, 0, 110), 0);
  assert.equal(withinLimits(50, 0, 110), 50);
  assert.equal(withinLimits(500), 500);
});
