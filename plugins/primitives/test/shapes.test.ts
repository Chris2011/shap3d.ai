import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SHAPE_KINDS, barrelRoof, defaultsOf, gear, prism, shapeCode, type Point, type PolyFace } from '../src/shapes.ts';

const key = (point: Point) => point.map((value) => value.toFixed(6)).join(',');
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** twice the area vector of a flat loop (Newell) */
const newell = (loop: Point[]) =>
  loop.reduce(
    (sum, point, index) => {
      const next = loop[(index + 1) % loop.length];
      const term = cross(point, next);
      return [sum[0] + term[0], sum[1] + term[1], sum[2] + term[2]] as Point;
    },
    [0, 0, 0] as Point,
  );
const size = (vector: Point) => Math.hypot(...vector);

/** closed and facing out: every edge (holes included) walked once each way; the volume by the divergence theorem */
const volumeOf = ({ points, faces }: { points: Point[]; faces: PolyFace[] }) => {
  const edges = new Map<string, number>();
  let volume = 0;
  for (const face of faces) {
    const spec = Array.isArray(face) ? { outer: face, holes: [] as number[][] } : face;
    const loops = [spec.outer, ...spec.holes].map((loop) => loop.map((index) => points[index]));
    for (const [index, loop] of loops.entries()) {
      // a hole runs the other way round its face than the outline
      const walk = index === 0 ? loop : [...loop].reverse();
      walk.forEach((point, at) => {
        const edge = `${key(point)}|${key(walk[(at + 1) % walk.length])}`;
        edges.set(edge, (edges.get(edge) ?? 0) + 1);
      });
    }
    const outer = newell(loops[0]);
    const area = size(outer) / 2 - loops.slice(1).reduce((sum, hole) => sum + size(newell(hole)) / 2, 0);
    const normal = outer.map((value) => value / size(outer)) as Point;
    volume += ((loops[0][0][0] * normal[0] + loops[0][0][1] * normal[1] + loops[0][0][2] * normal[2]) * area) / 3;
  }
  for (const [edge, times] of edges) {
    const [a, b] = edge.split('|');
    assert.equal(times, 1, `edge ${edge} walked ${times}×`);
    assert.equal(edges.get(`${b}|${a}`), 1, `edge ${edge} has no opposite`);
  }
  assert.ok(volume > 0, `faces face inwards (volume ${volume})`);
  return volume;
};

test('a prism with a hole is closed, faces out and has area × height', () => {
  const square: [number, number][] = [
    [0, 0],
    [2, 0],
    [2, 2],
    [0, 2],
  ];
  const hole: [number, number][] = [
    [0.5, 0.5],
    [1.5, 0.5],
    [1.5, 1.5],
    [0.5, 1.5],
  ];
  assert.ok(Math.abs(volumeOf(prism(square, [hole], 3)) - (4 - 1) * 3) < 1e-9);
});

test('a barrel roof: a half cylinder lying along y, on the ground, centred', () => {
  const roof = barrelRoof(1, 2, 12);
  const volume = volumeOf(roof);
  // the half disc as 12 straight pieces: ½ · 12 · r² · sin(15°) · length
  assert.ok(Math.abs(volume - 0.5 * 12 * 0.25 * Math.sin(Math.PI / 12) * 2) < 1e-9);
  const zs = roof.points.map((point) => point[2]);
  const ys = roof.points.map((point) => point[1]);
  assert.ok(Math.min(...zs) === 0 && Math.abs(Math.max(...zs) - 0.5) < 1e-9);
  assert.deepEqual([Math.min(...ys), Math.max(...ys)], [-1, 1]);
});

test('a gear: closed, with its bore, tip and root where the module puts them', () => {
  const plain = gear(20, 0.005, 0.02, 0);
  const bored = gear(20, 0.005, 0.02, 0.02);
  const solid = volumeOf(plain);
  const withBore = volumeOf(bored);
  // the bore takes a 24-gon of radius 10 mm, 20 mm high
  assert.ok(Math.abs(solid - withBore - 0.5 * 24 * 0.01 ** 2 * Math.sin((2 * Math.PI) / 24) * 0.02) < 1e-12);
  const radii = plain.points.map(([x, y]) => Math.hypot(x, y));
  assert.ok(Math.abs(Math.max(...radii) - 0.055) < 1e-9 && Math.abs(Math.min(...radii) - 0.04375) < 1e-9);
  // a bore wider than the root circle allows is left out
  assert.equal(gear(20, 0.005, 0.02, 0.2).faces.length, plain.faces.length);
});

test('every shape gives a script call standing on the point, with its name', () => {
  for (const kind of SHAPE_KINDS) {
    const code = shapeCode(kind, defaultsOf(kind), [1, 2, 0.5], `Shape "${kind}"`);
    assert.ok(code.startsWith('s3d.'), kind);
    assert.ok(code.includes(JSON.stringify(`Shape "${kind}"`)), `${kind} is named`);
  }
  assert.equal(
    shapeCode('cylinder', { radius: 0.3, height: 1, segments: 7.6 }, [1, 2, 0], 'Zylinder'),
    's3d.cylinder([1, 2, 0], 0.3, 1, { segments: 8 }).inst.name = "Zylinder";',
  );
  // a sphere and a torus stand on the point, a wedge is centred on it
  assert.ok(shapeCode('sphere', { radius: 0.25, segments: 24 }, [0, 0, 1], 'K').includes('[0, 0, 1.25]'));
  assert.ok(shapeCode('wedge', { width: 1, depth: 0.5, height: 0.3 }, [0, 0, 0], 'K').includes('[-0.5, -0.25, 0]'));
  // too small values are kept to their minimum
  assert.ok(shapeCode('pyramid', { edge: 0.5, height: 0.4, sides: 1 }, [0, 0, 0], 'P').includes('sides: 3'));
});
