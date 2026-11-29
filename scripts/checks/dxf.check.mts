// Self-check of the DXF import's reader – run with: node scripts/checks/dxf.check.mts
import assert from 'node:assert/strict';
import { bulgePoints, parseDxf } from '../../src/plugins/builtin/imports/dxfParse.ts';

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
      [0, 'TEXT'],
      [8, '0'],
    ]),
    [0, 'EOF'],
  ]),
);

assert.equal(drawing.unit, 0.001, 'millimetres');
assert.deepEqual(drawing.skipped, { INSERT: 1, TEXT: 1 });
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
console.log('dxf ok');
