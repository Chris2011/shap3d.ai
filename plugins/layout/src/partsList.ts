// The parts list on a sheet: the groups and components of the model with faces of their own, equal ones counted in one
// row (name, material, size), drawn as a table – live: it is worked out again whenever the sheet is drawn.
// Plain numbers and text only (test/partsList.test.ts); partsModel.ts finds the parts in the model.
import type { PartsListElement } from './document';

export interface PartsRow {
  name: string;
  material: string;
  /** its sides in metres, longest first */
  size: [number, number, number];
  count: number;
  /** the values of the attributes asked for, in their order */
  attributes: string[];
}

/** a part as found in the model, before equal ones are counted together */
export interface FoundPart {
  name: string;
  material: string;
  size: [number, number, number];
  attributes?: Record<string, string>;
}

/** the attributes a list shows – a sheet from a file may hold anything there */
export const attributeColumns = (element: PartsListElement): string[] =>
  Array.isArray(element.attributes) ? element.attributes.filter((name) => typeof name === 'string') : [];

/** every attribute the parts have, by name */
export const attributeNames = (parts: FoundPart[]): string[] =>
  [...new Set(parts.flatMap((part) => Object.keys(part.attributes ?? {})))].sort((a, b) => a.localeCompare(b));

/** equal parts (same name, material, size to the millimetre and values of `attributes`) in one row; sorted by name, then biggest first */
export const partsTable = (parts: FoundPart[], attributes: string[] = []): PartsRow[] => {
  const rows = new Map<string, PartsRow>();
  for (const part of parts) {
    const size = [...part.size].sort((a, b) => b - a) as [number, number, number];
    const own = new Map(Object.entries(part.attributes ?? {}));
    const values = attributes.map((name) => own.get(name) ?? '');
    const key = JSON.stringify([part.name, part.material, ...size.map((side) => Math.round(side * 1000)), ...values]);
    const row = rows.get(key) ?? { name: part.name, material: part.material, size, count: 0, attributes: values };
    row.count++;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name) || b.size[0] - a.size[0]);
};

/** the table's row height and how high it is with `rows` rows and its heading */
export const rowHeight = (element: PartsListElement) => element.size * 2;
export const partsHeight = (element: PartsListElement, rows: number) => rowHeight(element) * (Math.max(rows, 1) + 1);

/** the columns' share of the width: position, count, name, material, size */
const COLUMNS = [0.06, 0.07, 0.31, 0.2, 0.36];
/** an attribute's column next to them, before all are fitted into the width */
const ATTRIBUTE_COLUMN = 0.2;
/** position and count keep their width, the others make room for the attributes */
const columnShares = (attributes: number) => {
  const [position, count, ...others] = COLUMNS;
  const room = 1 - position - count;
  const shares = [...others, ...Array.from({ length: attributes }, () => ATTRIBUTE_COLUMN)];
  return [position, count, ...shares.map((share) => (share * room) / (room + attributes * ATTRIBUTE_COLUMN))];
};

const escapeXml = (value: string) => value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);
const mm = (value: number) => Number(value.toFixed(3));
/** a text cut to what fits in `width` mm at letter height `size` */
const fit = (text: string, width: number, size: number) => {
  const room = Math.max(1, Math.floor(width / (size * 0.55)));
  return text.length > room ? `${text.slice(0, Math.max(1, room - 1))}…` : text;
};

/**
 * The table as SVG: a frame, a bold heading, a line under every row and between the columns. `headings` are the five
 * column titles and those of the attributes, `sizeText` writes a part's sides (in the model's units), `empty` stands in a table without parts.
 */
export const partsSvg = (
  element: PartsListElement,
  rows: PartsRow[],
  headings: string[],
  sizeText: (size: [number, number, number]) => string,
  empty: string,
) => {
  const { x, y, w, size } = element;
  const step = rowHeight(element);
  const h = partsHeight(element, rows.length);
  const columns = columnShares(headings.length - COLUMNS.length);
  const lefts = columns.map((_, index) => x + columns.slice(0, index).reduce((sum, share) => sum + share, 0) * w);
  const stroke = escapeXml(element.style?.stroke ?? '#000');
  const lines = [
    `<rect x="${mm(x)}" y="${mm(y)}" width="${mm(w)}" height="${mm(h)}" fill="#fff" stroke="${stroke}" stroke-width="0.35"/>`,
    ...Array.from({ length: Math.max(rows.length, 1) }, (_, index) => {
      const lineY = y + step * (index + 1);
      return `<path d="M${mm(x)} ${mm(lineY)}H${mm(x + w)}" stroke="${stroke}" stroke-width="${index ? 0.18 : 0.35}"/>`;
    }),
    ...lefts.slice(1).map((left) => `<path d="M${mm(left)} ${mm(y)}V${mm(y + h)}" stroke="${stroke}" stroke-width="0.18"/>`),
  ];
  const cell = (column: number, row: number, text: string, bold = false) => {
    const width = columns[column] * w - size;
    const weight = bold ? ' font-weight="700"' : '';
    return `<text x="${mm(lefts[column] + size / 2)}" y="${mm(y + step * row + step * 0.68)}" font-size="${size}" fill="${stroke}"${weight}>${escapeXml(fit(text, width, size))}</text>`;
  };
  const texts = headings.map((heading, column) => cell(column, 0, heading, true));
  if (!rows.length) {
    texts.push(cell(2, 1, empty));
  }
  rows.forEach((row, index) => {
    [String(index + 1), String(row.count), row.name, row.material, sizeText(row.size), ...row.attributes].forEach((text, column) =>
      texts.push(cell(column, index + 1, text)),
    );
  });
  return lines.join('') + texts.join('');
};
