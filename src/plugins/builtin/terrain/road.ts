// Roads on a terrain (as Landshape's): the path's own ground, evened out along it, becomes the road's height; the ground is
// level across the road and goes back to its own height beside it. Plain numbers, so
// scripts/checks/terrainRoad.check.mts runs it in node.

type Point2 = [number, number];
type Point3 = [number, number, number];
interface Grid {
  columns: number;
  rows: number;
  cellX: number;
  cellY: number;
}

/** how far the roadway stands over the ground – a kerb's height: much less flickers with the ground from afar */
export const LIFT = 0.15;

/** lines of two points joined end to end into paths, in any order and direction; where three or more meet, paths end */
export const chainLines = (lines: Point3[][]): Point3[][] => {
  const keyOf = (point: Point3) => point.map((value) => Math.round(value * 1e4)).join();
  const at = new Map<string, number[]>();
  lines.forEach((line, index) => {
    for (const point of line) {
      at.set(keyOf(point), [...(at.get(keyOf(point)) ?? []), index]);
    }
  });
  const used = new Set<number>();
  const walk = (first: number, from: Point3) => {
    const path = [from];
    let index: number | undefined = first;
    while (index !== undefined) {
      used.add(index);
      const [start, end]: Point3[] = lines[index];
      const next: Point3 = keyOf(start) === keyOf(path[path.length - 1]) ? end : start;
      path.push(next);
      const there = at.get(keyOf(next))!;
      index = there.length === 2 ? there.find((other) => !used.has(other)) : undefined;
    }
    return path;
  };
  const paths: Point3[][] = [];
  // from the ends first, then what is left: closed rings
  for (const endsOnly of [true, false]) {
    lines.forEach((line, index) => {
      const end = endsOnly ? line.find((point) => at.get(keyOf(point))!.length !== 2) : line[0];
      if (end && !used.has(index)) {
        paths.push(walk(index, end));
      }
    });
  }
  return paths;
};

/** the path with its corners rounded to about `radius`, as far as its sides are long enough for that */
export const roundCorners = (path: Point3[], radius: number): Point3[] =>
  path.flatMap((point, index) => {
    const before = path[index - 1],
      after = path[index + 1];
    if (!before || !after) {
      return [point];
    }
    const [inX, inY, outX, outY] = [point[0] - before[0], point[1] - before[1], after[0] - point[0], after[1] - point[1]];
    const lengthIn = Math.hypot(inX, inY),
      lengthOut = Math.hypot(outX, outY);
    const turn = Math.abs(Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY));
    if (!(turn > 0.1) || !lengthIn || !lengthOut) {
      return [point];
    }
    // a path that turns right back has no end of a rounding
    const cut = Math.min(radius * Math.tan(Math.min(turn, 3) / 2), lengthIn * 0.45, lengthOut * 0.45);
    const start = point.map((value, axis) => value + ((before[axis] - value) * cut) / lengthIn),
      end = point.map((value, axis) => value + ((after[axis] - value) * cut) / lengthOut);
    return Array.from({ length: 9 }, (_, part) => {
      const u = part / 8;
      return point.map((value, axis) => (1 - u) ** 2 * start[axis] + 2 * u * (1 - u) * value + u ** 2 * end[axis]) as Point3;
    });
  });

/** the path with points at most `step` apart, its own corners kept */
export const densify = (path: Point3[], step: number): Point3[] =>
  path.flatMap((point, index) => {
    const next = path[index + 1];
    if (!next) {
      return [point];
    }
    const parts = Math.max(1, Math.ceil(Math.hypot(next[0] - point[0], next[1] - point[1]) / step));
    return Array.from({ length: parts }, (_, part) => point.map((value, axis) => value + ((next[axis] - value) * part) / parts) as Point3);
  });

