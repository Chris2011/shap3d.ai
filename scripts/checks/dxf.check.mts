// Self-check of the DXF import's reader – run with: node scripts/checks/dxf.check.mts
import assert from 'node:assert/strict';
import {
  bulgePoints,
  decodeDxf,
  mtextLines,
  paletteColor,
  parseDxf,
  planeAxes,
  splinePoints,
} from '../../src/plugins/builtin/imports/dxfParse.ts';
import * as THREE from 'three';
import { createServer } from 'vite';
import type * as ModelModule from '../../src/core/model.ts';
import { dxfText, insertPlace, layerName, modelBlocks, paletteIndex } from '../../src/plugins/builtin/imports/dxfExport.ts';

/** a DXF file from [code, value] pairs */
const dxf = (pairs: (string | number)[][]) => pairs.flat().join('\n') + '\n';
const section = (name: string, body: (string | number)[][]) => [[0, 'SECTION'], [2, name], ...body, [0, 'ENDSEC']];

const drawing = parseDxf(
  dxf([
    ...section('HEADER', [
      [9, '$INSUNITS'],
      [70, 4],
    ]),
    ...section('ENTITIES', [
      [0, 'LINE'],
      [8, 'Walls'],
      [10, 0],
      [20, 0],
      [30, 0],
      [11, 1000],
      [21, 0],
      [31, 0],
      // a closed square with one rounded side (bulge 1: a half circle from (0,0) to (2,0) – counter-clockwise, below)
      [0, 'LWPOLYLINE'],
      [8, '0'],
      [90, 4],
      [70, 1],
      [10, 0],
      [20, 0],
      [42, 1],
      [10, 2],
      [20, 0],
      [10, 2],
      [20, 2],
      [10, 0],
      [20, 2],
      [0, 'CIRCLE'],
      [8, 'Holes'],
      [10, 5],
      [20, 5],
      [30, 0],
      [40, 1],
      [0, 'ARC'],
      [8, 'Holes'],
      [10, 0],
      [20, 0],
      [30, 0],
      [40, 2],
      [50, 0],
      [51, 90],
      [0, 'POLYLINE'],
      [8, 'Old'],
      [70, 0],
      [0, 'VERTEX'],
      [10, 0],
      [20, 0],
      [30, 1],
      [0, 'VERTEX'],
      [10, 3],
      [20, 4],
      [30, 1],
      [0, 'SEQEND'],
      [0, 'INSERT'],
      [8, '0'],
      [2, 'Door'],
      [0, 'HATCH'],
      [8, '0'],
    ]),
    [0, 'EOF'],
  ]),
);

assert.equal(drawing.unit, 0.001, 'millimetres');
assert.deepEqual(drawing.skipped, { INSERT: 1, HATCH: 1 });
const byLayer = (layer: string) => drawing.segments.filter((segment) => segment.layer === layer);
assert.deepEqual(byLayer('Walls'), [{ start: [0, 0, 0], end: [1000, 0, 0], layer: 'Walls' }]);

// the circle: 24 segments, every point 1 from its centre
const holes = byLayer('Holes');
const circle = holes.slice(0, 24);
assert.ok(circle.every(({ start }) => Math.abs(Math.hypot(start[0] - 5, start[1] - 5) - 1) < 1e-9));
// the quarter arc: 6 segments from (2,0) to (0,2)
const arc = holes.slice(24);
assert.equal(arc.length, 6);
assert.ok(Math.abs(arc[0].start[0] - 2) < 1e-9 && Math.abs(arc[5].end[1] - 2) < 1e-9 && Math.abs(arc[5].end[0]) < 1e-9);

// the polyline: closed back to (0,0); its rounded side dips to y = −1 halfway
const square = byLayer('0');
assert.deepEqual(square[square.length - 1].end, [0, 0, 0]);
const lowest = Math.min(...square.map(({ start }) => start[1]));
assert.ok(Math.abs(lowest + 1) < 1e-9, `lowest ${lowest}`);

// the old-style polyline at z = 1
assert.deepEqual(byLayer('Old'), [{ start: [0, 0, 1], end: [3, 4, 1], layer: 'Old' }]);

