// Self-check of Ted's lip sync – run with: node --experimental-strip-types scripts/checks/tedSpeech.check.mts
import assert from 'node:assert/strict';
import { mouthAt, secondsOf, soundsOf } from '../../src/plugins/builtin/ted/speech.ts';
import { isLowerLip, jawShare } from '../../src/plugins/builtin/ted/tedMouth.ts';

assert.deepEqual(soundsOf('Mama'), ['rest', 'M', 'A', 'M', 'A', 'rest']);
assert.deepEqual(soundsOf('Schöne, Lampe!'), ['rest', 'SH', 'O', 'S', 'E', 'rest', 'L', 'A', 'M', 'E', 'rest']);
assert.deepEqual(soundsOf('Tür'), soundsOf('Tur'), 'an umlaut has the lips of its letter');
assert.deepEqual(soundsOf('باب'), ['rest', 'M', 'A', 'M', 'rest'], 'Arabic too');
assert.deepEqual(soundsOf(''), ['rest']);
assert.deepEqual(soundsOf('→ ✓'), ['rest'], 'signs are not spoken');
assert.ok(soundsOf('Lampe '.repeat(500)).length <= 91, 'long texts are cut short');

// each sound is met exactly – above all the closed lips of an m
const sounds = soundsOf('Mama');
const step = secondsOf(sounds) / (sounds.length - 1);
assert.ok(mouthAt(sounds, step).press! > 0.999 && (mouthAt(sounds, step).open ?? 0) < 0.001);
assert.ok(mouthAt(sounds, 2 * step).open! > 0.74);
assert.deepEqual(mouthAt(sounds, 99), {});
assert.deepEqual(mouthAt([], 0), {});

// the lips part in the middle and hold together at the corners and beside them
assert.ok(isLowerLip(0.014, 0.045) && !isLowerLip(0.014, 0.05));
assert.equal(jawShare(0.0142, 0.0471, true) - jawShare(0.0142, 0.0471, false), 1);
for (const x of [-0.0388, 0.0672, -0.06]) {
  assert.equal(jawShare(x, 0.058, true), jawShare(x, 0.058, false));
}
console.log('tedSpeech ok');
