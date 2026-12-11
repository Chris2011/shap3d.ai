// Self-check of scattering over a terrain – run with: node scripts/checks/terrainScatter.check.mts
import assert from 'node:assert/strict';
import { randomFrom, rayOnGround, scatterAround, scatterOver } from '../../src/plugins/builtin/terrain/scatter.ts';

type P2 = [number, number];
const near = (actual: number, expected: number, within = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≠ ${expected}`);
const gap = (points: P2[]) => {
  let least = Infinity;
  points.forEach(([x, y], n) => points.slice(0, n).forEach(([px, py]) => (least = Math.min(least, Math.hypot(x - px, y - py)))));
  return least;
};

// the same seed, the same numbers – all of them between 0 and 1
const numbers = Array.from({ length: 1000 }, randomFrom(7));
assert.deepEqual(Array.from({ length: 1000 }, randomFrom(7)), numbers);
assert.notDeepEqual(Array.from({ length: 1000 }, randomFrom(8)), numbers);
assert.ok(numbers.every((n) => n >= 0 && n < 1));
near(numbers.reduce((a, b) => a + b) / 1000, 0.5, 0.05);

// a dab: within the brush, the distance kept, thinner towards the rim
const random = randomFrom(1);
const places = scatterAround([50, 50], 20, 1, [], random);
const out = places.map(([x, y]) => Math.hypot(x - 50, y - 50));
assert.ok(places.length > 100);
assert.ok(out.every((distance) => distance <= 20));
assert.ok(gap(places) >= 1);
const inner = out.filter((distance) => distance < 10).length / 100,
  rim = out.filter((distance) => distance > 17).length / (400 - 289);
assert.ok(inner > rim * 1.5, `${inner} ${rim}`);
// again and again over the same place: full some day, the distance still kept
let all = places;
for (let n = 0; n < 40; n++) {
  all = [...all, ...scatterAround([50, 50], 20, 1, all, random)];
}
assert.ok(gap(all) >= 1);
assert.ok(scatterAround([50, 50], 20, 1, all, random).length < 20);
// not where it is not allowed
assert.ok(scatterAround([0, 0], 10, 1, [], random, (x) => x > 0).every(([x]) => x > 0));

// all over a rectangle
const field = scatterOver(40, 20, 2, [[10, 10]], random);
assert.ok(field.length > 80 && field.every(([x, y]) => x >= 0 && x <= 40 && y >= 0 && y <= 20));
assert.ok(gap([...field, [10, 10]]) >= 2);

// a ray on a slope z = x / 10 of 20 × 10 m: from above, slanting, from the side, past it and from below
const size = { width: 20, depth: 10, low: 0, high: 2 };
const slope = (x: number) => x / 10;
const hit = rayOnGround([5, 5, 50], [0, 0, -1], size, slope)!;
near(hit[0], 5);
near(hit[2], 0.5);
const slanting = rayOnGround([-10, 5, 10], [1, 0, -0.5], size, slope)!;
near(slanting[2], slanting[0] / 10);
near(slanting[0], 50 / 6); // 10 − (x + 10) / 2 = x / 10
assert.equal(rayOnGround([5, 50, 50], [0, 0, -1], size, slope), null);
assert.equal(rayOnGround([5, 5, -5], [0, 0, 1], size, slope), null);
assert.equal(rayOnGround([5, 5, 50], [0, 0, 1], size, slope), null);
// flat ground has no height at all
near(rayOnGround([5, 5, 50], [0.1, 0, -1], { ...size, high: 0 }, () => 0)![0], 10);

console.log('terrainScatter ok');
