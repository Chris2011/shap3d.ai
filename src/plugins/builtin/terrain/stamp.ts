// Stamping a footprint into a terrain (as SketchUp's Sandbox "Stamp", with Landshape's transitions): inside the
// footprint the ground is flat at the given height, around it the terrain goes back to its own height over `offset` –
// as a straight slope (flare) or eased in and out (blend). Plain numbers, so scripts/checks/terrainStamp.check.mts
// runs it in node.

export type Point2 = [number, number];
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

// ------------------------------------------------------------------ outlines (bounding a terrain, maskCommand.ts)
export const polygonArea = (polygon: Point2[]) =>
  polygon.reduce((sum, [x, y], index) => {
    const [nextX, nextY] = polygon[(index + 1) % polygon.length];
    return sum + (x * nextY - nextX * y) / 2;
  }, 0);

/**
 * The closed loops that lines (of two points) make, in any order and direction. A line given twice is no boundary –
 * the common side of two faces; lines that lead nowhere are left out.
 */
export const loopsOf = (lines: Point2[][]): Point2[][] => {
  const points = new Map<string, Point2>();
  const keyOf = ([x, y]: Point2) => {
    const key = `${Math.round(x * 1e4)},${Math.round(y * 1e4)}`;
    points.set(key, points.get(key) ?? [x, y]);
    return key;
  };
  const left = new Map<string, Set<string>>();
  const toggle = (from: string, to: string) => {
    const next = left.get(from) ?? new Set();
    left.set(from, next);
    if (!next.delete(to)) {
      next.add(to);
    }
  };
  for (const [start, end] of lines) {
    const from = keyOf(start),
      to = keyOf(end);
    if (from !== to) {
      toggle(from, to);
      toggle(to, from);
    }
  }
  const loops: Point2[][] = [];
  for (const [first, firstNext] of left) {
    while (firstNext.size) {
      const path = [first];
      let here = first;
      for (;;) {
        const [next] = left.get(here)!;
        if (next === undefined) {
          break; // a dead end – no loop
        }
        left.get(here)!.delete(next);
        left.get(next)!.delete(here);
        here = next;
        // the way has met itself: that part is a loop, what led there goes on being looked at
        const seen = path.indexOf(here);
        if (seen >= 0) {
          loops.push(path.splice(seen).map((key) => points.get(key)!));
          if (!path.length) {
            break;
          }
        }
        path.push(here);
      }
    }
  }
  return loops.filter((loop) => loop.length >= 3 && Math.abs(polygonArea(loop)) > 1e-6);
};

/** inside the mask: in one outline, but not in a hole in it (and again on an island in the hole) */
export const insideMask = (point: Point2, mask: Point2[][]) => mask.filter((polygon) => pointInPolygon(point, polygon)).length % 2 === 1;

/** a mask's outlines, each with its holes */
export const regionsOf = (mask: Point2[][]) => {
  // the middle of a side, not a corner: that is where loops may touch each other
  const on = ([[ax, ay], [bx, by]]: Point2[]): Point2 => [(ax + bx) / 2, (ay + by) / 2];
  const around = (loop: Point2[]) => mask.filter((other) => other !== loop && pointInPolygon(on(loop), other));
  const depths = new Map(mask.map((loop) => [loop, around(loop).length]));
  return mask
    .filter((loop) => depths.get(loop)! % 2 === 0)
    .map((outer) => ({
      outer,
      holes: mask.filter((loop) => depths.get(loop) === depths.get(outer)! + 1 && pointInPolygon(on(loop), outer)),
    }));
};

/** the part of a convex polygon in space that lies over a triangle of the plan (either way round) – maybe nothing */
export const clipConvex = (polygon: [number, number, number][], triangle: Point2[]) => {
  const turned = polygonArea(triangle) < 0 ? [...triangle].reverse() : triangle;
  let points = polygon;
  for (let side = 0; side < 3 && points.length; side++) {
    const [ax, ay] = turned[side],
      [bx, by] = turned[(side + 1) % 3];
    const distance = ([x, y]: [number, number, number]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    points = points.flatMap((point, index) => {
      const next = points[(index + 1) % points.length];
      const here = distance(point),
        there = distance(next);
      const kept = here >= 0 ? [point] : [];
      if (here >= 0 !== there >= 0) {
        const t = here / (here - there);
        kept.push(point.map((value, axis) => value + (next[axis] - value) * t) as [number, number, number]);
      }
      return kept;
    });
  }
  return points.length >= 3 ? points : [];
};

/**
 * Simplifies lines that belong together: corners closer together than `join` become one – the same one in every line, so
 * areas side by side stay side by side. The function it gives does it to one line or closed loop after the other.
 */
export const simplifyLine = (join: number) => {
  const size = Math.max(join, 1e-5);
  const cells = new Map<string, Point2[]>();
  const cornerAt = ([x, y]: Point2): Point2 => {
    const [i, j] = [Math.floor(x / size), Math.floor(y / size)];
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const near = cells.get(`${i + di},${j + dj}`)?.find(([px, py]) => Math.hypot(px - x, py - y) < size);
        if (near) {
          return near;
        }
      }
    }
    const corner: Point2 = [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5];
    cells.set(`${i},${j}`, [...(cells.get(`${i},${j}`) ?? []), corner]);
    return corner;
  };
  return (line: Point2[], closed: boolean) => {
    let points = line.map(cornerAt);
    for (let before = -1; before !== points.length;) {
      before = points.length;
      const last = points.length - 1;
      points = points.filter((point, index) => {
        const previous = points[index ? index - 1 : last],
          next = points[index < last ? index + 1 : 0];
        // a corner twice, and – in a loop – a way there and straight back
        return (index === 0 && !closed) || (point !== previous && !(closed && previous === next && last > 1));
      });
    }
    return points;
  };
};
