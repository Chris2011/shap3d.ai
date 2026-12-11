// Scattering over a terrain (as Landshape's scatter brush): where the things stand, and where a brush over the ground is.
// Plain numbers, so scripts/checks/terrainScatter.check.mts runs it in node.

type Point2 = [number, number];
type Point3 = [number, number, number];

/** random numbers 0 … 1 that are the same for the same seed */
export const randomFrom = (seed: number) => {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * Places that keep their distance: one after the other is asked for, `add` says whether there was room – no place
 * closer than `distance` – and remembers it.
 */
const placesApart = (spacing: number, taken: Point2[]) => {
  const cells = new Map<string, Point2[]>();
  const remember = (point: Point2) => {
    const key = `${Math.floor(point[0] / spacing)},${Math.floor(point[1] / spacing)}`;
    cells.set(key, [...(cells.get(key) ?? []), point]);
  };
  taken.forEach(remember);
  return (point: Point2, distance: number) => {
    const [i, j] = point.map((value) => Math.floor(value / spacing));
    const reach = Math.ceil(distance / spacing);
    for (let di = -reach; di <= reach; di++) {
      for (let dj = -reach; dj <= reach; dj++) {
        if (cells.get(`${i + di},${j + dj}`)?.some(([x, y]) => Math.hypot(x - point[0], y - point[1]) < distance)) {
          return false;
        }
      }
    }
    remember(point);
    return true;
  };
};

/**
 * New places within `radius` of the middle, `spacing` apart from each other and from those `taken` – three times that
 * towards the rim, so a stroke thins out there. Going over a place again fills what is left, no more.
 */
export const scatterAround = (
  [x, y]: Point2,
  radius: number,
  spacing: number,
  taken: Point2[],
  random: () => number,
  allowed: (x: number, y: number) => boolean = () => true,
) => {
  const add = placesApart(spacing, taken);
  const places: Point2[] = [];
  const tries = Math.min(2000, Math.ceil(6 * (radius / spacing) ** 2) + 4);
  for (let n = 0; n < tries; n++) {
    const out = Math.sqrt(random()),
      angle = random() * Math.PI * 2;
    const place: Point2 = [x + Math.cos(angle) * out * radius, y + Math.sin(angle) * out * radius];
    if (allowed(...place) && add(place, spacing * (1 + 2 * out * out))) {
      places.push(place);
    }
  }
  return places;
};

/** new places all over a rectangle from 0, 0, `spacing` apart */
export const scatterOver = (
  width: number,
  depth: number,
  spacing: number,
  taken: Point2[],
  random: () => number,
  allowed: (x: number, y: number) => boolean = () => true,
) => {
  const add = placesApart(spacing, taken);
  const places: Point2[] = [];
  const tries = Math.min(200_000, Math.ceil((8 * width * depth) / spacing ** 2));
  for (let n = 0; n < tries; n++) {
    const place: Point2 = [random() * width, random() * depth];
    if (allowed(...place) && add(place, spacing)) {
      places.push(place);
    }
  }
  return places;
};

/** where a ray first meets the ground from above, between z `low` and `high` – null beside it */
export const rayOnGround = (
  from: Point3,
  direction: Point3,
  size: { width: number; depth: number; low: number; high: number },
  heightAt: (x: number, y: number) => number,
): Point3 | null => {
  // the part of the ray within the box around the ground
  let start = 0,
    end = Infinity;
  const box: Point2[] = [
    [0, size.width],
    [0, size.depth],
    [size.low - 1e-6, size.high + 1e-6],
  ];
  for (let axis = 0; axis < 3; axis++) {
    const [least, most] = box[axis];
    if (Math.abs(direction[axis]) < 1e-12) {
      if (from[axis] < least || from[axis] > most) {
        return null;
      }
      continue;
    }
    const a = (least - from[axis]) / direction[axis],
      b = (most - from[axis]) / direction[axis];
    start = Math.max(start, Math.min(a, b));
    end = Math.min(end, Math.max(a, b));
  }
  if (!(start <= end) || end === Infinity) {
    return null;
  }
  const at = (t: number) => from.map((value, axis) => value + direction[axis] * t) as Point3;
  const above = (t: number) => {
    const [x, y, z] = at(t);
    return z - heightAt(x, y) >= 0;
  };
  const STEPS = 400;
  if (!above(start)) {
    return null;
  }
  for (let step = 1; step <= STEPS; step++) {
    let far = start + ((end - start) * step) / STEPS;
    if (!above(far)) {
      let near = start + ((end - start) * (step - 1)) / STEPS;
      for (let n = 0; n < 30; n++) {
        const middle = (near + far) / 2;
        if (above(middle)) {
          near = middle;
        } else {
          far = middle;
        }
      }
      return at(near);
    }
  }
  return null;
};