// bulges: a negative one goes the other way round (above), a small one stays close to the chord
assert.ok(Math.abs(Math.max(...bulgePoints([0, 0, 0], [2, 0, 0], -1).map((point) => point[1])) - 1) < 1e-9);
const flat = bulgePoints([0, 0, 0], [2, 0, 0], 0.1);
assert.ok(Math.min(...flat.map((point) => point[1])) > -0.11 && Math.min(...flat.map((point) => point[1])) < -0.09);

// no unit given: null; not a DXF file: an error
assert.equal(parseDxf(dxf([...section('ENTITIES', []), [0, 'EOF']])).unit, null);
assert.throws(() => parseDxf('hello\nworld\n'));
// blocks: a chair drawn from its base point (10,10), placed twice – the second time turned by 90° and twice as big; a
// table block that holds the chair; an empty block is dropped
const withBlocks = parseDxf(
  dxf([
    ...section('BLOCKS', [
      [0, 'BLOCK'],
      [2, 'Chair'],
      [10, 10],
      [20, 10],
      [30, 0],
      [0, 'LINE'],
      [8, '0'],
      [10, 10],
      [20, 10],
      [11, 11],
      [21, 10],
      [0, 'ENDBLK'],
      [0, 'BLOCK'],
      [2, 'Table'],
      [10, 0],
      [20, 0],
      [0, 'INSERT'],
      [8, 'Furniture'],
      [2, 'Chair'],
      [10, 2],
      [20, 0],
      [0, 'ENDBLK'],
      [0, 'BLOCK'],
      [2, '*Paper_Space'],
      [0, 'ENDBLK'],
    ]),
    ...section('ENTITIES', [
      [0, 'INSERT'],
      [8, 'Furniture'],
      [2, 'Chair'],
      [10, 5],
      [20, 0],
      [0, 'INSERT'],
      [8, 'Furniture'],
      [2, 'Chair'],
      [10, 0],
      [20, 5],
      [41, 2],
      [42, 2],
      [50, 90],
      [0, 'INSERT'],
      [2, 'Table'],
      [0, 'INSERT'],
      [2, 'Nowhere'],
    ]),
    [0, 'EOF'],
  ]),
);
assert.deepEqual(Object.keys(withBlocks.blocks), ['Chair', 'Table']);
assert.deepEqual(withBlocks.blocks.Chair.base, [10, 10, 0]);
assert.deepEqual(withBlocks.blocks.Chair.segments, [{ start: [10, 10, 0], end: [11, 10, 0], layer: '0' }]);
assert.deepEqual(withBlocks.blocks.Table.inserts[0], { block: 'Chair', at: [2, 0, 0], scale: [1, 1, 1], rotation: 0, layer: 'Furniture' });
assert.equal(withBlocks.inserts.length, 3);
assert.deepEqual(withBlocks.inserts[1], { block: 'Chair', at: [0, 5, 0], scale: [2, 2, 1], rotation: 90, layer: 'Furniture' });
assert.deepEqual(withBlocks.skipped, { INSERT: 1 });
assert.equal(withBlocks.segments.length, 0);

// writing: what is written reads back the same, in mm; layer names CAD programs refuse are made safe
const written = parseDxf(
  dxfText({
    segments: [
      { start: [0, 0, 0], end: [1000, 0, 0], layer: 'Walls' },
      { start: [0, 0, 0], end: [0, 0, 2500.5], layer: '0' },
    ],
  }),
);
assert.equal(written.unit, 0.001);
assert.deepEqual(written.segments, [
  { start: [0, 0, 0], end: [1000, 0, 0], layer: 'Walls' },
  { start: [0, 0, 0], end: [0, 0, 2500.5], layer: '0' },
]);
assert.equal(layerName('a/b:c'), 'a_b_c');
assert.equal(layerName('Untagged'), '0');
assert.equal(layerName(undefined), '0');

