// Self-check of when Ted calls a body "not closed" – run with: node scripts/checks/tedCheck.check.mts
import assert from 'node:assert/strict';
import { nearlyClosed } from '../../src/plugins/builtin/ted/closed.ts';
import type { PrintCheck } from '../../src/core/printCheck.ts';

const check = (open: number, crowded = 0): PrintCheck => ({
  openEdges: Array.from({ length: open }, (_, index): [number, number] => [index, index + 1]),
  crowdedEdges: Array.from({ length: crowded }, (_, index): [number, number] => [index, index + 1]),
  flippedFaces: [],
  overhangFaces: [],
  overhangArea: 0,
});

// a box with its lid missing: 4 of 12 edges open – a hole in a body
assert.equal(nearlyClosed(check(4), 12), true);
// a box with one missing corner face … two open of twelve
assert.equal(nearlyClosed(check(2), 12), true);
// a closed body
assert.equal(nearlyClosed(check(0), 12), false);
// a flat figure: every edge open – drawn that way
assert.equal(nearlyClosed(check(40), 40), false);
// a closed body with an edge shared by three faces
assert.equal(nearlyClosed(check(0, 1), 15), true);

console.log('ted check ok');
