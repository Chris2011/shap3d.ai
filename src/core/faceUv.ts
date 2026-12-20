// Texture coordinates a face brought along (Face.uv): how the picture lies in the plane of the face, so that faces
// can be joined and cut without the picture moving.
import * as THREE from 'three';
import type { V3 } from './geometry';

/** the picture's place at a point of the face's plane */
export type UvMap = (point: V3) => [number, number];

/** corners may miss the plane's picture by this much (of its width): files round their coordinates */
const TOLERANCE = 2e-3;

/** do these corners show what `map` says? */
export const uvFits = (map: UvMap, points: V3[], uv: number[]) =>
  points.every((point, corner) => {
    const [u, v] = map(point);
    return Math.abs(u - uv[corner * 2]) <= TOLERANCE && Math.abs(v - uv[corner * 2 + 1]) <= TOLERANCE;
  });

/** how the picture lies in the plane of a face with these corners; null when it is bent or pulled between them */
export const uvMapOf = (points: V3[], uv: number[]): UvMap | null => {
  // the two directions from the first corner that span the most: a thin triangle would say little
  const sides = points.map((point) => point.clone().sub(points[0]));
  const far = sides.reduce((best, side, corner) => (side.lengthSq() > sides[best].lengthSq() ? corner : best), 0);
  const spread = sides.map((side) => new THREE.Vector3().crossVectors(sides[far], side).lengthSq());
  const wide = spread.indexOf(Math.max(...spread));
  if (!(spread[wide] > 1e-18)) {
    return null;
  }
  const [a, b] = [sides[far], sides[wide]];
  const [aa, ab, bb] = [a.dot(a), a.dot(b), b.dot(b)];
  const det = aa * bb - ab * ab;
  const origin = points[0].clone();
  const along = (corner: number, axis: 0 | 1) => uv[corner * 2 + axis] - uv[axis];
  const map: UvMap = (point) => {
    const side = point.clone().sub(origin);
    const [pa, pb] = [side.dot(a), side.dot(b)];
    const s = (pa * bb - pb * ab) / det;
    const t = (pb * aa - pa * ab) / det;
    return [uv[0] + s * along(far, 0) + t * along(wide, 0), uv[1] + s * along(far, 1) + t * along(wide, 1)];
  };
  return uvFits(map, points, uv) ? map : null;
};
