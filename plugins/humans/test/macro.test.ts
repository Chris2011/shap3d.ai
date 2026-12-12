import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHumanData, shapeHuman, unpack } from '../src/data.ts';
import { DEFAULT_VALUES, ageOf, randomValues, targetWeights, valuesOf, yearsOf } from '../src/macro.ts';

const near = (actual: number, expected: number, within = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≠ ${expected}`);
const sum = (weights: Record<string, number>, wanted: (name: string) => boolean) =>
  Object.entries(weights)
    .filter(([name]) => wanted(name))
    .reduce((total, [, weight]) => total + weight, 0);

test('values stay within 0…1, wrong ones take the default, the origins add up to one', () => {
  const values = valuesOf({ gender: 3, age: -1, muscle: 'x', african: 1, asian: 0.5, caucasian: 0.5 });
  assert.equal(values.gender, 1);
  assert.equal(values.age, 0);
  assert.equal(values.muscle, 0.5);
  near(values.african, 0.5);
  near(values.african + values.asian + values.caucasian, 1);
  near(valuesOf({ african: 0, asian: 0, caucasian: 0 }).asian, 1 / 3);
});

test('years: 1, 11, 25 and 90 at the fixed points, and back', () => {
  assert.equal(yearsOf(0), 1);
  near(yearsOf(0.1875), 11);
  near(yearsOf(0.5), 25);
  near(yearsOf(1), 90);
  for (const years of [1, 5, 11, 18, 25, 40, 90]) {
    near(yearsOf(ageOf(years)), years, 1e-9);
  }
});

test('the default asks for the average body only – each kind of target adds up to its share', () => {
  const weights = targetWeights(DEFAULT_VALUES);
  // 25 years, average muscle and weight: half female, half male, young
  near(weights['universal-female-young-averagemuscle-averageweight'], 0.5);
  near(weights['universal-male-young-averagemuscle-averageweight'], 0.5);
  near(
    sum(weights, (name) => name.startsWith('universal-')),
    1,
  );
  near(
    sum(weights, (name) => /^(african|asian|caucasian)-/.test(name)),
    1,
  );
  near(weights['caucasian-male-young'], 1 / 6);
  // height and proportions at the middle: no target
  assert.equal(
    sum(weights, (name) => /height|proportions/.test(name)),
    0,
  );
});

test('an old, heavy, tall man: his targets and nothing female or young', () => {
  const weights = targetWeights(valuesOf({ gender: 1, age: 1, weight: 1, height: 1, proportions: 0, caucasian: 1, african: 0, asian: 0 }));
  near(weights['universal-male-old-averagemuscle-maxweight'], 1);
  near(weights['caucasian-male-old'], 1);
  near(weights['male-old-averagemuscle-maxweight-maxheight'], 1);
  near(weights['male-old-averagemuscle-maxweight-uncommonproportions'], 1);
  assert.ok(Object.keys(weights).every((name) => !/female|young|minheight/.test(name)));
});

test('between two ages and two muscles the weights blend', () => {
  const weights = targetWeights(valuesOf({ gender: 0, age: ageOf(18), muscle: 0.75 }));
  near(
    sum(weights, (name) => name.startsWith('universal-female-child')),
    0.5,
    1e-6,
  );
  near(
    sum(weights, (name) => name.startsWith('universal-female-young')),
    0.5,
    1e-6,
  );
  near(
    sum(weights, (name) => name.startsWith('universal-') && name.includes('maxmuscle')),
    0.5,
    1e-6,
  );
});

test('a random human is grown up and has every value in bounds', () => {
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  for (let k = 0; k < 50; k++) {
    const values = randomValues(random);
    assert.ok(yearsOf(values.age) >= 18 - 1e-9 && yearsOf(values.age) <= 70 + 1e-9);
    assert.ok(Object.values(values).every((value) => value >= 0 && value <= 1));
  }
});

test('the packed data: the body stands about 1.7 m, a tall man is taller, a child far smaller', async () => {
  const packed = readFileSync(new URL('../assets/makehuman.s3dh', import.meta.url));
  const data = readHumanData(await unpack(new Blob([packed])));
  assert.equal(data.positions.length / 3, 13380);
  assert.equal(data.targets.size, 348);
  assert.ok(Math.max(...data.triangles) < 13380);
  const heightOf = (values: Parameters<typeof valuesOf>[0]) => {
    const positions = shapeHuman(data, targetWeights(valuesOf(values)));
    let top = 0;
    for (let k = 2; k < positions.length; k += 3) {
      top = Math.max(top, positions[k]);
    }
    return top;
  };
  const average = heightOf({});
  assert.ok(average > 1.55 && average < 1.85, `average ${average}`);
  assert.ok(heightOf({ gender: 1, height: 1 }) > average + 0.1);
  assert.ok(heightOf({ age: ageOf(5) }) < average - 0.4);
});