// splines: a quarter circle as a NURBS curve lies on the circle, with as many segments as an arc
const quarter = splinePoints(
  2,
  [0, 0, 0, 1, 1, 1],
  [
    [1, 0, 0],
    [1, 1, 0],
    [0, 1, 0],
  ],
  [1, Math.SQRT1_2, 1],
)!;
assert.equal(quarter.length, 7);
assert.ok(quarter.every(([x, y]) => Math.abs(Math.hypot(x, y) - 1) < 1e-9));
// a straight one is one line; numbers that make no curve are none
const straight: [number, number, number][] = [0, 1, 2, 3].map((x) => [x, x, 0]);
assert.deepEqual(splinePoints(3, [0, 0, 0, 0, 1, 1, 1, 1], straight), [
  [0, 0, 0],
  [3, 3, 0],
]);
assert.equal(splinePoints(3, [0, 0, 0, 1, 1, 1], straight), null, 'too few knots');
assert.equal(splinePoints(3, [0, 0, 0, 0, 1, 1, NaN, 1], straight), null);
assert.equal(splinePoints(1e9, [], straight), null);
const curved = parseDxf(
  dxf([
    ...section('ENTITIES', [
      // uneven inner knots: compared with Bézier pieces below
      [0, 'SPLINE'],
      [8, 'Curve'],
      [71, 3],
      ...[0, 0, 0, 0, 1, 1, 1, 3, 3, 3, 3].map((knot) => [40, knot]),
      ...[0, 1, 2, 3, 4, 5, 6].flatMap((x) => [
        [10, x],
        [20, [0, 2, 2, 0, -2, -2, 0][x]],
        [30, 0],
      ]),
      [0, 'SPLINE'],
      [8, 'Through'],
      [71, 3],
      ...[0, 1, 2].flatMap((x) => [
        [11, x],
        [21, x % 2],
        [31, 5],
      ]),
      [0, 'SPLINE'],
      [8, 'Broken'],
      [71, 3],
      [10, 0],
      [20, 0],
      // half an ellipse, 4 long and 2 wide, turned by 90°; and a whole one seen from below
      [0, 'ELLIPSE'],
      [8, 'Half'],
      [10, 1],
      [20, 1],
      [11, 0],
      [21, 2],
      [40, 0.5],
      [41, 0],
      [42, Math.PI],
      [0, 'ELLIPSE'],
      [8, 'Below'],
      [11, 2],
      [21, 0],
      [230, -1],
      [40, 0.5],
    ]),
    [0, 'EOF'],
  ]),
);
assert.deepEqual(curved.skipped, { SPLINE: 1 });
const of = (layer: string) => curved.segments.filter((segment) => segment.layer === layer);
const ends = (layer: string) =>
  [of(layer)[0].start, of(layer).at(-1)!.end].map((point) => point.map((part) => Math.round(part * 1e9) / 1e9 + 0));
assert.deepEqual(ends('Curve'), [
  [0, 0, 0],
  [6, 0, 0],
]);
assert.ok(
  of('Curve').some(({ end }) => Math.hypot(end[0] - 3, end[1]) < 1e-9),
  'runs through the knot in the middle',
);
assert.ok(Math.abs(Math.max(...of('Curve').map(({ end }) => end[1])) - 1.5) < 0.05, 'as high as its first Bézier piece');
assert.deepEqual(ends('Through'), [
  [0, 0, 5],
  [2, 0, 5],
]);
assert.ok(of('Through').some(({ end }) => Math.hypot(end[0] - 1, end[1] - 1, end[2] - 5) < 1e-9));
assert.equal(of('Half').length, 12);
assert.deepEqual(ends('Half'), [
  [1, 3, 0],
  [1, -1, 0],
]);
assert.ok(Math.abs(Math.min(...of('Half').map(({ end }) => end[0]))) < 1e-9, 'bulges to the left of its long axis');
assert.equal(of('Below').length, 24);
assert.ok(of('Below')[0].end[1] < 0, 'the other way round');

