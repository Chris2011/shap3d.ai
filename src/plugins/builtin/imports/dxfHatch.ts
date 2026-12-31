// The filled areas of a DXF drawing: a HATCH's outlines as closed rings, and which ring is a hole in which.
// Plain numbers only – checked in scripts/checks/dxf.check.mts.
import { arcPoints, bulgePoints, splinePoints, type Point3 } from './dxfParse.ts';

/** an outline and the holes in it, in the plane of the hatch */
export interface Region {
  outer: Point3[];
  holes: Point3[][];
}

const RADIAN = Math.PI / 180;
const gap = (a: Point3, b: Point3) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** twice the area a ring holds, positive counter-clockwise */
const ringArea = (ring: Point3[]) =>
  ring.reduce((sum, [x, y], at) => {
    const [nextX, nextY] = ring[(at + 1) % ring.length];
    return sum + x * nextY - nextX * y;
  }, 0);

const holds = (ring: Point3[], [x, y]: Point3) => {
  let inside = false;
  ring.forEach(([ax, ay], at) => {
    const [bx, by] = ring[(at + 1) % ring.length];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) {
      inside = !inside;
    }
  });
  return inside;
};

/** a ring lies in another when most of its sides' middles do – its corners may touch the other */
const liesIn = (inner: Point3[], outer: Point3[]) => {
  const within = inner.filter((point, at) => {
    const next = inner[(at + 1) % inner.length];
    return holds(outer, [(point[0] + next[0]) / 2, (point[1] + next[1]) / 2, 0]);
  });
  return within.length * 2 > inner.length;
};

/** pieces in their order as one ring; one that runs backwards is turned round */
const joined = (pieces: Point3[][]): Point3[] => {
  const ring: Point3[] = [];
  pieces.forEach((piece, at) => {
    const [first, last] = [piece[0], piece[piece.length - 1]];
    const next = pieces[at + 1];
    const isBackwards = at
      ? gap(ring[ring.length - 1], last) < gap(ring[ring.length - 1], first)
      : !!next &&
        Math.min(gap(first, next[0]), gap(first, next[next.length - 1])) < Math.min(gap(last, next[0]), gap(last, next[next.length - 1]));
    ring.push(...(isBackwards ? piece.slice().reverse() : piece));
  });
  return ring;
};

/**
 * The areas of a HATCH from its [code, value] pairs. By its style (75) every second ring inside another is a hole (0), only
 * the outermost area is filled (1), or all of it without holes (2).
 */
export const hatchRegions = (body: [number, string][]): Region[] => {
  // its numbers mean what they mean by their order: read one after the other
  let at = body.findIndex(([code]) => code === 91);
  if (at < 0) {
    return [];
  }
  /** the next value if it has this code, else `fallback` and nothing is read */
  const take = (code: number, fallback = 0) => (body[at]?.[0] === code ? Number(body[at++][1]) : fallback);
  const height = Number(body.find(([code]) => code === 30)?.[1] ?? 0);
  const point = (code: number): Point3 => [take(code), take(code + 10), height];
  /** a list as long as it says, but never longer than the file */
  const list = <T>(count: number, read: () => T): T[] => Array.from({ length: Math.min(count, body.length) || 0 }, read);

  const side = (): Point3[] => {
    const kind = take(72);
    if (kind === 1) {
      return [point(10), point(11)];
    }
    if (kind === 2 || kind === 3) {
      const centre = point(10);
      const long = kind === 3 ? point(11) : null;
      const size = take(40);
      const [from, to] = [take(50), take(51)];
      // clockwise ones count their angles the other way round
      const way = take(73, 1) ? 1 : -1;
      const isWhole = Math.abs(to - from) >= 360 - 1e-6;
      /** on an ellipse the angle seen from its centre is not the one along it */
      const along = (degrees: number) =>
        long ? Math.atan2(Math.sin(degrees * RADIAN) / size, Math.cos(degrees * RADIAN)) : degrees * RADIAN;
      const start = along(from);
      const full = 2 * Math.PI;
      const sweep = isWhole ? full : (((along(to) - start) % full) + full) % full || full;
      if (!long) {
        return arcPoints(centre, size, way * start, way * sweep);
      }
      return arcPoints([0, 0, 0], 1, way * start, way * sweep).map(([cos, sin]) => [
        centre[0] + long[0] * cos - long[1] * size * sin,
        centre[1] + long[1] * cos + long[0] * size * sin,
        height,
      ]);
    }
    if (kind === 4) {
      const degree = take(94);
      take(73);
      take(74);
      const [knotCount, cornerCount] = [take(95), take(96)];
      const knots = list(knotCount, () => take(40));
      const weights: number[] = [];
      const corners = list(cornerCount, () => {
        const corner = point(10);
        weights.push(take(42, 1));
        return corner;
      });
      // the points it was drawn through, and its directions at the ends, say nothing new
      if (body[at]?.[0] === 97) {
        const count = take(97);
        // the same code counts the objects around the hatch, which follow as 330
        list(count, () => take(11) + take(21));
        [12, 22, 13, 23].forEach((code) => take(code));
      }
      return splinePoints(degree, knots, corners, weights) ?? [];
    }
    return [];
  };

  const rings = list(take(91), (): Point3[] => {
    const isPolyline = (take(92) & 2) === 2;
    let ring: Point3[];
    if (isPolyline) {
      take(72);
      take(73);
      const bulges: number[] = [];
      const corners = list(take(93), () => {
        const corner = point(10);
        bulges.push(take(42));
        return corner;
      });
      ring = corners.flatMap((corner, k) => bulgePoints(corner, corners[(k + 1) % corners.length], bulges[k]).slice(0, -1));
    } else {
      ring = joined(list(take(93), side).filter((piece) => piece.length));
    }
    // the objects it was made from
    while (at < body.length && ![92, 75].includes(body[at][0])) {
      at++;
    }
    return ring.filter((corner, k) => gap(corner, ring[(k + 1) % ring.length]) > 1e-9);
  }).filter((ring) => ring.length > 2 && ring.flat().every(Number.isFinite) && Math.abs(ringArea(ring)) > 1e-12);
  const style = take(75);

  const around = rings.map((ring) =>
    rings.filter((other) => other !== ring && Math.abs(ringArea(other)) > Math.abs(ringArea(ring)) && liesIn(ring, other)),
  );
  const deepest = [Infinity, 1, 0][style] ?? Infinity;
  return rings.flatMap((outer, k) => {
    const depth = around[k].length;
    if (depth % 2 || depth > deepest) {
      return [];
    }
    const holes = rings.filter((_, other) => depth < deepest && around[other].length === depth + 1 && around[other].includes(outer));
    return [{ outer, holes }];
  });
};
