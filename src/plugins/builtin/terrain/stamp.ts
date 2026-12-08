// Stamping a footprint into a terrain (as SketchUp's Sandbox "Stamp", with Landshape's transitions): inside the
// footprint the ground is flat at the given height, around it the terrain goes back to its own height over `offset` –
// as a straight slope (flare) or eased in and out (blend). Plain numbers, so scripts/checks/terrainStamp.check.mts
// runs it in node.

type Point2 = [number, number];
export type StampMode = 'flare' | 'blend';

export const pointInPolygon = ([x, y]: Point2, polygon: Point2[]) => {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i],
      [xj, yj] = polygon[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
};

const distanceToSegment = ([x, y]: Point2, [ax, ay]: Point2, [bx, by]: Point2) => {
  const dx = bx - ax,
    dy = by - ay;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
  return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
};

/** how far a point lies outside the polygons – 0 inside one */
export const distanceOutside = (point: Point2, polygons: Point2[][]) =>
  polygons.some((polygon) => pointInPolygon(point, polygon))
    ? 0
    : Math.min(
        ...polygons.flatMap((polygon) =>
          polygon.map((corner, index) => distanceToSegment(point, corner, polygon[(index + 1) % polygon.length])),
        ),
      );

/** the convex hull of points (counter-clockwise), for a footprint that has no face to stand on */
export const convexHull = (points: Point2[]): Point2[] => {
  const sorted = [...points].sort(([ax, ay], [bx, by]) => ax - bx || ay - by);
  const cross = (o: Point2, a: Point2, b: Point2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (list: Point2[]) => {
    const hull: Point2[] = [];
    for (const point of list) {
      while (hull.length >= 2 && cross(hull[hull.length - 2], hull[hull.length - 1], point) <= 0) {
        hull.pop();
      }
      hull.push(point);
    }
    return hull.slice(0, -1);
  };
  return sorted.length < 3 ? sorted : [...half(sorted), ...half([...sorted].reverse())];
};

/**
 * The grid's heights (row by row, `columns` × `rows` cells of `cellX` × `cellY` from the grid's own origin) with the
 * footprint stamped in at `height`. Returns a new array.
 */
export const stampHeights = (
  heights: number[],
  grid: { columns: number; rows: number; cellX: number; cellY: number },
  footprint: Point2[][],
  height: number,
  offset: number,
  mode: StampMode,
) =>
  heights.map((own, index) => {
    const i = index % (grid.columns + 1),
      j = Math.floor(index / (grid.columns + 1));
    const distance = distanceOutside([i * grid.cellX, j * grid.cellY], footprint);
    if (distance === 0) {
      return height;
    }
    if (offset <= 0 || distance >= offset) {
      return own;
    }
    const t = distance / offset;
    // blend eases out of the footprint and into the terrain; flare is a straight slope
    const weight = mode === 'blend' ? t * t * (3 - 2 * t) : t;
    return height + (own - height) * weight;
  });