// mirrored entities are drawn in a plane seen from below: x runs the other way. A block in 3 columns and 2 rows, turned
// by 90°, and a mirrored one
const mirrored = parseDxf(
  dxf([
    ...section('BLOCKS', [
      [0, 'BLOCK'],
      [2, 'Post'],
      [0, 'LINE'],
      [11, 1],
      [0, 'ENDBLK'],
    ]),
    ...section('ENTITIES', [
      [0, 'ARC'],
      [8, 'Arc'],
      [10, -10],
      [20, 0],
      [40, 1],
      [50, 0],
      [51, 90],
      [230, -1],
      [0, 'LWPOLYLINE'],
      [8, 'Poly'],
      [10, -5],
      [20, 1],
      [10, -7],
      [20, 1],
      [230, -1],
      [0, 'CIRCLE'],
      [8, 'Upright'],
      [10, 2],
      [20, 3],
      [30, 4],
      [40, 1],
      [210, 1],
      [220, 0],
      [230, 0],
      [0, 'POLYLINE'],
      [8, 'Space'],
      [70, 8],
      [230, -1],
      [0, 'VERTEX'],
      [10, 1],
      [0, 'VERTEX'],
      [10, 2],
      [0, 'SEQEND'],
      [0, 'INSERT'],
      [2, 'Post'],
      [10, 100],
      [41, 5],
      [50, 90],
      [70, 3],
      [71, 2],
      [44, 10],
      [45, 20],
      [0, 'INSERT'],
      [2, 'Post'],
      [10, -8],
      [20, 1],
      [230, -1],
    ]),
    [0, 'EOF'],
  ]),
);
const rounded = (point: number[]) => point.map((part) => Math.round(part * 1e9) / 1e9 + 0);
const drawn = (layer: string) => mirrored.segments.filter((segment) => segment.layer === layer);
assert.deepEqual([drawn('Arc')[0].start, drawn('Arc').at(-1)!.end].map(rounded), [
  [9, 0, 0],
  [10, 1, 0],
]);
assert.deepEqual([drawn('Poly')[0].start, drawn('Poly')[0].end].map(rounded), [
  [5, 1, 0],
  [7, 1, 0],
]);
// facing +x: the plane's x is the drawing's y, its y the drawing's z
assert.ok(drawn('Upright').every(({ start: [x, y, z] }) => Math.abs(x - 4) < 1e-9 && Math.abs(Math.hypot(y - 2, z - 3) - 1) < 1e-9));
assert.deepEqual(drawn('Space')[0].end, [2, 0, 0], 'a polyline in space stays where it is');
assert.deepEqual(
  mirrored.inserts.slice(0, 6).map(({ at }) => rounded(at)),
  [
    [100, 0, 0],
    [100, 10, 0],
    [100, 20, 0],
    [80, 0, 0],
    [80, 10, 0],
    [80, 20, 0],
  ],
);
assert.deepEqual([rounded(mirrored.inserts[6].at), mirrored.inserts[6].up, mirrored.inserts.length], [[8, 1, 0], [0, 0, -1], 7]);

// faces: a triangle and a quad loose on one layer, a polyface mesh, a grid closed around, a smoothed one, a broken face
const vertex = (x: number, y: number, z: number, flags: number) => [
  [0, 'VERTEX'],
  [10, x],
  [20, y],
  [30, z],
  [70, flags],
];
const faceOf = (...corners: number[]) => [[0, 'VERTEX'], [10, 0], [20, 0], [70, 128], ...corners.map((corner, k) => [71 + k, corner])];
const looseFace = (...corners: number[][]) => [
  [0, '3DFACE'],
  [8, 'Skin'],
  ...corners.flatMap(([x, y, z], k) => [
    [10 + k, x],
    [20 + k, y],
    [30 + k, z],
  ]),
];
const solid = parseDxf(
  dxf([
    ...section('ENTITIES', [
      ...looseFace([0, 0, 0], [1, 0, 0], [0, 1, 0]),
      ...looseFace([0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 2]),
      ...looseFace([0, 0, 0], [NaN, 0, 0], [0, 1, 0]),
      [0, 'POLYLINE'],
      [8, 'Body'],
      [70, 64],
      ...[
        [0, 0, 0],
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
      ].flatMap(([x, y, z]) => vertex(x, y, z, 192)),
      ...faceOf(1, 3, 2),
      ...faceOf(1, -2, 4),
      ...faceOf(1, 2, 9),
      [0, 'SEQEND'],
      [0, 'POLYLINE'],
      [8, 'Tube'],
      [70, 16 + 32],
      [71, 2],
      [72, 3],
      ...[0, 1].flatMap((z) => [...vertex(0, 0, z, 64), ...vertex(1, 0, z, 64), ...vertex(0, 1, z, 64)]),
      [0, 'SEQEND'],
      [0, 'POLYLINE'],
      [8, 'Smooth'],
      [70, 16 + 4],
      [71, 9],
      [72, 9],
      [73, 2],
      [74, 2],
      [75, 6],
      ...vertex(50, 50, 50, 64 + 16),
      ...[0, 1].flatMap((x) => [...vertex(x, 0, 0, 64 + 8), ...vertex(x, 1, 0, 64 + 8)]),
      [0, 'SEQEND'],
    ]),
    [0, 'EOF'],
  ]),
);
assert.deepEqual(
  solid.meshes.map(({ layer, corners }) => [layer, corners.length / 3]),
  [
    ['Skin', 3],
    ['Body', 2],
    ['Tube', 6],
    ['Smooth', 2],
  ],
);
assert.deepEqual(solid.meshes[0].corners.slice(6), [
  [0, 0, 1],
  [1, 1, 1],
  [0, 1, 2],
]);
assert.deepEqual(solid.meshes[1].corners.slice(3), [
  [0, 0, 0],
  [1, 0, 0],
  [0, 0, 1],
]);
assert.deepEqual([solid.segments.length, solid.skipped], [0, {}]);

