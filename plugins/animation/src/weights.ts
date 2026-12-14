// Automatic skin weights: each point follows the bones nearest to it, by distance to the bone's segment (head to
// tail) – near a joint it takes from both, so the skin bends smoothly. Pure numbers, tested in node.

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
