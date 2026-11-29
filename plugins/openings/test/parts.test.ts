import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  DEFAULT_DOOR,
  DEFAULT_WINDOW,
  archRise,
  boxMesh,
  clipOutline,
  frameMesh,
  insetOutline,
  normalized,
  openingOutline,
  outlineOf,
  ringMesh,
  type Mesh,
} from '../src/parts.ts';
import { openingPieces } from '../src/pieces.ts';

const key = (point: number[]) => point.map((value) => value.toFixed(6)).join(',');

/** closed and facing out: every edge is walked once each way, and the volume (divergence theorem) is positive */
const volumeOf = (mesh: Mesh) => {
  const edges = new Map<string, number>();
  let volume = 0;
  for (const face of mesh.faces) {
    const points = face.map((index) => mesh.vertices[index]);
    for (let i = 0; i < points.length; i++) {
      const edge = `${key(points[i])}|${key(points[(i + 1) % points.length])}`;
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
    for (let i = 1; i + 1 < points.length; i++) {
      const [a, b, c] = [points[0], points[i], points[i + 1]];
      volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
  }
  for (const [edge, count] of edges) {
    const [a, b] = edge.split('|');
    assert.equal(count, 1, `edge ${edge} walked ${count}×`);
    assert.equal(edges.get(`${b}|${a}`), 1, `edge ${edge} has no opposite`);
  }
  assert.ok(volume > 0, `faces face inwards (volume ${volume})`);
  return volume;
};

test('a box and a frame are closed and face out', () => {
  assert.ok(Math.abs(volumeOf(boxMesh([0, 0, 0], [2, 3, 4])) - 24) < 1e-9);
  // a 1 × 1 frame with 0.1 bars, 0.07 deep: (1 − 0.8²) · 0.07
  assert.ok(Math.abs(volumeOf(frameMesh(0, 0, 1, 1, 0.1, 0.1, 0.17)) - 0.36 * 0.07) < 1e-9);
});

test('a window: frame, one sash with glass per side, bars, two sills – all closed', () => {
  const pieces = openingPieces({ ...DEFAULT_WINDOW, sashes: 2, barsAcross: 1, barsUpright: 1 }, 0.3);
  const count = (name: string) => pieces.filter((piece) => piece.name === name).length;
  assert.equal(count('frame'), 1);
  assert.equal(count('sash'), 2);
  assert.equal(count('glass'), 2);
  assert.equal(count('bar'), 2 * 2 * 2); // per sash one across and one upright, on both faces
  assert.equal(count('sill'), 2);
  assert.equal(count('handle'), 2); // one inside on each sash
  pieces.forEach((piece) => volumeOf(piece.mesh));
  // the frame sits in the middle of the wall
  const ys = pieces.find((piece) => piece.name === 'frame')!.mesh.vertices.map((point) => point[1]);
  assert.ok(Math.abs((Math.min(...ys) + Math.max(...ys)) / 2 - 0.15) < 1e-9);
});

test('a door: three-sided frame, leaf and handles; a thin wall gets no inner sill', () => {
  const pieces = openingPieces({ ...DEFAULT_DOOR, hinge: 'right' }, 0.08);
  assert.deepEqual(
    pieces.map((piece) => piece.name),
    ['frame', 'frame', 'frame', 'leaf', 'handle', 'handle'],
  );
  pieces.forEach((piece) => volumeOf(piece.mesh));
  // hinges on the right: the handle is near the left jamb
  assert.ok(pieces[4].mesh.vertices.every((point) => point[0] < 0.2));
  assert.equal(openingPieces(DEFAULT_WINDOW, 0.08).filter((piece) => piece.name === 'sill').length, 1);
});

test('a fixed window: panes in the frame with mullions, no sashes and no handles', () => {
  const pieces = openingPieces({ ...DEFAULT_WINDOW, operation: 'fixed', sashes: 3, barsAcross: 1 }, 0.3);
  const count = (name: string) => pieces.filter((piece) => piece.name === name).length;
  assert.deepEqual([count('sash'), count('glass'), count('mullion'), count('handle'), count('bar')], [0, 3, 2, 0, 6]);
  pieces.forEach((piece) => volumeOf(piece.mesh));
});

test('sliding sashes overlap and run one behind the other', () => {
  const sashes = openingPieces({ ...DEFAULT_WINDOW, operation: 'sliding', sashes: 2 }, 0.3).filter((piece) => piece.name === 'sash');
  const span = (piece: (typeof sashes)[number], axis: 0 | 1) => {
    const values = piece.mesh.vertices.map((point) => point[axis]);
    return [Math.min(...values), Math.max(...values)];
  };
  const [[aLeft, aRight], [bLeft, bRight]] = sashes.map((piece) => span(piece, 0));
  assert.ok(bLeft < aRight, 'the sashes overlap');
  assert.ok(Math.abs(aLeft - 0.06) < 1e-9 && Math.abs(bRight - (DEFAULT_WINDOW.width - 0.06)) < 1e-9, 'they fill the frame');
  const [[aFront, aBack], [bFront, bBack]] = sashes.map((piece) => span(piece, 1));
  assert.ok(aBack <= bFront + 1e-9 || bBack <= aFront + 1e-9, 'one behind the other');
  sashes.forEach((piece) => volumeOf(piece.mesh));
});

test('a glazed door: the leaf is a frame round a glass pane', () => {
  const pieces = openingPieces({ ...DEFAULT_DOOR, glazed: true }, 0.3);
  assert.deepEqual(
    pieces.map((piece) => piece.name),
    ['frame', 'frame', 'frame', 'leaf', 'glass', 'handle', 'handle'],
  );
  pieces.forEach((piece) => volumeOf(piece.mesh));
});

test('a double door: two leaves meeting in the middle, a handle by the middle on each', () => {
  const pieces = openingPieces({ ...DEFAULT_DOOR, width: 1.6, sashes: 2, glazed: true }, 0.3);
  const of = (name: string) => pieces.filter((piece) => piece.name === name);
  assert.deepEqual([of('leaf').length, of('glass').length, of('handle').length], [2, 2, 4]);
  const span = (piece: (typeof pieces)[number]) => {
    const xs = piece.mesh.vertices.map((point) => point[0]);
    return [Math.min(...xs), Math.max(...xs)];
  };
  const [[, firstRight], [secondLeft]] = of('leaf').map(span);
  assert.ok(firstRight < 0.8 && secondLeft > 0.8 && secondLeft - firstRight < 0.01, 'they meet in the middle');
  assert.ok(
    of('handle').every((handle) => Math.abs((span(handle)[0] + span(handle)[1]) / 2 - 0.8) < 0.15),
    'handles by the middle',
  );
  pieces.forEach((piece) => volumeOf(piece.mesh));
});

test('a roller shutter: box above the window, rails beside it, the curtain let down as far as asked', () => {
  const pieces = openingPieces({ ...DEFAULT_WINDOW, shutter: true, shutterDown: 0.5 }, 0.3);
  const of = (name: string) => pieces.filter((piece) => piece.name === name);
  assert.deepEqual([of('shutterBox').length, of('rail').length, of('curtain').length], [1, 2, 1]);
  const zs = of('curtain')[0].mesh.vertices.map((point) => point[2]);
  assert.ok(Math.abs(Math.max(...zs) - Math.min(...zs) - DEFAULT_WINDOW.height / 2) < 1e-9, 'half down');
  // all of it in front of the wall
  assert.ok(
    [...of('shutterBox'), ...of('rail'), ...of('curtain')].every((piece) => piece.mesh.vertices.every((point) => point[1] <= 1e-9)),
  );
  pieces.forEach((piece) => volumeOf(piece.mesh));
  assert.equal(
    openingPieces({ ...DEFAULT_WINDOW, shutter: true, shutterDown: 0 }, 0.3).filter((piece) => piece.name === 'curtain').length,
    0,
  );
});

test('an arched window: the outline is a rectangle under an arc, the frame follows it, a fixed pane above the transom', () => {
  const [width, height] = [1, 1.6];
  // a round arch: its corners on a circle round the springing line's middle, radius half the width
  const outline = outlineOf(width, height, 0.5);
  assert.equal(outline.length, 2 + 13);
  assert.ok(outline.slice(2).every(([x, z]) => Math.abs(Math.hypot(x - 0.5, z - 1.1) - 0.5) < 1e-9));
  assert.ok(Math.abs(Math.max(...outline.map(([, z]) => z)) - height) < 1e-9, 'the crown is at the height');
  // a flatter arch: its crown at the height, both ends on the springing line
  const flat = outlineOf(width, height, 0.2);
  assert.deepEqual(flat[2], [1, height - 0.2]);
  assert.deepEqual(flat[flat.length - 1], [0, height - 0.2]);
  assert.ok(Math.abs(Math.max(...flat.map(([, z]) => z)) - height) < 1e-9);
  // the inset keeps every side the bar's width away
  const inner = insetOutline(outline, 0.06);
  assert.ok(Math.abs(inner[0][0] - 0.06) < 1e-9 && Math.abs(inner[0][1] - 0.06) < 1e-9);
  assert.ok(inner.slice(3, -1).every(([x, z]) => Math.abs(Math.hypot(x - 0.5, z - 1.1) - 0.44) < 0.003));
  const shoelace = (points: [number, number][]) =>
    Math.abs(
      points.reduce(
        (sum, [x, z], index) => sum + x * points[(index + 1) % points.length][1] - points[(index + 1) % points.length][0] * z,
        0,
      ),
    ) / 2;
  assert.ok(Math.abs(volumeOf(ringMesh(outline, 0.06, 0, 0.07)) - (shoelace(outline) - shoelace(inner)) * 0.07) < 1e-9);

  const pieces = openingPieces({ ...DEFAULT_WINDOW, width, height, arch: 0.5, shutter: true, sashes: 2 }, 0.3);
  const of = (name: string) => pieces.filter((piece) => piece.name === name);
  assert.deepEqual(
    [of('frame').length, of('transom').length, of('glass').length, of('sash').length, of('shutterBox').length],
    [1, 1, 3, 2, 0],
  );
  pieces.forEach((piece) => volumeOf(piece.mesh));
  // the sashes stay below the transom, the fanlight above it
  assert.ok(of('sash').every((piece) => piece.mesh.vertices.every((point) => point[2] <= 1.1 - 0.06 + 1e-9)));
  assert.ok(of('glass')[0].mesh.vertices.every((point) => point[2] >= 1.1 - 1e-9));
  // the rise is kept to a half circle
  assert.equal(archRise({ ...DEFAULT_WINDOW, width: 1, arch: 2 }), 0.5);
});

test('an arched door: one frame round the arch open at the floor, arched leaves – single, double and glazed', () => {
  const single = openingPieces({ ...DEFAULT_DOOR, width: 1, height: 2.3, arch: 0.5 }, 0.3);
  assert.deepEqual(
    single.map((piece) => piece.name),
    ['frame', 'leaf', 'handle', 'handle'],
  );
  single.forEach((piece) => volumeOf(piece.mesh));
  // the frame stands on the floor, its crown at the height; the leaf stays inside it
  const zs = (piece: (typeof single)[number]) => piece.mesh.vertices.map((point) => point[2]);
  assert.ok(Math.min(...zs(single[0])) === 0 && Math.abs(Math.max(...zs(single[0])) - 2.3) < 1e-9);
  assert.ok(Math.abs(Math.min(...zs(single[1])) - 0.01) < 1e-9 && Math.max(...zs(single[1])) < 2.3 - 0.045);

  const double = openingPieces({ ...DEFAULT_DOOR, width: 1.6, height: 2.5, arch: 0.8, sashes: 2, glazed: true }, 0.3);
  const of = (name: string) => double.filter((piece) => piece.name === name);
  assert.deepEqual([of('frame').length, of('leaf').length, of('glass').length, of('handle').length], [1, 2, 2, 4]);
  double.forEach((piece) => volumeOf(piece.mesh));
  // the two leaves meet in the middle, mirror images of each other
  const xs = of('leaf').map((piece) => piece.mesh.vertices.map((point) => point[0]));
  assert.ok(Math.max(...xs[0]) < 0.8 && Math.min(...xs[1]) > 0.8);
  assert.ok(Math.abs(Math.min(...xs[0]) + Math.max(...xs[1]) - 1.6) < 1e-9);

  // clipping keeps the part between the lines, with corners where they cross
  assert.deepEqual(
    clipOutline(
      [
        [0, 0],
        [2, 0],
        [2, 1],
        [0, 1],
      ],
      0.5,
      1,
    ),
    [
      [0.5, 0],
      [1, 0],
      [1, 1],
      [0.5, 1],
    ],
  );
});

test('a round window: a circle as wide as high, a ring round one pane, bars as chords – no sills, sashes or shutter', () => {
  const params = normalized({ ...DEFAULT_WINDOW, width: 0.8, height: 1.5, round: true, shutter: true, barsAcross: 1, barsUpright: 1 });
  assert.equal(params.height, 0.8);
  const outline = openingOutline(params);
  assert.equal(outline.length, 24);
  assert.ok(outline.every(([x, z]) => Math.abs(Math.hypot(x - 0.4, z - 0.4) - 0.4) < 1e-9));
  assert.deepEqual(
    outline[0].map((value) => Math.round(value * 1e9) / 1e9),
    [0.4, 0],
  );
  const pieces = openingPieces(params, 0.3);
  assert.deepEqual(
    pieces.map((piece) => piece.name),
    ['frame', 'glass', 'bar', 'bar', 'bar', 'bar'],
  );
  pieces.forEach((piece) => volumeOf(piece.mesh));
  // the bars stay inside the circle
  assert.ok(pieces.slice(2).every((piece) => piece.mesh.vertices.every(([x, , z]) => Math.hypot(x - 0.4, z - 0.4) < 0.4)));
  // a door is never round
  assert.equal(openingOutline({ ...DEFAULT_DOOR, round: true }).length, 4);
});
