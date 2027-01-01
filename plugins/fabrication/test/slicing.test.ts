import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseDxf } from '../../../src/plugins/builtin/imports/dxfParse.ts';
import { DEFAULT_SHEET, layoutPlates, sheetsDxf, sheetsSvg } from '../src/sheets.ts';
import { chainSegments, cutPositions, signedArea, sliceAt, slicePlates, withoutNeedless, type Point2 } from '../src/slicing.ts';

/** a box as triangles facing out, from (x0, y0, z0) to (x1, y1, z1) */
const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
  const p = [
    [x0, y0, z0],
    [x1, y0, z0],
    [x1, y1, z0],
    [x0, y1, z0],
    [x0, y0, z1],
    [x1, y0, z1],
    [x1, y1, z1],
    [x0, y1, z1],
  ];
  const quads = [
    [0, 3, 2, 1],
    [4, 5, 6, 7],
    [0, 1, 5, 4],
    [1, 2, 6, 5],
    [2, 3, 7, 6],
    [3, 0, 4, 7],
  ];
  return quads.flatMap(([a, b, c, d]) => [...p[a], ...p[b], ...p[c], ...p[a], ...p[c], ...p[d]]);
};

test('cuts lie half a spacing in from the ends, as many as fit', () => {
  assert.deepEqual(
    cutPositions(0, 0.1, 0.025).map((at) => Math.round(at * 1e6) / 1e6),
    [0.0125, 0.0375, 0.0625, 0.0875],
  );
  assert.deepEqual(cutPositions(0, 0.1, 0), []);
  assert.equal(cutPositions(0, 0.01, 0.5).length, 1);
});

test('a box cut across: one rectangle, counter-clockwise, its size in the plane', () => {
  const triangles = box(0, 0, 0, 0.3, 0.2, 0.1);
  const [outline, ...rest] = sliceAt(triangles, 'z', 0.05);
  assert.equal(rest.length, 0);
  assert.equal(outline.length, 4, 'only its corners');
  assert.ok(Math.abs(signedArea(outline) - 0.06) < 1e-12, `area ${signedArea(outline)}`);
  // along x the plane's (u, v) are (y, z): 0.2 × 0.1
  assert.ok(Math.abs(signedArea(sliceAt(triangles, 'x', 0.1)[0]) - 0.02) < 1e-12);
  assert.ok(Math.abs(signedArea(sliceAt(triangles, 'y', 0.1)[0]) - 0.03) < 1e-12);
});

test('points amid a straight side go, those of a curve stay', () => {
  const circle = Array.from({ length: 360 }, (_, degree): Point2 => {
    const angle = (degree * Math.PI) / 180;
    return [Math.cos(angle) * 0.05, Math.sin(angle) * 0.05];
  });
  assert.equal(withoutNeedless(circle).length, 360);
  // the first point lies amid a side as well
  const square: Point2[] = [
    [0.5, 0],
    [1, 0],
    [1, 0.3],
    [1, 0.6],
    [1, 1],
    [0, 1],
    [0, 0],
  ];
  assert.deepEqual(withoutNeedless(square), [
    [1, 0],
    [1, 1],
    [0, 1],
    [0, 0],
  ]);
});

test('two bars: two outlines, both counter-clockwise; open chains are left out', () => {
  const ring = [...box(0, 0, 0, 0.3, 0.1, 0.1), ...box(0, 0.2, 0, 0.3, 0.3, 0.1)];
  const loops = sliceAt(ring, 'z', 0.05);
  assert.equal(loops.length, 2);
  assert.ok(loops.every((loop) => signedArea(loop) > 0));
  const segments: [Point2, Point2][] = [
    [
      [0, 0],
      [1, 0],
    ],
    [
      [1, 0],
      [1, 1],
    ],
    [
      [1, 1],
      [0, 0],
    ],
    [
      [5, 5],
      [6, 5],
    ],
  ];
  // the open chain is left out
  assert.equal(chainSegments(segments).length, 1);
});

test('plates are numbered, laid out on sheets and written as SVG in mm', () => {
  const plates = slicePlates(box(0, 0, 0, 0.3, 0.2, 0.1), { axis: 'z', spacing: 0.02 });
  assert.deepEqual(
    plates.map((plate) => plate.number),
    [1, 2, 3, 4, 5],
  );
  const layout = layoutPlates(plates, DEFAULT_SHEET);
  // 0.3 × 0.2 plates with 5 mm gaps: two do not fit across a 0.6 bed, nor two down a 0.4 one – one plate a sheet
  assert.equal(layout.sheets, 5);
  // a 1 × 0.5 bed takes three across and two down – all five on one sheet
  assert.equal(layoutPlates(plates, { width: 1, height: 0.5, gap: 0.005 }).sheets, 1);
  assert.ok(layout.placed.every((item) => item.left >= DEFAULT_SHEET.gap - 1e-12 && item.left + item.width <= DEFAULT_SHEET.width));
  const svg = sheetsSvg(layout, DEFAULT_SHEET, (number) => String(number));
  assert.equal((svg.match(/<path /g) ?? []).length, 5);
  assert.equal((svg.match(/<text /g) ?? []).length, 5);
  assert.ok(svg.includes('width="600mm"') && svg.includes('stroke="#ff0000"'));
});

test('the DXF: closed outlines, numbers and frames on their layers, in mm with y up – read back by the app’s own reader', () => {
  const plates = slicePlates(box(0, 0, 0, 0.3, 0.2, 0.04), { axis: 'z', spacing: 0.02 });
  const drawing = parseDxf(sheetsDxf(layoutPlates(plates, DEFAULT_SHEET), DEFAULT_SHEET, (number) => `P${number}`));
  assert.equal(drawing.unit, 0.001);
  assert.deepEqual(drawing.skipped, {});
  const on = (layer: string) => drawing.segments.filter((segment) => segment.layer === layer);
  assert.deepEqual([on('CUT').length, on('SHEET').length], [8, 8], 'two closed rectangles each');
  const points = (layer: string) => on(layer).map(({ start }) => start.slice(0, 2));
  // two sheets of 600 × 400 with 20 between: the first is the upper one, its plate in the top left corner
  assert.deepEqual(points('SHEET').slice(0, 4), [
    [0, 420],
    [600, 420],
    [600, 820],
    [0, 820],
  ]);
  const first = points('CUT').slice(0, 4);
  assert.deepEqual([Math.min(...first.map(([x]) => x)), Math.max(...first.map(([x]) => x))], [5, 305]);
  assert.deepEqual([Math.min(...first.map(([, y]) => y)), Math.max(...first.map(([, y]) => y))], [615, 815]);
  assert.deepEqual(
    drawing.texts.map((text) => text.layer),
    ['ENGRAVE', 'ENGRAVE'],
  );
});
