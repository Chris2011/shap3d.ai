// A place on earth as ground heights: the open "Terrain Tiles" (Mapzen/AWS, terrarium PNGs in Web Mercator) read for a
// square around a latitude/longitude. Pure numbers – the fetching is in placeCommand.ts.

/** pixels along one side of a tile */
export const TILE = 256;
/** the deepest zoom the tiles have */
export const MAX_ZOOM = 15;
const EARTH = 40075016.686; // metres round the equator

/** where a latitude/longitude lies at a zoom, in pixels of the whole world map from its north-west corner */
export const pixelOf = (lat: number, lon: number, zoom: number): [number, number] => {
  const size = TILE * 2 ** zoom;
  const sin = Math.sin((lat * Math.PI) / 180);
  return [((lon + 180) / 360) * size, (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * size];
};

/** metres on the ground one pixel covers at a latitude and zoom (east and north alike – Mercator keeps angles) */
export const metresPerPixel = (lat: number, zoom: number) => (EARTH * Math.cos((lat * Math.PI) / 180)) / (TILE * 2 ** zoom);

/** the zoom whose pixels are at most `cell` metres – fewer when the square would need more than `maxTiles` tiles */
export const zoomFor = (lat: number, size: number, cell: number, maxTiles = 16) => {
  let zoom = Math.max(0, Math.min(MAX_ZOOM, Math.ceil(Math.log2((EARTH * Math.cos((lat * Math.PI) / 180)) / (TILE * cell)))));
  while (zoom > 0 && (size / metresPerPixel(lat, zoom) / TILE + 1) ** 2 > maxTiles) {
    zoom--;
  }
  return zoom;
};

/** the height (m above sea) a terrarium pixel stands for */
export const terrarium = (red: number, green: number, blue: number) => red * 256 + green + blue / 256 - 32768;

/** the square of `size` metres around the place, with `count` cells a side: the tiles it needs and where its points lie */
export const squareAround = (lat: number, lon: number, size: number, count: number, zoom: number) => {
  const [centreX, centreY] = pixelOf(lat, lon, zoom);
  const perPixel = metresPerPixel(lat, zoom);
  // grid point (i, j): east and north of the south-west corner
  const pixelAt = (i: number, j: number): [number, number] => [
    centreX + (-size / 2 + (i * size) / count) / perPixel,
    centreY - (-size / 2 + (j * size) / count) / perPixel,
  ];
  const [west, north] = pixelAt(0, count),
    [east, south] = pixelAt(count, 0);
  const last = 2 ** zoom - 1;
  const tiles: [number, number][] = [];
  for (let y = Math.max(0, Math.floor((north - 1) / TILE)); y <= Math.min(last, Math.floor((south + 1) / TILE)); y++) {
    for (let x = Math.floor((west - 1) / TILE); x <= Math.floor((east + 1) / TILE); x++) {
      tiles.push([x, y]);
    }
  }
  return { tiles, pixelAt };
};

/** one tile's pixels (RGBA, TILE × TILE), keyed "x/y" – x as asked, wrapped round the date line when fetched */
export type Tiles = Map<string, ArrayLike<number>>;

/** the height at a world-map pixel, between its four neighbours */
export const heightAtPixel = (tiles: Tiles, px: number, py: number) => {
  const at = (x: number, y: number) => {
    const tile = tiles.get(`${Math.floor(x / TILE)}/${Math.floor(y / TILE)}`);
    if (!tile) {
      return NaN;
    }
    const k = ((((y % TILE) + TILE) % TILE) * TILE + (((x % TILE) + TILE) % TILE)) * 4;
    return terrarium(tile[k], tile[k + 1], tile[k + 2]);
  };
  // pixel centres at .5
  const x = px - 0.5,
    y = py - 0.5;
  const x0 = Math.floor(x),
    y0 = Math.floor(y);
  const fx = x - x0,
    fy = y - y0;
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
};

/** the grid's heights (row-major, south row first) above sea */
export const heightsOfSquare = (tiles: Tiles, pixelAt: (i: number, j: number) => [number, number], count: number) => {
  const heights: number[] = [];
  for (let j = 0; j <= count; j++) {
    for (let i = 0; i <= count; i++) {
      heights.push(heightAtPixel(tiles, ...pixelAt(i, j)));
    }
  }
  return heights;
};

/**
 * the picture of the square of `size` metres around the place from map tiles: the deepest zoom up to `maxZoom` whose
 * picture is at most `limit` pixels a side, the tiles, and where each goes on the picture (north at the top)
 */
export const pictureOfSquare = (lat: number, lon: number, size: number, maxZoom: number, limit = 2048) => {
  let zoom = maxZoom;
  while (zoom > 0 && size / metresPerPixel(lat, zoom) > limit) {
    zoom--;
  }
  const [centreX, centreY] = pixelOf(lat, lon, zoom);
  const side = size / metresPerPixel(lat, zoom);
  const west = centreX - side / 2,
    north = centreY - side / 2;
  const last = 2 ** zoom - 1;
  const tiles: { x: number; y: number; left: number; top: number }[] = [];
  for (let y = Math.max(0, Math.floor(north / TILE)); y <= Math.min(last, Math.floor((north + side) / TILE)); y++) {
    for (let x = Math.floor(west / TILE); x <= Math.floor((west + side) / TILE); x++) {
      tiles.push({ x: ((x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom, y, left: x * TILE - west, top: y * TILE - north });
    }
  }
  return { zoom, side: Math.max(1, Math.round(side)), tiles };
};
