// Self-check of OpenStreetMap buildings on a placed terrain – run with: node scripts/checks/terrainOsm.check.mts
import assert from 'node:assert/strict';
import { buildingsFrom, buildingsQuery, heightOf, latLonOf, pixelOf, squareOf } from '../../src/plugins/builtin/terrain/geo.ts';

const near = (actual: number, expected: number, within = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≠ ${expected}`);

// latLonOf undoes pixelOf
for (const [lat, lon] of [
  [48.1374, 11.5755],
  [-33.86, 151.2],
  [0, 0],
]) {
  const [back, forth] = latLonOf(...pixelOf(lat, lon, 17), 17);
  near(back, lat, 1e-9);
  near(forth, lon, 1e-9);
}

// the square: its centre in the middle, its corners on the bounds, north and east the right way, metres true
const { bounds, toLocal } = squareOf(48.1374, 11.5755, 600);
const [south, west, north, east] = bounds;
assert.ok(south < 48.1374 && north > 48.1374 && west < 11.5755 && east > 11.5755);
near(toLocal(48.1374, 11.5755)[0], 300, 1e-6);
near(toLocal(48.1374, 11.5755)[1], 300, 1e-6);
near(toLocal(south, west)[0], 0, 1e-6);
near(toLocal(north, east)[1], 600, 1e-6);
// 0.001° of latitude is about 111 m
near(toLocal(48.1384, 11.5755)[1] - 300, 111.2, 0.5);
assert.match(buildingsQuery(bounds), /^\[out:json\].*way\["building"\]\(48\.\d+,11\.\d+,48\.\d+,11\.\d+\);out tags geom;$/);

// heights: the tag, levels, roof levels, feet, else the fallback
assert.equal(heightOf({ height: '12.5' }), 12.5);
assert.equal(heightOf({ height: '12,5 m' }), 12.5);
near(heightOf({ height: '40 ft' }), 12.192);
assert.equal(heightOf({ 'building:levels': '4' }), 12);
assert.equal(heightOf({ 'building:levels': '4', 'roof:levels': '1' }), 15);
assert.equal(heightOf({ building: 'yes' }), 6);
assert.equal(heightOf(undefined, 9), 9);

// an answer: a clockwise closed way comes counter-clockwise and open; one outside, a sliver and a stub are left out
const way = (points: [number, number][], tags: Record<string, string> = { building: 'yes' }) => ({
  type: 'way',
  tags,
  geometry: points.map(([lat, lon]) => ({ lat, lon })),
});
const answer = {
  elements: [
    way(
      [
        [48.1374, 11.5755],
        [48.1375, 11.5755],
        [48.1375, 11.5757],
        [48.1374, 11.5757],
        [48.1374, 11.5755],
      ],
      { building: 'yes', 'building:levels': '5', name: 'Rathaus' },
    ),
    way([
      [48.2, 11.5755],
      [48.2001, 11.5755],
      [48.2001, 11.5757],
      [48.2, 11.5755],
    ]),
    way([
      [48.1374, 11.5755],
      [48.1374, 11.57551],
      [48.1374, 11.57552],
      [48.1374, 11.5755],
    ]),
    way([[48.1374, 11.5755]]),
    { type: 'node' },
  ],
};
const found = buildingsFrom(answer, toLocal, 600);
assert.equal(found.length, 1);
const [hall] = found;
assert.equal(hall.ring.length, 4);
assert.equal(hall.height, 15);
assert.equal(hall.name, 'Rathaus');
const area = hall.ring.reduce((sum, [x, y], k) => {
  const [nx, ny] = hall.ring[(k + 1) % 4];
  return sum + x * ny - nx * y;
}, 0);
assert.ok(area > 0);
// about 15 m × 11 m
near(area / 2, 15 * 11.1, 20);
assert.deepEqual(buildingsFrom(null, toLocal, 600), []);

console.log('terrainOsm ok');
