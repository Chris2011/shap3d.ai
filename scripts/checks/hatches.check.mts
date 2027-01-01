// Which pattern a section shows: the material's own, else the model's; unknown ones from newer versions are plain.
// Run: node --experimental-strip-types scripts/checks/hatches.check.mts
import assert from 'node:assert/strict';
import { cutHatch } from '../../src/engine/hatches.ts';

assert.equal(cutHatch(undefined, 'diagonal'), 'diagonal');
assert.equal(cutHatch({}, 'diagonal'), 'diagonal');
assert.equal(cutHatch({ hatch: 'concrete' }, 'diagonal'), 'concrete');
assert.equal(cutHatch({ hatch: 'solid' }, 'diagonal'), 'solid', 'plain on purpose');
assert.equal(cutHatch({ hatch: 'from the future' }, 'diagonal'), 'solid');
assert.equal(cutHatch(undefined, undefined), 'solid');
console.log('hatches ok');