// colours: AutoCAD's palette, a layer's, a face's own; hidden layers; invisible parts stay out
assert.deepEqual([1, 7, 10, 11, 12, 30, 130, 175, 249, 251, 0, 256].map(paletteColor), [
  '#ff0000',
  null,
  '#ff0000',
  '#ff8080',
  '#a50000',
  '#ff8000',
  '#00ffff',
  '#40407f',
  '#261318',
  '#5b5b5b',
  null,
  null,
]);
const tone = (...own: number[][]) => [...looseFace([0, 0, 0], [1, 0, 0], [0, 1, 0]), ...own];
const layerOf = (name: string, flags: number, color: number) => [
  [0, 'LAYER'],
  [2, name],
  [70, flags],
  [62, color],
];
const tinted = parseDxf(
  dxf([
    ...section('TABLES', [
      [0, 'TABLE'],
      [2, 'LAYER'],
      ...layerOf('SKIN', 0, 5),
      ...layerOf('Off', 0, -3),
      ...layerOf('Frozen', 1, 7),
      [0, 'ENDTAB'],
    ]),
    ...section('ENTITIES', [
      ...tone(),
      ...tone([62, 1]),
      ...tone([62, 1], [420, 0x123456]),
      ...tone([62, 0]),
      ...tone([60, 1]),
      [0, 'POLYLINE'],
      [60, 1],
      ...vertex(0, 0, 0, 0),
      ...vertex(1, 0, 0, 0),
      [0, 'SEQEND'],
    ]),
    [0, 'EOF'],
  ]),
);
assert.deepEqual(
  tinted.meshes.map(({ colors }) => colors),
  [['#0000ff', '#ff0000', '#123456', null]],
);
assert.deepEqual(Object.fromEntries(tinted.layers), {
  skin: { color: '#0000ff', isHidden: false },
  off: { color: '#00ff00', isHidden: true },
  frozen: { color: null, isHidden: true },
});
assert.deepEqual([tinted.segments.length, tinted.skipped], [0, {}]);

// a layout's frame (67) stays out beside a model, and is the drawing where there is nothing else
const line = (x: number, ...more: number[][]) => [[0, 'LINE'], [8, '0'], ...more, [11, x]];
const frame = [...line(420, [67, 1]), [0, 'POLYLINE'], [8, '0'], [67, 1], ...vertex(0, 0, 0, 0), ...vertex(5, 0, 0, 0), [0, 'SEQEND']];
const readSheet = (...body: (string | number)[][]) => {
  const { segments, skipped } = parseDxf(dxf([...section('ENTITIES', body), [0, 'EOF']]));
  return [segments.map(({ end }) => end[0]), skipped];
};
assert.deepEqual(readSheet(...line(1), ...frame, ...line(2, [67, 0])), [[1, 2], { PAPERSPACE: 2 }]);
const stamp = parseDxf(
  dxf([
    ...section('BLOCKS', [[0, 'BLOCK'], [2, 'Stamp'], ...line(3, [67, 1]), [0, 'ENDBLK']]),
    ...section('ENTITIES', [
      [0, 'INSERT'],
      [2, 'Stamp'],
    ]),
    [0, 'EOF'],
  ]),
);
assert.equal(stamp.blocks.Stamp.segments.length, 1, 'a block drawn on the sheet, placed in the model');
assert.deepEqual(readSheet(...frame, [0, 'HATCH']), [[420, 5], { HATCH: 1 }]);

