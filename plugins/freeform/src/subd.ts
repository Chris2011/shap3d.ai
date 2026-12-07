// Subdivision surfaces: a control cage – points and faces of any number of corners – smoothed by Catmull-Clark. Plain
// numbers, no three.js, so the tests run in node. The cages to start from: box, cylinder and sphere.

export type Point = [number, number, number];

/** points and faces (indices into the points, counter-clockwise seen from outside) */
export interface Cage {
  points: Point[];
  faces: number[][];
  /** edges (two point indices) kept sharp by the smoothing – creases */
  creases?: [number, number][];
}

export type CageKind = 'box' | 'cylinder' | 'sphere';
export const CAGE_KINDS: CageKind[] = ['box', 'cylinder', 'sphere'];

/** the highest smoothing level – each one makes four faces of one */
export const MAX_LEVEL = 4;

const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Point, factor: number): Point => [a[0] * factor, a[1] * factor, a[2] * factor];
const average = (points: Point[]) => scale(points.reduce(add, [0, 0, 0]), 1 / points.length);
const edgeKey = (a: number, b: number) => (a < b ? `${a}_${b}` : `${b}_${a}`);

/**
 * One Catmull-Clark step: every face of n corners becomes n quads. Inside, a point moves to (F + 2R + (n − 3)P) / n
 * (F the average of its faces' points, R of its edges' middles, n its edges); on an open border it stays on the
 * border curve (¾ of itself, ⅛ of each border neighbour) and border edges keep their middle. A crease is sharp like a
 * border: its middle stays, a point on two of them follows the crease curve, a point on three or more stays put – and
 * the crease goes on in both halves of its edge.
 */
export const catmullClark = ({ points, faces, creases = [] }: Cage): Cage => {
  const creased = new Set(creases.map(([a, b]) => edgeKey(a, b)));
  const facePoints = faces.map((face) => average(face.map((index) => points[index])));
  const edges = new Map<string, { a: number; b: number; faces: number[] }>();
  faces.forEach((face, faceIndex) =>
    face.forEach((a, corner) => {
      const b = face[(corner + 1) % face.length];
      const key = edgeKey(a, b);
      const edge = edges.get(key) ?? edges.set(key, { a, b, faces: [] }).get(key)!;
      edge.faces.push(faceIndex);
    }),
  );
  const out: Point[] = [];
  const edgeIndex = new Map<string, number>();
  const isSharp = (edge: { a: number; b: number; faces: number[] }) => edge.faces.length !== 2 || creased.has(edgeKey(edge.a, edge.b));
  for (const [key, edge] of edges) {
    const ends = [points[edge.a], points[edge.b]];
    edgeIndex.set(key, out.push(isSharp(edge) ? average(ends) : average([...ends, ...edge.faces.map((face) => facePoints[face])])) - 1);
  }
  // each point: its faces and edges
  const facesOf = points.map((): number[] => []);
  const edgesOf = points.map((): { a: number; b: number; faces: number[] }[] => []);
  faces.forEach((face, faceIndex) => face.forEach((point) => facesOf[point].push(faceIndex)));
  for (const edge of edges.values()) {
    edgesOf[edge.a].push(edge);
    edgesOf[edge.b].push(edge);
  }
  const pointIndex = points.map((point, index) => {
    const sharp = edgesOf[index].filter(isSharp);
    if (sharp.length >= 2) {
      const neighbours = sharp.map((edge) => points[edge.a === index ? edge.b : edge.a]);
      const moved = sharp.length === 2 ? add(scale(point, 0.75), scale(add(neighbours[0], neighbours[1]), 0.125)) : point;
      return out.push(moved) - 1;
    }
    if (sharp.length === 1 && sharp[0].faces.length !== 2) {
      // the end of an open border stays put
      return out.push(point) - 1;
    }
    const n = edgesOf[index].length;
    const faceAverage = average(facesOf[index].map((face) => facePoints[face]));
    const edgeAverage = average(edgesOf[index].map((edge) => average([points[edge.a], points[edge.b]])));
    return out.push(scale(add(add(faceAverage, scale(edgeAverage, 2)), scale(point, n - 3)), 1 / n)) - 1;
  });
  const faceIndex = facePoints.map((point) => out.push(point) - 1);
  const quads = faces.flatMap((face, index) =>
    face.map((point, corner) => {
      const next = face[(corner + 1) % face.length];
      const previous = face[(corner + face.length - 1) % face.length];
      return [pointIndex[point], edgeIndex.get(edgeKey(point, next))!, faceIndex[index], edgeIndex.get(edgeKey(previous, point))!];
    }),
  );
  const halves = creases.flatMap(([a, b]): [number, number][] => {
    const middle = edgeIndex.get(edgeKey(a, b));
    return middle === undefined
      ? []
      : [
          [pointIndex[a], middle],
          [middle, pointIndex[b]],
        ];
  });
  return { points: out, faces: quads, ...(halves.length ? { creases: halves } : {}) };
};

/** the cage smoothed `level` times (0: the cage itself) */
export const subdivide = (cage: Cage, level: number): Cage => {
  let result = cage;
  for (let step = 0; step < Math.max(0, Math.min(MAX_LEVEL, Math.round(level))); step++) {
    result = catmullClark(result);
  }
  return result;
};

/** the cage's faces as triangles – the smoothed quads are rarely flat */
export const triangles = ({ points, faces }: Cage) => ({
  vertices: points,
  faces: faces.flatMap((face) => face.slice(1, -1).map((point, corner) => [face[0], point, face[corner + 2]])),
});

