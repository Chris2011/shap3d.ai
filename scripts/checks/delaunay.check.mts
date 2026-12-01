// Self-check of the face triangulation – run with: node scripts/checks/delaunay.check.mts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { realCorners, refineTriangulation } from '../../src/core/delaunay.ts';

/** as `triangulate` in src/core/geometry.ts does it: Earcut, then refined – with `fewest` over the real corners only */
const triangulate = (outer: THREE.Vector3[], holes: THREE.Vector3[][], fewest = false) => {
  const loops = [outer, ...holes].map((loop) => loop.map((point) => new THREE.Vector2(point.x, point.y)));
  const starts = loops.map((_, index) => loops.slice(0, index).reduce((sum, loop) => sum + loop.length, 0));
  const chosen = loops.map((loop) => (fewest ? realCorners(loop) : loop.map((_, index) => index)));
  const picked = chosen.map((indices, loop) => indices.map((index) => loops[loop][index]));
  const original = chosen.flatMap((indices, loop) => indices.map((index) => starts[loop] + index));
  const earcut = THREE.ShapeUtils.triangulateShape(picked[0], picked.slice(1));
  return refineTriangulation(
    picked.flat(),
    earcut,
    picked.map((loop) => loop.length),
  )
    .map((triangle) => triangle.map((index) => original[index]))
    .flat();
};

const flat = (points: [number, number][]) => points.map(([x, y]) => new THREE.Vector3(x, y, 0));
const triples = (indices: number[]) => Array.from({ length: indices.length / 3 }, (_, index) => indices.slice(index * 3, index * 3 + 3));
const area = (points: THREE.Vector3[], [a, b, c]: number[]) =>
  ((points[b].x - points[a].x) * (points[c].y - points[a].y) - (points[b].y - points[a].y) * (points[c].x - points[a].x)) / 2;
const inCircle = (p: THREE.Vector3[], [a, b, c]: number[], d: number) => {
  const [ax, ay, bx, by, cx, cy] = [p[a].x - p[d].x, p[a].y - p[d].y, p[b].x - p[d].x, p[b].y - p[d].y, p[c].x - p[d].x, p[c].y - p[d].y];
  return (
    ax * (by * (cx * cx + cy * cy) - (bx * bx + by * by) * cy) -
    ay * (bx * (cx * cx + cy * cy) - (bx * bx + by * by) * cx) +
    (ax * ax + ay * ay) * (bx * cy - by * cx)
  );
};

/** every triangle facing up, every corner used, the area of the polygon covered, no corner inside another triangle's circle across an inner edge */
const checkFace = (outer: [number, number][], holes: [number, number][][], expectedArea: number) => {
  const points = [...flat(outer), ...holes.flatMap(flat)];
  const triangles = triples(triangulate(flat(outer), holes.map(flat)));
  assert.equal(triangles.length, outer.length + holes.reduce((sum, hole) => sum + hole.length, 0) + 2 * holes.length - 2, 'triangle count');
  assert.ok(
    triangles.every((triangle) => area(points, triangle) >= -1e-12),
    'all facing up',
  );
  assert.deepEqual(new Set(triangles.flat()).size, points.length, 'every corner used – no crack');
  assert.ok(Math.abs(triangles.reduce((sum, triangle) => sum + area(points, triangle), 0) - expectedArea) < 1e-9, 'area covered');
  for (const triangle of triangles) {
    for (const other of triangles) {
      const shared = other.filter((corner) => triangle.includes(corner));
      const across = other.find((corner) => !triangle.includes(corner));
      if (shared.length === 2 && across !== undefined && area(points, triangle) > 1e-12) {
        assert.ok(inCircle(points, triangle, across) <= 1e-12, `Delaunay across ${shared}`);
      }
    }
  }
  return { points, triangles };
};

// a side of the test block: a flat rectangle with a point in the middle of its top – fanned from that point
{
  const { triangles } = checkFace(
    [
      [0, 0],
      [0.1, 0],
      [0.1, 0.02],
      [0.05, 0.02],
      [0, 0.02],
    ],
    [],
    0.002,
  );
  assert.ok(
    triangles.every((triangle) => triangle.includes(3)),
    'fanned from the collinear point',
  );
}
// exactly collinear points (Earcut drops them) are put back
checkFace(
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [2, 2],
    [1, 2],
    [0, 2],
  ],
  [],
  4,
);
// a square with a hole: no splinters out to the outer corners
checkFace(
  [
    [0, 0],
    [10, 0],
    [10, 10],
    [0, 10],
  ],
  [
    [
      [4, 4],
      [4, 6],
      [6, 6],
      [6, 4],
    ],
  ],
  96,
);
// a U shape and a long rounded-off strip
checkFace(
  [
    [0, 0],
    [3, 0],
    [3, 3],
    [2, 3],
    [2, 1],
    [1, 1],
    [1, 3],
    [0, 3],
  ],
  [],
  7,
);
const strip: [number, number][] = [];
for (let step = 0; step <= 8; step++) {
  const angle = (Math.PI / 2) * (step / 8);
  strip.push([10 + Math.cos(angle - Math.PI / 2), 0.5 + Math.sin(angle - Math.PI / 2) * 0.5]);
}
checkFace(
  [[0, -0], ...strip, [0, 1]],
  [],
  (() => {
    const all = [[0, 0], ...strip, [0, 1]];
    return all.reduce((sum, [x, y], index) => sum + (x * all[(index + 1) % all.length][1] - all[(index + 1) % all.length][0] * y) / 2, 0);
  })(),
);
// the fewest triangles, as a face is shown: points on a straight side left out
const fewest = (outer: [number, number][], holes: [number, number][][] = []) => triples(triangulate(flat(outer), holes.map(flat), true));
// the side of the test block – a long rectangle with a point in the middle of its top: two triangles, like a square
assert.equal(
  fewest([
    [0, 0],
    [0.1, 0],
    [0.1, 0.02],
    [0.05, 0.02],
    [0, 0.02],
  ]).length,
  2,
);
// a long strip with many points along its sides: still two triangles
const side: [number, number][] = [];
for (let step = 0; step <= 20; step++) {
  side.push([step * 0.05, 0]);
}
for (let step = 20; step >= 0; step--) {
  side.push([step * 0.05, 0.3]);
}
const stripTriangles = fewest(side);
assert.equal(stripTriangles.length, 2);
assert.deepEqual(new Set(stripTriangles.flat()), new Set([0, 20, 21, 41]), 'only the four real corners');
// a square with a round hole: 4 + 24 corners and one hole – 28 triangles, no more
const round: [number, number][] = Array.from({ length: 24 }, (_, step) => [
  5 + Math.cos((-step / 24) * 2 * Math.PI),
  5 + Math.sin((-step / 24) * 2 * Math.PI),
]);
assert.equal(
  fewest(
    [
      [0, 0],
      [5, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ],
    [round],
  ).length,
  28,
);
// a point a hair off the line (2 µm) is a real corner and stays
assert.equal(
  fewest([
    [0, 0],
    [0.1, 0],
    [0.1, 0.02],
    [0.05, 0.020002],
    [0, 0.02],
  ]).length,
  3,
);
console.log('delaunay ok');