// texts: codes for signs, formats left out, where they stand
assert.deepEqual(mtextLines('{\\fArial|b1|i0;Bad} \\H2.5x;12\\U+00B2\\P\\C1;a\\\\b \\{x\\}\\~\\S1/2; %%c20'), [
  'Bad 12²',
  'a\\b {x} 1/2 Ø20',
]);
const texts = parseDxf(
  dxf([
    ...section('ENTITIES', [
      [0, 'TEXT'],
      [1, '%%p0.5%%d %%uK%%u'],
      [10, 1],
      [20, 2],
      [40, 3],
      [50, 90],
      [0, 'TEXT'],
      [1, 'middle'],
      [10, 9],
      [11, 5],
      [21, 6],
      [40, 2],
      [72, 1],
      [73, 2],
      [230, -1],
      [0, 'ATTRIB'],
      [1, 'secret'],
      [40, 1],
      [70, 1],
      [0, 'ATTDEF'],
      [1, 'ask'],
      [40, 1],
      [0, 'MTEXT'],
      [10, 7],
      [40, 3],
      [41, 25],
      [71, 9],
      [3, 'one two '],
      [1, 'three four'],
      [11, 0],
      [21, 1],
    ]),
    [0, 'EOF'],
  ]),
).texts;
assert.deepEqual(
  texts.map(({ lines, at, across, first, rotation }) => [lines, rounded(at), across, first, Math.round(rotation)]),
  [
    [['±0.5° K'], [1, 2, 0], 0, 0, 90],
    [['middle'], [-5, 6, 0], 0.5, -1, 0],
    [['one two', 'three four'], [7, 0, 0], 1, 5, 90],
  ],
);
// older files name their code page
const old = (page: string, ...bytes: number[]) =>
  Uint8Array.from([...new TextEncoder().encode(`9\r\n$DWGCODEPAGE\r\n  3\r\n${page}\r\n`), ...bytes]).buffer;
assert.ok(decodeDxf(old('ANSI_1252', 0x54, 0xfc, 0x72)).endsWith('Tür'));
assert.ok(decodeDxf(old('ANSI_1251', 0xc4, 0xee, 0xec)).endsWith('Дом'));
assert.ok(decodeDxf(old('dos850', 0xfc)).endsWith('ü'), 'an unknown one');
assert.ok(decodeDxf(old('ANSI_1252', ...new TextEncoder().encode('Tür'))).endsWith('Tür'));

// faces written and read back: place, layer, the nearest colour of the palette
const back = parseDxf(
  dxfText({
    segments: [{ start: [0, 0, 0], end: [5, 0, 0], layer: '0' }],
    triangles: [
      {
        corners: [
          [0, 0, 0],
          [10, 0, 0],
          [0, 10, 2.5],
        ],
        hidden: [false, true, false],
        layer: 'Roof',
        color: '#fe0201',
      },
    ],
  }),
);
assert.equal(back.segments.length, 1);
assert.deepEqual(back.meshes[0].corners.slice(0, 3), [
  [0, 0, 0],
  [10, 0, 0],
  [0, 10, 2.5],
]);
assert.deepEqual([back.meshes[0].layer, back.meshes[0].colors[0]], ['Roof', '#ff0000']);
assert.deepEqual(['#ffffff', '#000000', '#808080', '#a50000', '#7f4040'].map(paletteIndex), [255, 250, 8, 12, 15]);

