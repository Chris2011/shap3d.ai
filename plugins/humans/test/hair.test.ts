import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHumanData, shapeHuman, unpack } from '../src/data.ts';
import { BEARDS, growHair, keepHair, STYLES } from '../src/hair.ts';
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
    beard: '',
    beardLength: 0,
    brows: 0,
  });
  assert.equal(keepHair(null), undefined);
  assert.equal(keepHair({ style: 'toString' }), undefined);
  assert.equal(keepHair({ length: 0.1 })!.style, 'short');
  // a bald head is hair only with something in the face
  assert.equal(keepHair({ style: 'bald' }), undefined);
  assert.equal(keepHair({ beard: 'full' })!.style, 'bald');
  assert.equal(keepHair({ beard: 'full' })!.beardLength, BEARDS.full);
  assert.equal(keepHair({ beard: 'toString', style: 'short' })!.beard, '');
});

test('every style: whole faces, shares of 1, few enough faces, the same strands every time', () => {
  const all = [...Object.keys(STYLES).map((style) => ({ style, brows: 0.5 })), ...Object.keys(BEARDS).map((beard) => ({ beard }))];
  for (const given of all) {
    const { vertices, faces, faceUvs, refs } = grow(given);
    assert.ok(faces.length > 200 && faces.length <= 18000, `${JSON.stringify(given)}: ${faces.length}`);
    assert.equal(refs.length, vertices.length);
    assert.equal(faceUvs.length, faces.length);
    assert.ok(faces.every((face) => face.every((vertex) => vertex < vertices.length)));
    assert.ok(vertices.every((vertex) => vertex.every(Number.isFinite)));
    assert.ok(faceUvs.every((uvs) => uvs.every((value) => value >= 0 && value <= 1)));
    assert.ok(refs.every((list) => Math.abs(list.reduce((sum, [, share]) => sum + share, 0) - 1) < 1e-9));
    assert.deepEqual(grow(given).vertices, vertices);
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

test('beards and eyebrows: lips, eyes and nose stay free, sides alike, a child too', () => {
  for (const values of [{}, { age: 0.2, height: 0.3 }, { gender: 1, age: 0.9 }]) {
    const vertices = shaped(values);
    const rest = body.positions;
    for (const beard of Object.keys(BEARDS)) {
      const { vertices: hairs, refs } = grow({ beard, beardLength: 0.02 }, vertices);
      // where the hairs are rooted, on the mesh before any slider
      const roots = refs.map((list) => [0, 1, 2].map((axis) => list.reduce((sum, [k, share]) => sum + rest[k * 3 + axis] * share, 0)));
      assert.ok(
        roots.every(([, y, z]) => z < 0.75 && y < -0.06),
        beard,
      );
      assert.ok(!roots.some(([x, , z]) => Math.hypot(x / 0.025, (z - 0.6605) / 0.0095) < 1), `${beard} on the lips`);
      const left = hairs.filter(([x]) => x > 0).length / hairs.length;
      assert.ok(left > 0.42 && left < 0.58, `${beard}: ${left}`);
    }
    const { refs } = grow({ brows: 1 }, vertices);
    const high = refs.map((list) => list.reduce((sum, [k, share]) => sum + rest[k * 3 + 2] * share, 0));
    assert.ok(Math.min(...high) > 0.735 && Math.max(...high) < 0.755);
  }
});

test('a ponytail is gathered at the back and hangs free of the face', () => {
  const vertices = shaped();
  const top = Math.max(...vertices.map(([, , z]) => z));
  const hairs = grow({ style: 'ponytail', length: 0.4 }, vertices).vertices;
  const lowest = hairs.filter(([, , z]) => z < top - 0.25);
  assert.ok(lowest.length > 500);
  assert.ok(lowest.every(([x, y]) => Math.abs(x) < 0.1 && y > 0));
});
