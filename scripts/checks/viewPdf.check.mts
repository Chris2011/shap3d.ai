// The view on a sheet of PDF: its place and scale, and a file whose table finds every object.
// Run: node --experimental-strip-types scripts/checks/viewPdf.check.mts
import assert from 'node:assert/strict';
import { fitsOnSheet, placeOnSheet, sheetPdf } from '../../src/plugins/builtin/imports/viewPdf.ts';

// the sheet lies as the view does, the whole view on it, in the middle
const wide = placeOnSheet({ width: 1600, height: 800 }, 'a4');
assert.deepEqual(wide.page, { width: 297, height: 210 });
assert.deepEqual(wide.box, { x: 10, y: 35.75, width: 277, height: 138.5 });
assert.equal(wide.orthoHeight, undefined);
assert.deepEqual(placeOnSheet({ width: 500, height: 900 }, 'a3').page, { width: 297, height: 420 });

// 1:50 fills the sheet: 190 mm of paper are 9.5 m
const plan = placeOnSheet({ width: 1600, height: 800 }, 'a4', 50);
assert.deepEqual(plan.box, { x: 10, y: 10, width: 277, height: 190 });
assert.equal(plan.orthoHeight, 9.5);
// as wide for its height as the sheet is, so the scale holds across too
assert.ok(Math.abs(plan.width / plan.height - 277 / 190) < 1e-3);

// 277 mm across at 1:50 are 13.85 m: 6.925 m to either side
assert.ok(fitsOnSheet(plan, { x: 6.925, y: 4.75 }, 50));
assert.ok(!fitsOnSheet(plan, { x: 7, y: 1 }, 50) && !fitsOnSheet(plan, { x: 1, y: 4.8 }, 50));
assert.ok(fitsOnSheet(plan, { x: 7, y: 4.8 }, 100));

const pdf = sheetPdf(plan, [{ lines: [[0, 0, plan.width, plan.height]], width: 0.18 }], '1:50');
assert.ok(pdf.startsWith('%PDF-1.4\n') && pdf.endsWith('%%EOF\n'));
assert.ok(pdf.includes('/MediaBox[0 0 841.89 595.276]'), 'A4 across in points');
assert.ok(pdf.includes('\n10 10 m 287 200 l S'), 'from corner to corner of the box, in mm');
assert.ok(pdf.includes('(1:50) Tj'));
// each entry of the table points at its object, and the end at the table
const table = Number(/startxref\n(\d+)/.exec(pdf)![1]);
assert.ok(pdf.startsWith('xref\n0 6\n', table));
const starts = [...pdf.slice(table).matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
assert.equal(starts.length, 5);
starts.forEach((start, index) => assert.ok(pdf.startsWith(`${index + 1} 0 obj\n`, start)));
const [, length, stream] = /<<\/Length (\d+)>>\nstream\n([\s\S]*?)\nendstream/.exec(pdf)!;
assert.equal(stream.length, Number(length));
console.log('viewPdf ok');
