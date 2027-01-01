// How thick a body's walls are, for 3D printing: from points spread over every face a ray goes straight into the body, to
// where it comes out again. Checked in scripts/checks/printCheck.check.mts.
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';

/** the triangles of one face: nine numbers each, turned so that they face out */
export interface WallFace {
  id: number;
  triangles: number[];
}

export interface WallThickness {
  /** faces with a wall thinner than asked for behind them */
  thinFaces: number[];
  /** the thinnest wall found – null when no wall was found (a body that is not closed) */
  thinnest: number | null;
}

/** points looked at, at most about – more only when the body has more triangles */
const MOST_POINTS = 20_000;
/** the other side counts as a wall when it faces away within about 37° – at the tip of a wedge there is none */
const OPPOSITE = 0.8;
/** a wall exactly as thick as asked for is not too thin (0.01 mm, for rounding) */
const TOLERANCE = 1e-5;

export const wallThickness = (faces: WallFace[], limit: number): WallThickness => {
  const positions = faces.flatMap((face) => face.triangles);
  if (!positions.length) {
    return { thinFaces: [], thinnest: null };
  }
  // close to the origin, single precision is enough for tenths of a millimetre
  const origin = positions.slice(0, 3);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.BufferAttribute(
      Float32Array.from(positions, (value, at) => value - origin[at % 3]),
      3,
    ),
  );
  const tree = new MeshBVH(geometry);
  const triangle = new THREE.Triangle();
  const corner = (values: number[], at: number, target: THREE.Vector3) =>
    target.set(values[at] - origin[0], values[at + 1] - origin[1], values[at + 2] - origin[2]);
  const read = (values: number[], at: number) => {
    corner(values, at, triangle.a);
    corner(values, at + 3, triangle.b);
    corner(values, at + 6, triangle.c);
    return triangle;
  };
  let area = 0;
  for (let at = 0; at < positions.length; at += 9) {
    area += read(positions, at).getArea();
  }
  const spacing = Math.sqrt(area / MOST_POINTS);

  const ray = new THREE.Ray();
  const normal = new THREE.Vector3();
  const thinFaces: number[] = [];
  let thinnest = Infinity;
  for (const face of faces) {
    let thin = false;
    for (let at = 0; at < face.triangles.length; at += 9) {
      const { a, b, c } = read(face.triangles, at);
      triangle.getNormal(normal);
      if (!normal.lengthSq()) {
        continue;
      }
      ray.direction.copy(normal).negate();
      // the triangle in parts² small ones, a ray from the middle of each
      const parts = Math.max(1, Math.ceil(Math.sqrt((2 * triangle.getArea()) / spacing ** 2)));
      for (let i = 0; i < parts; i++) {
        for (let j = 0; j < 2 * (parts - i) - 1; j++) {
          // the small ones of a row stand on their base and on their tip in turn
          const third = j % 2 ? 2 / 3 : 1 / 3;
          const u = (i + third) / parts;
          const v = (Math.floor(j / 2) + third) / parts;
          ray.origin
            .copy(a)
            .multiplyScalar(1 - u - v)
            .addScaledVector(b, u)
            .addScaledVector(c, v);
          // seen from inside, the far side shows its back
          const hit = tree.raycastFirst(ray, THREE.BackSide);
          if (hit?.face && hit.face.normal.dot(ray.direction) > OPPOSITE) {
            thinnest = Math.min(thinnest, hit.distance);
            thin ||= hit.distance < limit - TOLERANCE;
          }
        }
      }
    }
    if (thin) {
      thinFaces.push(face.id);
    }
  }
  return { thinFaces, thinnest: Number.isFinite(thinnest) ? thinnest : null };
};
