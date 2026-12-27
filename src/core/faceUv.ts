// Texture coordinates and colours a face brought along for its corners (Face.uv, Face.uv2, Face.colors): how the picture and the
// gradient lie in the plane of the face, so that faces can be joined and cut without them moving.
import * as THREE from 'three';
import type { V3 } from './geometry';

/** what a face keeps per corner, one corner after another */
export interface CornerValues {
  /** u, v */
  uv?: number[];
  /** the same for pictures that lie otherwise */
  uv2?: number[];
  /** red, green, blue – linear, 0 … 1 */
  colors?: number[];
}
export const CORNER_SIZES = { uv: 2, uv2: 2, colors: 3 } as const;
export const CORNER_LISTS = ['uv', 'uv2', 'colors'] as const;

/** has the face brought anything along for its corners? */
export const hasCornerValues = (from: CornerValues) => CORNER_LISTS.some((list) => from[list]);

/** the lists of a face, each changed the same way */
export const changeCorners = (from: CornerValues, change: (values: number[], size: number) => number[] | undefined): CornerValues => ({
  uv: from.uv && change(from.uv, CORNER_SIZES.uv),
  uv2: from.uv2 && change(from.uv2, CORNER_SIZES.uv2),
  colors: from.colors && change(from.colors, CORNER_SIZES.colors),
});

/** the values (the picture's place, the colour) at a point of the face's plane */
export type CornerMap = (point: V3) => number[];

/** corners may miss the plane's picture by this much (of its width; of full light): files round their numbers */
const TOLERANCE = 2e-3;

/** do these corners show what `map` says? */
export const cornersFit = (map: CornerMap, points: V3[], values: number[], size: number) =>
  points.every((point, corner) => map(point).every((value, k) => Math.abs(value - values[corner * size + k]) <= TOLERANCE));

/** how the picture or the gradient lies in the plane of a face with these corners; null when it is bent or pulled between them */
export const cornerMapOf = (points: V3[], values: number[], size: number): CornerMap | null => {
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
  const first = values.slice(0, size);
  const along = (corner: number, k: number) => values[corner * size + k] - first[k];
  const map: CornerMap = (point) => {
    const side = point.clone().sub(origin);
    const [pa, pb] = [side.dot(a), side.dot(b)];
    const s = (pa * bb - pb * ab) / det;
    const t = (pb * aa - pa * ab) / det;
    return first.map((value, k) => value + s * along(far, k) + t * along(wide, k));
  };
  return cornersFit(map, points, values, size) ? map : null;
};