/** a box `width` × `depth` × `height` standing on the origin, centred */
const boxCage = (width: number, depth: number, height: number): Cage => {
  const x = width / 2,
    y = depth / 2;
  return {
    points: [
      [-x, -y, 0],
      [x, -y, 0],
      [x, y, 0],
      [-x, y, 0],
      [-x, -y, height],
      [x, -y, height],
      [x, y, height],
      [-x, y, height],
    ],
    faces: [
      [0, 3, 2, 1],
      [4, 5, 6, 7],
      [0, 1, 5, 4],
      [1, 2, 6, 5],
      [2, 3, 7, 6],
      [3, 0, 4, 7],
    ],
  };
};

/** a cylinder of `segments` sides standing on the origin; its ends are one face each */
const cylinderCage = (radius: number, height: number, segments: number): Cage => {
  const ring = (z: number) =>
    Array.from({ length: segments }, (_, index): Point => {
      const angle = (index / segments) * Math.PI * 2;
      return [Math.cos(angle) * radius, Math.sin(angle) * radius, z];
    });
  const sides = Array.from({ length: segments }, (_, index) => {
    const next = (index + 1) % segments;
    return [index, next, segments + next, segments + index];
  });
  const bottom = Array.from({ length: segments }, (_, index) => segments - 1 - index);
  const top = Array.from({ length: segments }, (_, index) => segments + index);
  return { points: [...ring(0), ...ring(height)], faces: [bottom, top, ...sides] };
};

/** a box cage whose smoothed limit is close to a sphere of `radius` resting on the origin */
const SPHERE_CAGE = 1.17;
const sphereCage = (radius: number): Cage => {
  const side = radius * SPHERE_CAGE * 2;
  const cage = boxCage(side, side, side);
  return { ...cage, points: cage.points.map(([x, y, z]) => [x, y, z - side / 2 + radius]) };
};

export interface CageSizes {
  width?: number;
  depth?: number;
  height?: number;
  radius?: number;
  segments?: number;
}

/** a cage of `kind` with its sizes in metres (what is missing: 0.4 m, 8 sides) */
export const cageOf = (kind: CageKind, sizes: CageSizes = {}): Cage => {
  const { width = 0.4, depth = width, height = 0.4, radius = 0.2, segments = 8 } = sizes;
  return kind === 'box'
    ? boxCage(width, depth, height)
    : kind === 'cylinder'
      ? cylinderCage(radius, height, Math.max(3, Math.round(segments)))
      : sphereCage(radius);
};

/** a part of the cage to grab: a point, an edge or a face – the points it moves and where it sits */
export interface CageHandle {
  kind: 'point' | 'edge' | 'face';
  points: number[];
  /** a face's index */
  face?: number;
  at: Point;
}

/** every point, edge (at its middle) and face (at its centre) of the cage */
export const cageHandles = ({ points, faces }: Cage): CageHandle[] => {
  const edges = new Map<string, [number, number]>();
  for (const face of faces) {
    face.forEach((a, corner) => {
      const b = face[(corner + 1) % face.length];
      edges.set(edgeKey(a, b), [a, b]);
    });
  }
  return [
    ...points.map((at, index): CageHandle => ({ kind: 'point', points: [index], at })),
    ...[...edges.values()].map((edge): CageHandle => ({ kind: 'edge', points: edge, at: average(edge.map((index) => points[index])) })),
    ...faces.map((face, index): CageHandle => ({
      kind: 'face',
      points: face,
      face: index,
      at: average(face.map((point) => points[point])),
    })),
  ];
};

/** the cage with the points `moved` shifted by `delta` (each once, however often it is listed) */
export const movePoints = (cage: Cage, moved: number[], delta: Point): Cage => {
  const shifted = new Set(moved);
  return { ...cage, points: cage.points.map((point, index) => (shifted.has(index) ? add(point, delta) : point)) };
};

/**
 * The cage with face `face` pulled out by `delta`: its corners copied and shifted, the face moved onto the copies (it
 * keeps its index) and a side quad on each of its edges – the cage stays closed.
 */
export const extrudeFace = (cage: Cage, face: number, delta: Point): Cage => {
  const corners = cage.faces[face];
  const first = cage.points.length;
  const copies = corners.map((index) => add(cage.points[index], delta));
  const sides = corners.map((index, corner) => {
    const next = (corner + 1) % corners.length;
    return [index, corners[next], first + next, first + corner];
  });
  const faces = cage.faces.map((each, index) => (index === face ? corners.map((_, corner) => first + corner) : each));
  return { ...cage, points: [...cage.points, ...copies], faces: [...faces, ...sides] };
};

/** a face's outward normal (Newell's method, so a face that is not quite flat gets one too) */
export const faceNormal = ({ points, faces }: Cage, face: number): Point => {
  const normal: Point = [0, 0, 0];
  faces[face].forEach((index, corner) => {
    const [x, y, z] = points[index];
    const [nx, ny, nz] = points[faces[face][(corner + 1) % faces[face].length]];
    normal[0] += (y - ny) * (z + nz);
    normal[1] += (z - nz) * (x + nx);
    normal[2] += (x - nx) * (y + ny);
  });
  const length = Math.hypot(...normal) || 1;
  return scale(normal, 1 / length);
};

/** the cage with the edges `edges` sharp (or smooth again) */
export const setCreases = (cage: Cage, edges: [number, number][], sharp: boolean): Cage => {
  const keys = new Set(edges.map(([a, b]) => edgeKey(a, b)));
  const kept = (cage.creases ?? []).filter(([a, b]) => !keys.has(edgeKey(a, b)));
  const creases = sharp ? [...kept, ...edges] : kept;
  const { creases: _, ...rest } = cage;
  return creases.length ? { ...rest, creases } : rest;
};

/** whether the edge between `a` and `b` is a crease */
export const isCrease = (cage: Cage, a: number, b: number) => (cage.creases ?? []).some(([x, y]) => edgeKey(x, y) === edgeKey(a, b));