// groups and components are blocks: one for all copies, one more for another paint, placed as they were
const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const { Definition, Entities } = (await server.ssrLoadModule('/src/core/model.ts')) as typeof ModelModule;
await server.close();
const corner = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const leaf = new Definition('Leaf', true);
const outline = [corner(0, 0, 0), corner(1, 0, 0), corner(0, 1, 0)];
outline.forEach((from, k) => leaf.entities.addLine(from, outline[(k + 1) % 3]));
const tree = new Definition('Group 1', false);
tree.entities.addLine(corner(0, 0, 0), corner(0, 0, 2));
const spun = new THREE.Matrix4().compose(
  corner(1, 2, 3),
  new THREE.Quaternion().setFromEuler(new THREE.Euler(0.4, -1.1, 2.3)),
  corner(2, 1, 0.5),
);
const flipped = new THREE.Matrix4().makeScale(-1, 1, 1).multiply(spun);
tree.entities.addInstance(leaf, spun);
tree.entities.addInstance(leaf, flipped).tag = 'Green';
const forest = new Entities();
forest.addInstance(tree, new THREE.Matrix4().makeTranslation(5, 0, 0), 'Oak');
forest.addInstance(leaf, spun).material = '#ff0000';
forest.addInstance(new Definition('Empty', true), new THREE.Matrix4());
const slanted = new THREE.Matrix4().makeShear(0.5, 0, 0, 0, 0, 0);
forest.addInstance(leaf, slanted);
const parts = modelBlocks(forest, new Set(), (material) => material);
const planted = parseDxf(dxfText(parts.drawing, parts.blocks));
assert.deepEqual(Object.keys(planted.blocks), ['Leaf', 'Oak', 'Leaf 2', 'Leaf 3']);
assert.deepEqual(
  planted.inserts.map(({ block, at }) => [block, at.map(Math.round)]),
  [
    ['Oak', [5000, 0, 0]],
    ['Leaf 2', [1000, 2000, 3000]],
    ['Leaf 3', [0, 0, 0]],
  ],
);
assert.deepEqual(planted.blocks['Leaf 2'].meshes[0].colors, ['#ff0000']);
assert.equal(planted.blocks.Oak.segments.length, 1);
assert.deepEqual(
  planted.blocks.Oak.inserts.map(({ layer }) => layer),
  ['0', 'Green'],
);
assert.equal(insertPlace(slanted), null);
// an insert read back puts a point where the matrix does
[spun, flipped].forEach((matrix, k) => {
  const { at, up = [0, 0, 1], rotation, scale } = planted.blocks.Oak.inserts[k];
  const [across, along, away] = planeAxes(up).map((axis) => new THREE.Vector3(...axis));
  const placed = new THREE.Matrix4()
    .makeTranslation(...at)
    .multiply(new THREE.Matrix4().makeBasis(across, along, away))
    .multiply(new THREE.Matrix4().makeRotationZ((rotation * Math.PI) / 180))
    .multiply(new THREE.Matrix4().makeScale(...scale));
  const wanted = corner(0.3, 0.7, -0.2).applyMatrix4(matrix).multiplyScalar(1000);
  assert.ok(corner(300, 700, -200).applyMatrix4(placed).distanceTo(wanted) < 1e-4);
});

// filled areas: rings inside each other by the hatch's style, sides of every kind in any direction
type Pairs = (string | number)[][];
const ringOf = (...corners: number[][]): Pairs => [
  [92, 2],
  [72, 1],
  [73, 1],
  [93, corners.length],
  ...corners.flatMap(([x, y, bulge = 0]) => [
    [10, x],
    [20, y],
    [42, bulge],
  ]),
  [97, 1],
  [330, '1F'],
];
const boxRing = (from: number, to: number) => ringOf([from, from], [to, from], [to, to], [from, to]);
const sides = (count: number, ...body: Pairs): Pairs => [[92, 1], [93, count], ...body, [97, 0]];
const hatch = (rings: Pairs[], { style = 0, filling = 1, more = [] as Pairs } = {}): Pairs => [
  [0, 'HATCH'],
  [8, 'Fill'],
  [62, 1],
  ...[
    [10, 0],
    [20, 0],
    [30, 5],
    [210, 0],
    [220, 0],
    [230, 1],
  ].filter(([code]) => !more.some(([other]) => other === code)),
  ...more,
  [2, 'ANSI31'],
  [70, filling],
  [91, rings.length],
  ...rings.flat(),
  [75, style],
  [98, 1],
  [10, 77],
  [20, 77],
];
const filled = (...body: Pairs) => {
  const { fills, skipped } = parseDxf(dxf([...section('ENTITIES', body), [0, 'EOF']]));
  return { areas: fills.flatMap(({ areas }) => areas), fills, skipped };
};
const areaOf = (ring: number[][]) =>
  Math.abs(ring.reduce((sum, [x, y], at) => sum + x * ring[(at + 1) % ring.length][1] - ring[(at + 1) % ring.length][0] * y, 0)) / 2;
