import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHumanData, readHumanMap, unpack } from '../src/data.ts';
import { mapSkin, paintSkin, skinPlace, skinTone } from '../src/skinPaint.ts';

const unpacked = async (name: string) => unpack(new Blob([readFileSync(new URL(`../assets/${name}`, import.meta.url))]));
const plain = { red: 0, lips: 0, areola: 0, pale: 0, patch: 0.5 };

test('places on the body: lips, cheeks, palms and soles – the same left and right', () => {
  const front: [number, number, number] = [0, -1, 0];
  assert.ok(skinPlace([0.005, -0.15, 0.665], front).lips > 0.9);
  assert.equal(skinPlace([0.005, -0.15, 0.69], front).lips, 0);
  assert.equal(skinPlace([0, -0.15, 0.3], front).lips, 0);
  assert.ok(skinPlace([0.045, -0.115, 0.69], front).red > 0.35);
  assert.equal(skinPlace([0.2, 0, -0.8], [0, 0, -1]).pale, 1);
  assert.equal(skinPlace([0.2, 0, -0.75], [0, 0, 1]).pale, 0);
  for (const side of [1, -1]) {
    assert.ok(skinPlace([0.45 * side, -0.25, 0.2], [-0.9 * side, 0.2, -0.4]).pale > 0.9);
    assert.equal(skinPlace([0.45 * side, -0.25, 0.2], [0.9 * side, -0.2, 0.4]).pale, 0);
  }
});

test('tones: the plain place is the colour, lips redder, palms of dark skin lighter', () => {
  const light: [number, number, number] = [236, 196, 171];
  const dark: [number, number, number] = [92, 58, 42];
  assert.deepEqual(skinTone(light, plain), light);
  const lips = skinTone(light, { ...plain, lips: 1 });
  assert.ok(lips[0] - lips[1] > light[0] - light[1] + 30);
  const gain = (colour: typeof light) => skinTone(colour, { ...plain, pale: 1 })[1] - colour[1];
  assert.ok(gain(dark) > 30 && gain(light) < gain(dark) / 2);
});

test('the picture covers the body and stays near the colour', async () => {
  const body = readHumanData(await unpacked('makehuman.s3dh'));
  const { uvs } = readHumanMap(await unpacked('map.s3dh'));
  const map = mapSkin({ positions: body.positions, triangles: body.triangles, uvs }, 256);
  const share = map.covered.reduce((sum, value) => sum + (value ? 1 : 0), 0) / map.covered.length;
  assert.ok(share > 0.4 && share < 0.95, `${share}`);
  const pixels = paintSkin(map, '#ecc4ab');
  let sum = 0;
  for (let k = 0; k < pixels.length; k += 4) {
    sum += pixels[k];
    assert.equal(pixels[k + 3], 255);
  }
  assert.ok(Math.abs(sum / (pixels.length / 4) - 0xec) < 10);
});
