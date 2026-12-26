// Skin weights and shapes. Stored ones come from a file, found again by where the points lie. Automatic ones: each point follows the bones nearest to it, by distance to the bone's segment (head to
// tail) – near a joint it takes from both, so the skin bends smoothly. Pure numbers, tested in node.

import type { ObjectShapes, StoredWeights } from './data';
import type { Point } from './ik';

/** the distance of a point from the segment a → b */
export const segmentDistance = (point: Point, a: Point, b: Point) => {
  const along = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const toPoint = [point[0] - a[0], point[1] - a[1], point[2] - a[2]];
  const square = along[0] ** 2 + along[1] ** 2 + along[2] ** 2;
  const share =
    square > 1e-18 ? Math.min(1, Math.max(0, (toPoint[0] * along[0] + toPoint[1] * along[1] + toPoint[2] * along[2]) / square)) : 0;
  return Math.hypot(toPoint[0] - along[0] * share, toPoint[1] - along[1] * share, toPoint[2] - along[2] * share);
};

/**
 * Weights per point id: at most `most` bones (index into `segments`), the nearer the stronger (1 / distance⁴),
 * those under 2 % left out, summing to 1
 */
export const autoWeights = (points: Iterable<[number, Point]>, segments: [Point, Point][], most = 4) => {
  const weights = new Map<number, [number, number][]>();
  if (!segments.length) {
    return weights;
  }
  for (const [id, point] of points) {
    const near = segments
      .map((segment, bone): [number, number] => [bone, 1 / (segmentDistance(point, ...segment) + 1e-4) ** 4])
      .sort((a, b) => b[1] - a[1])
      .slice(0, most);
    const total = near.reduce((sum, [, weight]) => sum + weight, 0);
    const kept = near.filter(([, weight]) => weight / total >= 0.02);
    const keptTotal = kept.reduce((sum, [, weight]) => sum + weight, 0);
    weights.set(
      id,
      kept.map(([bone, weight]) => [bone, weight / keptTotal]),
    );
  }
  return weights;
};

/** a point moved by less than this is still the one of the file */
const CELL = 1e-3;

const bytesOf = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer;
const base64 = (array: Float32Array | Uint32Array) => {
  let text = '';
  new Uint8Array(array.buffer).forEach((byte) => (text += String.fromCharCode(byte)));
  return btoa(text);
};

/** finds which of some stored points lies at a place (-1: none) */
const finder = (places: Float32Array) => {
  const grid = new Map<string, number[]>();
  for (let at = 0; at * 3 < places.length; at++) {
    const key = [0, 1, 2].map((k) => Math.floor(places[at * 3 + k] / CELL)).join();
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(at);
  }
  return (point: Point) => {
    const [cx, cy, cz] = point.map((part) => Math.floor(part / CELL));
    let best = -1,
      bestDistance = CELL;
    for (let near = 0; near < 27; near++) {
      const key = `${cx + (near % 3) - 1},${cy + (Math.floor(near / 3) % 3) - 1},${cz + Math.floor(near / 9) - 1}`;
      for (const at of grid.get(key) ?? []) {
        const distance = Math.hypot(places[at * 3] - point[0], places[at * 3 + 1] - point[1], places[at * 3 + 2] - point[2]);
        if (distance < bestDistance) {
          best = at;
          bestDistance = distance;
        }
      }
    }
    return best;
  };
};

/** how far each stored shape moves the points at full strength, per point id – in the order of the list */
export const shapeOffsets = (stored: ObjectShapes, points: Iterable<[number, Point]>) => {
  const find = finder(new Float32Array(bytesOf(stored.points)));
  const ids = new Map<number, number[]>();
  for (const [id, point] of points) {
    const at = find(point);
    if (at >= 0) {
      (ids.get(at) ?? ids.set(at, []).get(at)!).push(id);
    }
  }
  return stored.list.map((shape) => {
    const offsets = new Float32Array(bytesOf(shape.offsets));
    const moved = new Map<number, Point>();
    new Uint32Array(bytesOf(shape.at)).forEach((at, number) => {
      for (const id of ids.get(at) ?? []) {
        moved.set(id, [offsets[number * 3], offsets[number * 3 + 1], offsets[number * 3 + 2]]);
      }
    });
    return moved;
  });
};

/** the shapes with one more (or one of that name anew): `moved` has the points it moves and how far */
export const withShape = (stored: ObjectShapes | undefined, name: string, amount: number, moved: [Point, Point][]): ObjectShapes => {
  const places = [...new Float32Array(bytesOf(stored?.points ?? ''))];
  const find = finder(Float32Array.from(places));
  const at = moved.map(([point]) => {
    const known = find(point);
    return known >= 0 ? known : places.push(...point) / 3 - 1;
  });
  const shape = {
    name,
    amount,
    at: base64(Uint32Array.from(at)),
    offsets: base64(Float32Array.from(moved.flatMap(([, offset]) => offset))),
  };
  return { points: base64(Float32Array.from(places)), list: [...(stored?.list ?? []).filter((entry) => entry.name !== name), shape] };
};

/**
 * The weights a file gave, per point id: each point (in the skin's own coordinates) takes those of the stored point at
 * its place. `numbers` are the bones' indices by name. Points the file does not have, or whose bones are gone, are left out;
 * those the file hangs on no bone have an empty list.
 */
export const storedWeights = (stored: StoredWeights, points: Iterable<[number, Point]>, numbers: Map<string, number>) => {
  const find = finder(new Float32Array(bytesOf(stored.points)));
  const joints = new Uint16Array(bytesOf(stored.joints));
  const shares = new Uint8Array(bytesOf(stored.shares));
  const weights = new Map<number, [number, number][]>();
  for (const [id, point] of points) {
    const at = find(point);
    if (at < 0) {
      continue;
    }
    if (!shares.subarray(at * 4, at * 4 + 4).some((share) => share)) {
      weights.set(id, []);
      continue;
    }
    const byBone = new Map<number, number>();
    for (let k = at * 4; k < at * 4 + 4; k++) {
      const bone = numbers.get(stored.bones[joints[k]]);
      if (shares[k] && bone !== undefined) {
        byBone.set(bone, (byBone.get(bone) ?? 0) + shares[k]);
      }
    }
    const total = [...byBone.values()].reduce((sum, share) => sum + share, 0);
    if (total) {
      weights.set(
        id,
        [...byBone].map(([bone, share]) => [bone, share / total]),
      );
    }
  }
  return weights;
};