const nested = [boxRing(4, 6), boxRing(0, 10), boxRing(2, 8)];
const summed = (style: number) => filled(...hatch(nested, { style })).areas.map((area) => [areaOf(area.outer), area.holes.map(areaOf)]);
assert.deepEqual(summed(0), [
  [4, []],
  [100, [36]],
]);
assert.deepEqual(summed(1), [[100, [36]]]);
assert.deepEqual(summed(2), [[100, []]]);
const plain = filled(...hatch([boxRing(0, 1)]), ...hatch([boxRing(3, 4)], { filling: 0 }), [0, 'HATCH'], [8, 'Fill']);
assert.equal(plain.fills.length, 1, 'one group for a layer');
assert.deepEqual(
  plain.areas.map(({ color }) => color),
  ['#ff0000', '#ff8080'],
);
assert.deepEqual(plain.areas[0].outer[2], [1, 1, 5], 'at the height of the hatch');
assert.deepEqual(plain.skipped, { HATCH: 1 });
const near = (real: number, wanted: number, share = 0.02) => assert.ok(Math.abs(real - wanted) <= wanted * share, `${real} for ${wanted}`);
const one = (rings: Pairs[], more: Pairs = []) => {
  const { areas } = filled(...hatch(rings, { more }));
  assert.equal(areas.length, 1);
  return areas[0].outer;
};
// a half circle over a line that runs the wrong way, the arc clockwise from (−1, 0) over the top: its angles are mirrored
const upper = one([
  sides(2, [72, 1], [10, -1], [20, 0], [11, 1], [21, 0], [72, 2], [10, 0], [20, 0], [40, 1], [50, 180], [51, 360], [73, 0]),
]);
near(areaOf(upper), Math.PI / 2);
assert.ok(
  upper.every(([, y]) => y > -1e-9),
  'the upper half',
);
near(areaOf(one([ringOf([-1, 0, 1], [1, 0, 1])])), Math.PI);
near(areaOf(one([sides(1, [72, 2], [10, 9], [20, 9], [40, 2], [50, 0], [51, 360], [73, 1])])), 4 * Math.PI);
// a quarter of an ellipse, half axes 4 and 2, with the two lines to its centre
const quarterSide = [
  [72, 3],
  [10, 0],
  [20, 0],
  [11, 4],
  [21, 0],
  [40, 0.5],
  [50, 0],
  [51, 90],
  [73, 1],
];
near(
  areaOf(one([sides(3, ...quarterSide, [72, 1], [10, 0], [20, 2], [11, 0], [21, 0], [72, 1], [10, 0], [20, 0], [11, 4], [21, 0])])),
  2 * Math.PI,
);
// a parabola y = x (2 − x) as a spline, closed by a line: its area is 4/3
const parabola = [[72, 4], [94, 2], [73, 0], [74, 0], [95, 6], [96, 3], ...[0, 0, 0, 1, 1, 1].map((knot) => [40, knot])];
near(
  areaOf(
    one([
      sides(2, ...parabola, [10, 0], [20, 0], [10, 1], [20, 2], [10, 2], [20, 0], [97, 0], [72, 1], [10, 2], [20, 0], [11, 0], [21, 0]),
    ]),
  ),
  4 / 3,
);
// mirrored: x the other way, the height below
assert.deepEqual(
  one([boxRing(1, 2)], [[230, -1]])[1].map((part) => part + 0),
  [-2, 1, -5],
);
const solids = filled(
  ...[
    [0, 'SOLID'],
    [8, '0'],
    [10, 0],
    [20, 0],
    [11, 2],
    [21, 0],
    [12, 0],
    [22, 2],
    [13, 2],
    [23, 2],
  ],
  ...[
    [0, 'SOLID'],
    [8, '0'],
    [10, 0],
    [20, 0],
    [11, 2],
    [21, 0],
    [12, 0],
    [22, 2],
    [13, 0],
    [23, 2],
  ],
).areas;
assert.deepEqual(
  solids.map(({ outer, color }) => [outer.length, areaOf(outer), color]),
  [
    [4, 4, '#808080'],
    [3, 2, '#808080'],
  ],
);

console.log('dxf ok');
