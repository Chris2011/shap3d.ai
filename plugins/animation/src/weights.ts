// Skin weights. Stored ones come from a file, found again by where the points lie. Automatic ones: each point follows the bones nearest to it, by distance to the bone's segment (head to
// tail) – near a joint it takes from both, so the skin bends smoothly. Pure numbers, tested in node.

import type { StoredWeights } from './data';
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

/**
 * The weights a file gave, per point id: each point (in the skin's own coordinates) takes those of the stored point at
 * its place. `numbers` are the bones' indices by name. Points the file does not have, or whose bones are gone, are left out.
 */
export const storedWeights = (stored: StoredWeights, points: Iterable<[number, Point]>, numbers: Map<string, number>) => {
  const places = new Float32Array(bytesOf(stored.points));
  const joints = new Uint16Array(bytesOf(stored.joints));
  const shares = new Uint8Array(bytesOf(stored.shares));
  const grid = new Map<string, number[]>();
  for (let at = 0; at * 3 < places.length; at++) {
    const key = [0, 1, 2].map((k) => Math.floor(places[at * 3 + k] / CELL)).join();
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(at);
  }
  const nearest = (point: Point) => {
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
  const weights = new Map<number, [number, number][]>();
  for (const [id, point] of points) {
    const at = nearest(point);
    if (at < 0) {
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
