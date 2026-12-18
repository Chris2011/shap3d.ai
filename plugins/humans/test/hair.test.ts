import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHumanData, shapeHuman, unpack } from '../src/data.ts';
import { growHair, keepHair, STYLES } from '../src/hair.ts';
import { DEFAULT_VALUES, targetWeights } from '../src/macro.ts';

type Vec3 = [number, number, number];
const body = readHumanData(await unpack(new Blob([readFileSync(new URL('../assets/makehuman.s3dh', import.meta.url))])));
const shaped = (values = {}) => {
  const flat = shapeHuman(body, targetWeights({ ...DEFAULT_VALUES, ...values }));
  return Array.from({ length: flat.length / 3 }, (_, k): Vec3 => [flat[k * 3], flat[k * 3 + 1], flat[k * 3 + 2]]);
};
const grow = (given: Parameters<typeof keepHair>[0], vertices = shaped()) =>
  growHair(keepHair(given)!, body.positions, body.triangles, vertices);

test('settings: the style gives what is missing, numbers stay in range, no style is no hair', () => {
  assert.deepEqual(keepHair({ style: 'long', length: 9, curl: -1, colour: 'red' }), {
    style: 'long',
    colour: '#3b2417',
    length: 0.8,
    curl: 0,
    volume: STYLES.long.volume,
    fringe: false,
  });
  assert.equal(keepHair(null), undefined);
  assert.equal(keepHair({ style: 'toString' }), undefined);
  assert.equal(keepHair({ length: 0.1 })!.style, 'short');
});

test('every style: whole faces, shares of 1, few enough faces, the same strands every time', () => {
  for (const style of Object.keys(STYLES)) {
    const { vertices, faces, faceUvs, refs } = grow({ style });
    assert.ok(faces.length > 300 && faces.length <= 16000, `${style}: ${faces.length}`);
    assert.equal(refs.length, vertices.length);
    assert.equal(faceUvs.length, faces.length);
    assert.ok(faces.every((face) => face.every((vertex) => vertex < vertices.length)));
    assert.ok(vertices.every((vertex) => vertex.every(Number.isFinite)));
    assert.ok(faceUvs.every((uvs) => uvs.every((value) => value >= 0 && value <= 1)));
    assert.ok(refs.every((list) => Math.abs(list.reduce((sum, [, share]) => sum + share, 0) - 1) < 1e-9));
    assert.deepEqual(grow({ style }).vertices, vertices);
  }
});

test('long hair hangs as long as it should, follows a child and lets the face free', () => {
  for (const values of [{}, { age: 0.2, height: 0.3 }]) {
    const vertices = shaped(values);
    const top = Math.max(...vertices.map(([, , z]) => z));
    const hair = grow({ style: 'long', length: 0.4 }, vertices).vertices;
    const lowest = Math.min(...hair.map(([, , z]) => z));
    assert.ok(top - lowest > 0.35 && top - lowest < 0.6, `${top - lowest}`);
    // nothing in front of eyes, nose and mouth
    const front = Math.min(...vertices.filter(([x, , z]) => Math.abs(x) < 0.03 && z > top - 0.2).map(([, y]) => y));
    const inFace = hair.filter(([x, y, z]) => Math.abs(x) < 0.03 && y < front + 0.03 && z < top - 0.09 && z > top - 0.2);
    assert.ok(inFace.length < 10, `${inFace.length} points in the face`);
  }
});
