import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHumanData, shapeHuman, unpack } from '../src/data.ts';
import { BREAST_FIRMNESS, BREAST_SIZE, detailWeights, fromMhm, keepModifiers, mirrorOf, rangeOf, toMhm } from '../src/details.ts';
import { DEFAULT_VALUES, ageOf, targetWeights, valuesOf } from '../src/macro.ts';

const SLIDERS = JSON.parse(readFileSync(new URL('../src/sliders.json', import.meta.url), 'utf8')) as {
  tab: string;
  groups: { group: string; sliders: { mod: string; label: string }[] }[];
}[];
const KNOWN = new Set(SLIDERS.flatMap(({ groups }) => groups.flatMap(({ sliders }) => sliders.map(({ mod }) => mod))));
const near = (actual: number, expected: number, within = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≠ ${expected}`);

test('the slider list: seven tabs, every slider labelled, the mirrors of left and right sliders are sliders too', () => {
  assert.deepEqual(
    SLIDERS.map(({ tab }) => tab),
    ['Face', 'Torso', 'Arms and Legs', 'Gender', 'Measure', 'Body shapes', 'Asymmetry'],
  );
  assert.ok(KNOWN.size > 300);
  assert.ok(SLIDERS.every(({ groups }) => groups.every(({ sliders }) => sliders.every(({ label }) => label))));
  for (const mod of KNOWN) {
    const mirror = mirrorOf(mod);
    assert.ok(mirror === null || KNOWN.has(mirror), `${mod} → ${mirror}`);
  }
  assert.equal(mirrorOf('armslegs/r-hand-scale-decr|incr'), 'armslegs/l-hand-scale-decr|incr');
  assert.equal(mirrorOf('head/head-age-decr|incr'), null);
});

test('modifiers: unknown ones go, values stay in their range, defaults are left out', () => {
  assert.deepEqual(rangeOf('head/head-age-decr|incr'), [-1, 1]);
  assert.deepEqual(rangeOf('head/head-oval'), [0, 1]);
  assert.deepEqual(
    keepModifiers(
      { 'head/head-age-decr|incr': -3, 'head/head-oval': 0.4, nonsense: 1, 'head/head-fat-decr|incr': 0, [BREAST_SIZE]: 0.5 },
      KNOWN,
    ),
    { 'head/head-age-decr|incr': -1, 'head/head-oval': 0.4 },
  );
});

test('a pair slider weighs its min target below 0 and its max target above; a single one itself', () => {
  const weights = detailWeights(
    { 'head/head-age-decr|incr': -0.4, 'nose/nose-hump-decr|incr': 0.7, 'head/head-oval': 0.3 },
    DEFAULT_VALUES,
  );
  near(weights['head/head-age-decr'], 0.4);
  near(weights['nose/nose-hump-incr'], 0.7);
  near(weights['head/head-oval'], 0.3);
  assert.equal(weights['head/head-age-incr'], undefined);
});

test('the breast: nothing for a man, nothing at the average cup and firmness, the cup for a woman', () => {
  const man = valuesOf({ gender: 1 });
  assert.deepEqual(detailWeights({ [BREAST_SIZE]: 1 }, man), {});
  const woman = valuesOf({ gender: 0 });
  assert.deepEqual(detailWeights({}, woman), {});
  const big = detailWeights({ [BREAST_SIZE]: 1, [BREAST_FIRMNESS]: 0.5 }, woman);
  near(big['breast/female-young-averagemuscle-averageweight-maxcup-averagefirmness'], 1);
  near(
    Object.values(big).reduce((sum, share) => sum + share, 0),
    1,
  );
  // a baby has no breast targets
  assert.deepEqual(detailWeights({ [BREAST_SIZE]: 1 }, valuesOf({ gender: 0, age: 0 })), {});
});

test('.mhm: written and read back the same, MakeHuman names for the macros', () => {
  const values = valuesOf({ gender: 0.8, age: ageOf(40), weight: 0.7, african: 0.2, asian: 0.3, caucasian: 0.5 });
  const modifiers = { 'head/head-age-decr|incr': 0.25, 'breast/BreastSize': 0.8 };
  const text = toMhm('Anna  Beispiel', values, modifiers);
  assert.match(text, /^version v1\.1\.1$/m);
  assert.match(text, /^name Anna Beispiel$/m);
  assert.match(text, /^modifier macrodetails\/Gender 0\.800000$/m);
  assert.match(text, /^modifier macrodetails-universal\/Weight 0\.700000$/m);
  const back = fromMhm(text);
  assert.equal(back.name, 'Anna Beispiel');
  for (const key of Object.keys(values) as (keyof typeof values)[]) {
    near(back.values[key], values[key], 1e-6);
  }
  assert.deepEqual(back.modifiers, modifiers);
  // a file of MakeHuman's own, with lines this step does not know yet
  const theirs = fromMhm(
    'version v1.1.1\r\ntags woman\r\nmodifier macrodetails/Gender 0.000000\r\nmodifier nose/nose-hump-decr|incr -0.300000\r\nskinMaterial skins/default.mhmat\r\nclothes 1234',
  );
  assert.equal(theirs.values.gender, 0);
  assert.deepEqual(theirs.modifiers, { 'nose/nose-hump-decr|incr': -0.3 });
});

test('the packed details: every slider finds its targets, and they move the body', async () => {
  const read = async (file: string) => readHumanData(await unpack(new Blob([readFileSync(new URL(`../assets/${file}`, import.meta.url))])));
  const body = await read('makehuman.s3dh');
  const details = await read('details.s3dh');
  for (const [name, target] of details.targets) {
    body.targets.set(name, target);
  }
  const values = valuesOf({ gender: 0, muscle: 0.7 });
  for (const mod of KNOWN) {
    const [low, high] = rangeOf(mod);
    for (const value of [low, high]) {
      for (const name of Object.keys(detailWeights({ [mod]: value }, values))) {
        assert.ok(body.targets.has(name), `${mod} = ${value} needs ${name}`);
      }
    }
  }
  const plain = shapeHuman(body, targetWeights(values));
  const longNose = shapeHuman(body, { ...targetWeights(values), ...detailWeights({ 'nose/nose-scale-vert-decr|incr': 1 }, values) });
  let moved = 0;
  for (let k = 0; k < plain.length; k++) {
    moved = Math.max(moved, Math.abs(plain[k] - longNose[k]));
  }
  assert.ok(moved > 0.002 && moved < 0.05, `nose moved ${moved}`);
});
