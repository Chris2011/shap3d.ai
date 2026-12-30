// Self-check of Ted's lip sync – run with: node --experimental-strip-types scripts/checks/tedSpeech.check.mts
import assert from 'node:assert/strict';
import { mouthAt, secondsOf, soundsOf } from '../../src/plugins/builtin/ted/speech.ts';
import { mouthOf, sentencesOf } from '../../src/plugins/builtin/ted/voice.ts';
import { spelled } from '../../src/plugins/builtin/ted/voiceModel.ts';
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

// read aloud: sentence by sentence
assert.deepEqual(sentencesOf('Tippe 1.200 z. B. für 1,2 m! Fertig?'), ['Tippe 1.200 z. B. für 1,2 m!', 'Fertig?']);
assert.deepEqual(sentencesOf('Eins, zwei. Drei'), ['Eins, zwei.', 'Drei']);
assert.deepEqual(sentencesOf(' … '), []);
// his mouth goes with the sound: on while he speaks, still and shut in a pause
const rate = 1000;
const wave = Float32Array.from({ length: 3000 }, (_, index) => (index >= 1000 && index < 2000 ? 0 : Math.sin(index)));
const { said, loud } = mouthOf(wave, rate);
assert.equal(said.length, 150);
assert.ok(loud[10] > 0.9 && loud[75] === 0);
assert.ok(Math.abs(said[60] - 0.5) < 0.02 && said[60] === said[90] && said.at(-1)! > 0.999);
assert.equal(spelled('Schieb [M] – 5 m', 'de'), `<de>${'Schieb M - 5 m'.normalize('NFKD')}.</de>`);
assert.equal(spelled('Fertig?', 'de'), '<de>Fertig?</de>');
console.log('tedSpeech ok');
