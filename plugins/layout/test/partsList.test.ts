import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { PartsListElement } from '../src/document.ts';
import { attributeColumns, attributeNames, partsHeight, partsSvg, partsTable } from '../src/partsList.ts';

test('equal parts are counted in one row – the same name, material and size, however they are turned', () => {
  const rows = partsTable([
    { name: 'Seite', material: 'Eiche', size: [0.019, 0.3, 1.5] },
    { name: 'Seite', material: 'Eiche', size: [1.5, 0.019, 0.3] },
    { name: 'Boden', material: 'Eiche', size: [0.762, 0.3, 0.019] },
    { name: 'Seite', material: 'Buche', size: [0.019, 0.3, 1.5] },
    { name: 'Boden', material: 'Eiche', size: [0.7624, 0.3001, 0.019] },
  ]);
  assert.deepEqual(
    rows.map((row) => [row.name, row.material, row.count, row.size]),
    [
      ['Boden', 'Eiche', 2, [0.762, 0.3, 0.019]],
      ['Seite', 'Eiche', 2, [1.5, 0.3, 0.019]],
      ['Seite', 'Buche', 1, [1.5, 0.3, 0.019]],
    ],
  );
});

test('the table: a heading and a row per part, texts escaped and cut to their column', () => {
  const element: PartsListElement = { id: 'p', type: 'parts', x: 10, y: 20, w: 180, size: 3 };
  assert.equal(partsHeight(element, 4), 6 * 5);
  assert.equal(partsHeight(element, 0), 6 * 2);
  const svg = partsSvg(
    element,
    partsTable([{ name: 'Tür <links>', material: 'Eiche & Co', size: [2, 0.9, 0.04] }]),
    ['Pos.', 'Anz.', 'Bezeichnung', 'Material', 'Maße'],
    (size) => size.map((side) => `${Math.round(side * 1000)} mm`).join(' × '),
    'Keine Teile',
  );
  assert.ok(svg.includes('Tür &lt;links&gt;') && svg.includes('Eiche &amp; Co') && !svg.includes('<links>'));
  assert.ok(svg.includes('2000 mm × 900 mm × 40 mm'));
  assert.equal((svg.match(/<text /g) ?? []).length, 5 + 5);
  // a long name is cut with an ellipsis
  const long = partsSvg(
    element,
    partsTable([{ name: 'X'.repeat(200), material: '', size: [1, 1, 1] }]),
    ['a', 'b', 'c', 'd', 'e'],
    () => '',
    '',
  );
  assert.ok(long.includes('…') && !long.includes('X'.repeat(60)));
  // no parts: the heading and the empty note
  assert.ok(partsSvg(element, [], ['a', 'b', 'c', 'd', 'e'], () => '', 'Keine Teile').includes('Keine Teile'));
});

test('attributes as columns: other values are other rows, and the table keeps its width', () => {
  const hinge = (maker?: string) => ({
    name: 'Scharnier',
    material: '',
    size: [0.1, 0.05, 0.01] as [number, number, number],
    attributes: maker ? { Hersteller: maker, Preis: '3' } : undefined,
  });
  const parts = [hinge('A'), hinge('A'), hinge('B & C'), hinge()];
  assert.deepEqual(attributeNames(parts), ['Hersteller', 'Preis']);
  assert.equal(partsTable(parts).length, 1, 'not asked for, they do not count');
  const rows = partsTable(parts, ['Hersteller', 'constructor']);
  assert.deepEqual(
    rows.map((row) => [row.count, ...row.attributes]),
    [
      [2, 'A', ''],
      [1, 'B & C', ''],
      [1, '', ''],
    ],
  );
  const element: PartsListElement = { id: 'p', type: 'parts', x: 0, y: 0, w: 120, size: 3, attributes: ['Hersteller'] };
  const svg = partsSvg(element, partsTable(parts, attributeColumns(element)), ['a', 'b', 'c', 'd', 'e', 'Hersteller'], () => '', '');
  assert.ok(svg.includes('B &amp; C') && svg.includes('>Hersteller<'));
  // position and count stay as wide as without attributes, the last column ends at the frame
  assert.ok(svg.includes('M7.2 0V') && svg.includes('M15.6 0V'));
  assert.ok(svg.includes(`M${Number((120 - (120 * 0.2 * 0.87) / 1.07).toFixed(3))} 0V`));
  assert.deepEqual(attributeColumns({ ...element, attributes: 'x' as never }), []);
  assert.deepEqual(attributeColumns({ ...element, attributes: undefined }), []);
});