/** the path's heights evened out over `reach` along it (both ways); its two ends keep theirs */
export const evenOut = (path: Point3[], reach: number): Point3[] => {
  const along = [0];
  for (let index = 1; index < path.length; index++) {
    along.push(along[index - 1] + Math.hypot(path[index][0] - path[index - 1][0], path[index][1] - path[index - 1][1]));
  }
  const total = along[along.length - 1];
  return path.map(([x, y], index) => {
    // the same way to both sides, so an even slope stays as it is – the points lie unevenly, nearer ones count more
    const span = Math.min(reach, along[index], total - along[index]);
    let sum = 0,
      weights = 0;
    for (let other = index; other >= 0 && along[index] - along[other] <= span; other--) {
      const weight = other === index ? 1 : 2 - (along[index] - along[other]) / (span || 1);
      const mirrored = heightAlong(path, along, 2 * along[index] - along[other]);
      sum += (weight * (path[other][2] + mirrored)) / 2;
      weights += weight;
    }
    return [x, y, sum / weights];
  });
};

const heightAlong = (path: Point3[], along: number[], at: number) => {
  let low = 0,
    high = along.length - 1;
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (along[middle] <= at) {
      low = middle;
    } else {
      high = middle;
    }
  }
  const length = along[high] - along[low];
  const t = length ? Math.max(0, Math.min(1, (at - along[low]) / length)) : 0;
  return path[low][2] + (path[high][2] - path[low][2]) * t;
};

/**
 * A grid's heights with a road along the path: at the path's height within `half` of it, back at their own over `side`
 * beyond. A new array.
 */
export const gradeRoad = (heights: number[], grid: Grid, path: Point3[], half: number, side: number) => {
  const reach = half + side;
  const distance = new Array<number>(heights.length).fill(Infinity);
  const height = new Array<number>(heights.length).fill(0);
  for (let index = 0; index < path.length - 1; index++) {
    const [ax, ay, az] = path[index],
      [bx, by, bz] = path[index + 1];
    const dx = bx - ax,
      dy = by - ay,
      length = dx * dx + dy * dy;
    const fromI = Math.max(0, Math.ceil((Math.min(ax, bx) - reach) / grid.cellX)),
      toI = Math.min(grid.columns, Math.floor((Math.max(ax, bx) + reach) / grid.cellX));
    const fromJ = Math.max(0, Math.ceil((Math.min(ay, by) - reach) / grid.cellY)),
      toJ = Math.min(grid.rows, Math.floor((Math.max(ay, by) + reach) / grid.cellY));
    for (let j = fromJ; j <= toJ; j++) {
      for (let i = fromI; i <= toI; i++) {
        const x = i * grid.cellX,
          y = j * grid.cellY;
        const t = length ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length)) : 0;
        const far = Math.hypot(x - ax - t * dx, y - ay - t * dy);
        const key = j * (grid.columns + 1) + i;
        if (far < distance[key]) {
          distance[key] = far;
          height[key] = az + (bz - az) * t;
        }
      }
    }
  }
  return heights.map((own, index) => {
    const far = distance[index];
    if (far <= half) {
      return height[index];
    }
    return far < reach ? height[index] + ((own - height[index]) * (far - half)) / side : own;
  });
};

/**
 * The roadway's left and right edge along the path, level across and just over the ground `heightAt` gives. In a tight
 * bend the inner edge waits where it is instead of running backwards.
 */
export const roadEdges = (path: Point3[], width: number, heightAt: (x: number, y: number) => number) => {
  const left: Point3[] = [],
    right: Point3[] = [];
  for (let index = 0; index < path.length; index++) {
    const before = path[Math.max(0, index - 1)],
      after = path[Math.min(path.length - 1, index + 1)];
    const [dx, dy] = [after[0] - before[0], after[1] - before[1]];
    const length = Math.hypot(dx, dy);
    if (length < 1e-9) {
      continue;
    }
    const tangent: Point2 = [dx / length, dy / length];
    const across = (offset: number): Point2 => [path[index][0] - tangent[1] * offset, path[index][1] + tangent[0] * offset];
    const height = Math.max(...[-0.5, -0.25, 0, 0.25, 0.5].map((part) => heightAt(...across(part * width)))) + LIFT;
    for (const [edge, offset] of [
      [left, width / 2],
      [right, -width / 2],
    ] as const) {
      const [x, y] = across(offset);
      const last = edge[edge.length - 1];
      const forward = !last || (x - last[0]) * tangent[0] + (y - last[1]) * tangent[1] > 1e-6;
      edge.push(forward ? [x, y, height] : last);
    }
  }
  return { left, right };
};
