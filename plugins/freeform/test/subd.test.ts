import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAGE_KINDS, cageHandles, cageOf, catmullClark, extrudeFace, movePoints, subdivide, triangles, type Cage, type Point } from '../src/subd.ts';

/** every edge met once each way: closed, and all faces turned the same way */
const assertClosed = ({ faces }: Cage) => {
  const directed = new Set<string>();
  for (const face of faces) {
    face.forEach((a, corner) => {
      const key = `${a}>${face[(corner + 1) % face.length]}`;
      assert.ok(!directed.has(key), `edge ${key} twice the same way`);
      directed.add(key);
    });
  }
  for (const key of directed) {
    const [a, b] = key.split('>');
    assert.ok(directed.has(`${b}>${a}`), `edge ${key} has no face on its other side`);
  }
};

/** signed volume of the triangles – positive when the faces point outwards */
const volume = (cage: Cage) => {
  const { vertices, faces } = triangles(cage);
  return faces.reduce((sum, [a, b, c]) => {
    const [p, q, r] = [vertices[a], vertices[b], vertices[c]] as Point[];
    return sum + (p[0] * (q[1] * r[2] - q[2] * r[1]) - p[1] * (q[0] * r[2] - q[2] * r[0]) + p[2] * (q[0] * r[1] - q[1] * r[0])) / 6;
  }, 0);
};

test('a cube smoothed once: 24 quads, its corners at 5/9 of the half side', () => {
  const cube = cageOf('box', { width: 2, depth: 2, height: 2 });
  const once = catmullClark({ ...cube, points: cube.points.map(([x, y, z]) => [x, y, z - 1]) });
  assert.equal(once.faces.length, 24);
  assert.equal(once.points.length, 26);
  assert.ok(once.points.some(([x, y, z]) => [x, y, z].every((value) => Math.abs(Math.abs(value) - 5 / 9) < 1e-12)));
  assertClosed(once);
});

test('every cage stays closed and outward at every level, and shrinks inside its cage', () => {
  for (const kind of CAGE_KINDS) {
    const cage = cageOf(kind);
    assertClosed(cage);
    let last = volume(cage);
    assert.ok(last > 0, `${kind} cage points outwards`);
    for (let level = 1; level <= 3; level++) {
      const smoothed = subdivide(cage, level);
      assertClosed(smoothed);
      const now = volume(smoothed);
      assert.ok(now > 0 && now < last, `${kind} level ${level}: ${now} not below ${last}`);
      last = now;
    }
  }
});

test('the sphere comes close to its radius, resting on the ground', () => {
  const sphere = subdivide(cageOf('sphere', { radius: 0.5 }), 4);
  for (const [x, y, z] of sphere.points) {
    assert.ok(Math.abs(Math.hypot(x, y, z - 0.5) - 0.5) < 0.01);
  }
});

test('an open border stays on its curve and keeps its middles', () => {
  const square: Cage = {
    points: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
    ],
    faces: [[0, 1, 2, 3]],
  };
  const once = catmullClark(square);
  assert.equal(once.faces.length, 4);
  assert.ok(once.points.every(([, , z]) => z === 0));
  assert.ok(once.points.some(([x, y]) => x === 0.5 && y === 0));
});

test('levels are whole and at most 4; the triangles cover every face', () => {
  assert.equal(subdivide(cageOf('box'), 9).faces.length, 6 * 4 ** 4);
  assert.equal(subdivide(cageOf('box'), -1).faces.length, 6);
  assert.equal(triangles(cageOf('cylinder', { segments: 8 })).faces.length, 2 * 6 + 8 * 2);
});

test('a box cage has 8 points, 12 edges and 6 faces to grab; moving shifts each point once', () => {
  const box = cageOf('box', { width: 2, height: 2 });
  const handles = cageHandles(box);
  assert.deepEqual(
    ['point', 'edge', 'face'].map((kind) => handles.filter((handle) => handle.kind === kind).length),
    [8, 12, 6],
  );
  const top = handles.find((handle) => handle.kind === 'face' && handle.at[2] === 2)!;
  assert.deepEqual(top.at, [0, 0, 2]);
  const raised = movePoints(box, [...top.points, top.points[0]], [0, 0, 1]);
  assert.deepEqual(raised.points.slice(4), [
    [-1, -1, 3],
    [1, -1, 3],
    [1, 1, 3],
    [-1, 1, 3],
  ]);
  assert.deepEqual(raised.points.slice(0, 4), box.points.slice(0, 4));
  assertClosed(subdivide(raised, 2));
});

test('a face pulled out: 4 new points and 4 sides, the face keeps its index, the cage stays closed and grows', () => {
  const box = cageOf('box', { width: 2, height: 2 });
  const top = box.faces.findIndex((face) => face.every((index) => box.points[index][2] === 2));
  const pulled = extrudeFace(box, top, [0, 0, 1]);
  assert.equal(pulled.points.length, 12);
  assert.equal(pulled.faces.length, 10);
  assert.ok(pulled.faces[top].every((index) => pulled.points[index][2] === 3));
  assertClosed(pulled);
  assert.ok(Math.abs(volume(pulled) - 12) < 1e-9);
  assertClosed(subdivide(pulled, 2));
});
