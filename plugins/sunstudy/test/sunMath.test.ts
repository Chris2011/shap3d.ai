import assert from 'node:assert/strict';
import { test } from 'node:test';
import { daylight, subdivide, sunColour, sunDirection } from '../src/sunMath.ts';

const near = (a: number, b: number, tolerance = 1e-9) => Math.abs(a - b) < tolerance;

test('noon: the sun stands in the south, at 90° − latitude + declination', () => {
  // March (declination near 0 in the app's model of the year), latitude 48°
  const [x, y, z] = sunDirection(12, 3, 48, 0)!;
  assert.ok(near(x, 0, 1e-9) && y < 0, 'south');
  const altitude = (Math.asin(z) * 180) / Math.PI;
  assert.ok(Math.abs(altitude - 42) < 3, `altitude ${altitude}`);
  // June higher, December lower
  assert.ok(sunDirection(12, 6, 48, 0)![2] > z && sunDirection(12, 12, 48, 0)![2] < z);
});

test('morning sun from the east, evening from the west; none at night', () => {
  assert.ok(sunDirection(8, 6, 48, 0)![0] > 0.3);
  assert.ok(sunDirection(16, 6, 48, 0)![0] < -0.3);
  assert.equal(sunDirection(0, 6, 48, 0), null);
});

test('north turns the sun with it: north 90° lies along +x, so the noon sun stands on −x', () => {
  // north 90°: north lies along +x (clockwise from green), so south is −x
  const [x, y] = sunDirection(12, 3, 48, 90)!;
  assert.ok(x < -0.5 && near(y, 0, 1e-9), `${x} ${y}`);
});

test('long summer days, short winter days; the equator about 12 h', () => {
  assert.ok(daylight(6, 48, 0.25) > 15 && daylight(12, 48, 0.25) < 9);
  assert.ok(Math.abs(daylight(3, 0, 0.25) - 12) <= 0.5);
});

test('colours: blue for none, red for all, green in between', () => {
  const [r0, g0, b0] = sunColour(0);
  const [r1, g1, b1] = sunColour(1);
  const [, gHalf] = sunColour(0.5);
  assert.ok(b0 > r0 && b0 > g0);
  assert.ok(r1 > g1 && r1 > b1);
  assert.ok(gHalf > 0.6);
});

test('triangles are split until their sides are short enough, keeping their area', () => {
  const big = [0, 0, 0, 4, 0, 0, 0, 4, 0];
  const fine = subdivide(big, 1);
  const area = (list: number[]) => {
    let total = 0;
    for (let i = 0; i < list.length; i += 9) {
      const [ux, uy, vx, vy] = [list[i + 3] - list[i], list[i + 4] - list[i + 1], list[i + 6] - list[i], list[i + 7] - list[i + 1]];
      total += Math.abs(ux * vy - uy * vx) / 2;
    }
    return total;
  };
  assert.ok(Math.abs(area(fine) - 8) < 1e-9);
  // sides of 4·√2 need three halvings to get under 1: 4³ = 64 triangles
  assert.equal(fine.length / 9, 64);
  assert.ok(subdivide(big, 0.001, 100).length / 9 <= 256, 'the limit holds');
});
