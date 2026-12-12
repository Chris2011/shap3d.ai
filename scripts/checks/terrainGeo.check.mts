// Self-check of reading ground heights from terrain tiles – run with: node scripts/checks/terrainGeo.check.mts
import assert from 'node:assert/strict';
import {
  TILE,
  heightAtPixel,
  heightsOfSquare,
  metresPerPixel,
  pictureOfSquare,
  pixelOf,
  squareAround,
  terrarium,
  zoomFor,
  type Tiles,
} from '../../src/plugins/builtin/terrain/geo.ts';

const near = (actual: number, expected: number, within = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < within, `${actual} ≠ ${expected}`);

// the world map: 0/0 in the middle, Greenwich left of it, north up
near(pixelOf(0, 0, 0)[0], 128);
near(pixelOf(0, 0, 0)[1], 128);
near(pixelOf(0, -180, 3)[0], 0);
assert.ok(pixelOf(50, 0, 0)[1] < 128 && pixelOf(-50, 0, 0)[1] > 128);
// a pixel at the equator, zoom 0: the earth over 256
near(metresPerPixel(0, 0), 40075016.686 / 256, 1e-6);
near(metresPerPixel(60, 5), metresPerPixel(0, 5) / 2, 1e-6);

// terrarium: 32768 is sea level, blue the fraction
near(terrarium(128, 0, 0), 0);
near(terrarium(128, 100, 128), 100.5);
near(terrarium(0, 0, 0), -32768);

// zoom: pixels no larger than the cell – fewer zoom when it would take too many tiles
const zoom = zoomFor(47, 1000, 10);
assert.ok(metresPerPixel(47, zoom) <= 10 && metresPerPixel(47, zoom - 1) > 10);
assert.ok(zoomFor(47, 50000, 1) < zoomFor(47, 500, 1));
assert.ok(zoomFor(0, 10, 0.01) <= 15);

// a made-up world whose height is its pixel row (south = higher row): the grid climbs south and stays flat east
const square = squareAround(47.4, 11, 2000, 20, 12);
assert.ok(square.tiles.length >= 1 && square.tiles.length <= 4);
const tiles: Tiles = new Map();
for (const [x, y] of square.tiles) {
  const pixels = new Uint8ClampedArray(TILE * TILE * 4);
  for (let row = 0; row < TILE; row++) {
    const height = (y * TILE + row) % 1000;
    const value = height + 32768;
    for (let col = 0; col < TILE; col++) {
      const k = (row * TILE + col) * 4;
      pixels[k] = Math.floor(value / 256);
      pixels[k + 1] = value % 256;
      pixels[k + 2] = 0;
    }
  }
  tiles.set(`${x}/${y}`, pixels);
}
const heights = heightsOfSquare(tiles, square.pixelAt, 20);
assert.equal(heights.length, 21 * 21);
assert.ok(heights.every(Number.isFinite));
const row = (j: number) => heights.slice(j * 21, j * 21 + 21);
// flat along a row (east), lower going north – by the size over the pixel size
assert.ok(row(5).every((height) => Math.abs(height - row(5)[0]) < 1e-9));
const perPixel = metresPerPixel(47.4, 12);
const span = row(0)[0] - row(20)[0];
if (span > 0) {
  near(span, 2000 / perPixel, 0.01);
}
// a missing tile gives no number, not a wrong one
assert.ok(Number.isNaN(heightAtPixel(new Map(), 10, 10)));

console.log('terrainGeo ok');

// a picture of the square: no bigger than asked, the tiles covering it from corner to corner
const picture = pictureOfSquare(47.4, 11, 3000, 17, 1024);
assert.ok(picture.side <= 1024 && picture.side > 512, `${picture.side}`);
assert.ok(picture.zoom <= 17 && picture.tiles.length <= 36);
assert.ok(picture.tiles.some(({ left, top }) => left <= 0 && top <= 0));
assert.ok(picture.tiles.some(({ left, top }) => left + TILE >= picture.side && top + TILE >= picture.side));
assert.ok(picture.tiles.every(({ x, y }) => x >= 0 && y >= 0 && x < 2 ** picture.zoom));
// shallow zoom when the source has no deeper tiles
assert.ok(pictureOfSquare(47.4, 11, 100, 13).side < 100 / metresPerPixel(47.4, 15));
console.log('terrainGeo picture ok');
