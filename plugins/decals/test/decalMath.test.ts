import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decalFrame, decalPoint, over, picturePlace, type Vec } from '../src/decalMath.ts';

const near = (a: number[], b: number[], tolerance = 1e-9) => a.every((value, index) => Math.abs(value - b[index]) < tolerance);

test('on a wall facing −y the decal stands upright: right along +x, up along +z', () => {
  const frame = decalFrame([0, 0, 1], [0, -1, 0], 0.4, 0.2);
  assert.ok(near(frame.right, [1, 0, 0]) && near(frame.up, [0, 0, 1]), `${frame.right} ${frame.up}`);
});

test('on a floor its up runs along y; a turn of 90° puts its up along −x', () => {
  const frame = decalFrame([0, 0, 0], [0, 0, 1], 1, 1);
  assert.ok(near(frame.up, [0, 1, 0]));
  assert.ok(near(decalFrame([0, 0, 0], [0, 0, 1], 1, 1, 90).up, [-1, 0, 0]));
});

test('points map to the picture: centre in the middle, top left at 0,0, outside or too deep nothing', () => {
  const frame = decalFrame([0, 0, 1], [0, -1, 0], 0.4, 0.2);
  assert.deepEqual(decalPoint(frame, [0, 0, 1], 0.1), [0.5, 0.5]);
  assert.ok(near(decalPoint(frame, [-0.2, 0, 1.1], 0.1)!, [0, 0]));
  // a curved surface bends away: 3 cm behind the plane still counts
  assert.ok(near(decalPoint(frame, [0.1, 0.03, 1], 0.1)!, [0.75, 0.5]));
  assert.equal(decalPoint(frame, [0.3, 0, 1], 0.1), null);
  assert.equal(decalPoint(frame, [0, 0.5, 1], 0.1), null);
});

test('laying colours over: see-through keeps the base, solid replaces it, half mixes', () => {
  const base: Vec = [200, 100, 0];
  assert.deepEqual(over(base, [0, 0, 255, 0]), [200, 100, 0]);
  assert.deepEqual(over(base, [0, 0, 255, 255]), [0, 0, 255]);
  assert.ok(near(over(base, [0, 0, 255, 127.5]), [100, 50, 127.5]));
});

test('a picture a face brought along is read where the face shows it', () => {
  // turned by a quarter and shrunk: u grows with the height, v shrinks along the face; the first corners lie on a line
  const [along, across] = [
    [0, 1, 2, 2, 0],
    [0, 0, 0, 1, 1],
  ];
  const uv = along.flatMap((x, corner) => [0.1 + across[corner] * 0.5, 0.9 - x * 0.25]);
  const place = picturePlace(along, across, uv)!;
  assert.ok(near(place(0.5, 0.5), [0.35, 0.775]), `${place(0.5, 0.5)}`);
  assert.equal(picturePlace([0, 1, 2], [0, 0, 0], [0, 0, 1, 0, 1, 1]), null);
});
