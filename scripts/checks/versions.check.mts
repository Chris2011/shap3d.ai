// Self-check of comparing a version with the model now – run with: node scripts/checks/versions.check.mts
import assert from 'node:assert/strict';
import { signed, statsChanges } from '../../src/core/versionStats.ts';

const then = { faces: 120, edges: 260, groups: 4, materials: 3 };
assert.deepEqual(statsChanges(then, then), [], 'the same model: nothing changed');
assert.deepEqual(statsChanges(then, { ...then, faces: 132, materials: 2 }), [
  { key: 'faces', before: 120, now: 132, change: 12 },
  { key: 'materials', before: 3, now: 2, change: -1 },
]);
assert.equal(signed(12), '+12');
assert.equal(signed(-3), '−3');
assert.equal(signed(0), '0');
console.log('versions: all checks passed');
