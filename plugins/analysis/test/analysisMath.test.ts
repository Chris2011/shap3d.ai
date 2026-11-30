import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cornerShading, DRAFT_COLOURS, draftAngle, draftColour, ramp, type AnalysisFace, type Vec } from '../src/analysisMath.ts';

const near = (a: number[], b: number[], tolerance = 1e-9) => a.every((value, index) => Math.abs(value - b[index]) < tolerance);
const unit = (v: Vec): Vec => {
  const size = Math.hypot(...v);
  return [v[0] / size, v[1] / size, v[2] / size];
};

test('draft: a top faces along the pull, a wall runs parallel, a wall tilted 3° has 3° of draft', () => {
  const up: Vec = [0, 0, 1];
  assert.ok(Math.abs(draftAngle(up, up) - 90) < 1e-9);
  assert.ok(Math.abs(draftAngle([1, 0, 0], up)) < 1e-9);
  const tilted = unit([Math.cos((3 * Math.PI) / 180), 0, Math.sin((3 * Math.PI) / 180)]);
  assert.ok(Math.abs(draftAngle(tilted, up) - 3) < 1e-9);
  assert.equal(draftColour(3, 1), DRAFT_COLOURS.along);
  assert.equal(draftColour(-3, 1), DRAFT_COLOURS.against);
  assert.equal(draftColour(0.5, 1), DRAFT_COLOURS.short);
});

test('ramp: blue at 0, red at 1', () => {
  const [r0, , b0] = ramp(0);
  const [r1, , b1] = ramp(1);
  assert.ok(b0 > r0 && r1 > b1);
});

test('corners: a gentle fold is smoothed and shows its bend, a sharp edge stays sharp and does not count', () => {
  // two faces meeting along the y axis at 10° (gentle), and a third at 90° from the first along x = 1
  const tilt = (10 * Math.PI) / 180;
  const faces: AnalysisFace[] = [
    { corners: [0, 0, 0, 1, 0, 0, 0, 1, 0], normal: [0, 0, 1] },
    { corners: [0, 0, 0, 0, 1, 0, -Math.cos(tilt), 0, Math.sin(tilt)], normal: unit([-Math.sin(tilt), 0, Math.cos(tilt)]) },
    { corners: [1, 0, 0, 1, 1, 0, 1, 0, -1], normal: [1, 0, 0] },
  ];
  const { normals, bends } = cornerShading(faces, 30);
  // the first face's corner at the origin: the gentle neighbour is averaged in, tilted 5°
  const first = normals.slice(0, 3);
  assert.ok(Math.abs((Math.acos(first[2]) * 180) / Math.PI - 5) < 1e-6, `${first}`);
  assert.ok(Math.abs(bends[0] - 10) < 1e-6);
  // its corner at (1,0,0) meets the sharp face: not smoothed, no bend – the edge is meant
  assert.ok(near(normals.slice(3, 6), [0, 0, 1]));
  assert.equal(bends[1], 0);
});
