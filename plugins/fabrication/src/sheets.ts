// The plates laid out on sheets of the laser's bed and written as SVG or DXF: outlines red (cut), numbers blue (engrave),
// in millimetres – plain numbers and text only, tested in test/slicing.test.ts.
import type { Plate, Point2 } from './slicing';

export interface SheetSettings {
  /** the bed's width and height in metres */
  width: number;
  height: number;
  /** room between plates and at the sheet's edge */
  gap: number;
}

export const DEFAULT_SHEET: SheetSettings = { width: 0.6, height: 0.4, gap: 0.005 };

/** a plate on a sheet: moved by (dx, dy) – its outlines' (u, v) plus that are the sheet's (x, y), y down */
export interface PlacedPlate {
  plate: Plate;
  sheet: number;
  dx: number;
  dy: number;
  /** its box on the sheet: top left corner and size */
  left: number;
  top: number;
  width: number;
  height: number;
}

const bounds = (outlines: Point2[][]) => {
  const points = outlines.flat();
  const us = points.map(([u]) => u);
  const vs = points.map(([, v]) => v);
  return { u0: Math.min(...us), u1: Math.max(...us), v0: Math.min(...vs), v1: Math.max(...vs) };
};

/**
 * Plates in rows, left to right, a new row when the sheet is full across, a new sheet when it is full down. A plate seen
 * from the positive side of the axis: u to the right, v up (so y = −v on the sheet). Plates bigger than a sheet get one
 * of their own (they stick out).
 */
export const layoutPlates = (plates: Plate[], settings: SheetSettings): { placed: PlacedPlate[]; sheets: number } => {
  const { width, height, gap } = settings;
  const placed: PlacedPlate[] = [];
  let [sheet, x, y, row] = [0, gap, gap, 0];
  for (const plate of plates) {
    const box = bounds(plate.outlines);
    const [w, h] = [box.u1 - box.u0, box.v1 - box.v0];
    if (x > gap && x + w > width - gap) {
      [x, y, row] = [gap, y + row + gap, 0];
    }
    if (y > gap && y + h > height - gap) {
      [sheet, x, y, row] = [sheet + 1, gap, gap, 0];
    }
    placed.push({ plate, sheet, dx: x - box.u0, dy: y + box.v1, left: x, top: y, width: w, height: h });
    x += w + gap;
    row = Math.max(row, h);
  }
  return { placed, sheets: plates.length ? sheet + 1 : 0 };
};

const mm = (metres: number) => Math.round(metres * 100000) / 100;

/** room between two sheets in the file */
const BETWEEN = 0.02;
const totalHeight = (sheets: number, settings: SheetSettings) => sheets * settings.height + Math.max(0, sheets - 1) * BETWEEN;
/** how high a plate's number is written, in mm, and the middle of it on its sheet */
const numberOf = ({ plate: { mark }, ...item }: PlacedPlate) => ({
  size: Math.max(1.5, Math.min(6, mm(Math.min(item.width, item.height)) / 4, mark ? mm(mark.room) / 2 : 6)),
  x: mark ? mark.at[0] + item.dx : item.left + item.width / 2,
  y: mark ? item.dy - mark.at[1] : item.top + item.height / 2,
});

/** all sheets one below the other (a gap between), each with a thin frame; numbers in the middle of their plates */
export const sheetsSvg = (
  { placed, sheets }: { placed: PlacedPlate[]; sheets: number },
  settings: SheetSettings,
  label: (number: number) => string,
) => {
  const total = totalHeight(sheets, settings);
  const parts: string[] = [];
  for (let sheet = 0; sheet < sheets; sheet++) {
    const top = sheet * (settings.height + BETWEEN);
    parts.push(
      `<rect x="0" y="${mm(top)}" width="${mm(settings.width)}" height="${mm(settings.height)}" fill="none" stroke="#999" stroke-width="0.2"/>`,
    );
    for (const item of placed.filter((candidate) => candidate.sheet === sheet)) {
      const point = ([u, v]: Point2) => `${mm(u + item.dx)},${mm(top + item.dy - v)}`;
      const path = item.plate.outlines.map((outline) => `M${outline.map(point).join('L')}Z`).join('');
      parts.push(`<path d="${path}" fill="none" stroke="#ff0000" stroke-width="0.1" fill-rule="evenodd"/>`);
      const { size, x, y } = numberOf(item);
      parts.push(
        `<text x="${mm(x)}" y="${mm(top + y)}" font-size="${size}" fill="#0000ff" text-anchor="middle" dominant-baseline="middle" font-family="sans-serif">${label(item.plate.number)}</text>`,
      );
    }
  }
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${mm(settings.width)}mm" height="${mm(total)}mm" viewBox="0 0 ${mm(settings.width)} ${mm(total)}">` +
    parts.join('') +
    '</svg>\n'
  );
};

/** the DXF's layers with their colour (1 red, 5 blue, 8 grey), so a laser program can leave the frames of the sheets out */
const DXF_LAYERS = { CUT: 1, ENGRAVE: 5, SHEET: 8 };

/** the same sheets as an ASCII DXF drawing (R12, which every CAD and laser program reads): closed polylines and texts */
export const sheetsDxf = (
  { placed, sheets }: { placed: PlacedPlate[]; sheets: number },
  settings: SheetSettings,
  label: (number: number) => string,
) => {
  const pairs: (string | number)[] = [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC'];
  pairs.push(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, Object.keys(DXF_LAYERS).length);
  for (const [name, color] of Object.entries(DXF_LAYERS)) {
    pairs.push(0, 'LAYER', 2, name, 70, 0, 62, color, 6, 'CONTINUOUS');
  }
  pairs.push(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  // y points up in a drawing: the first sheet is still the top one
  const total = totalHeight(sheets, settings);
  const at = (x: number, y: number): Point2 => [mm(x), mm(total - y)];
  const polyline = (layer: keyof typeof DXF_LAYERS, points: Point2[]) => {
    pairs.push(0, 'POLYLINE', 8, layer, 66, 1, 10, 0, 20, 0, 30, 0, 70, 1);
    for (const [x, y] of points) {
      pairs.push(0, 'VERTEX', 8, layer, 10, x, 20, y, 30, 0);
    }
    pairs.push(0, 'SEQEND', 8, layer);
  };
  for (let sheet = 0; sheet < sheets; sheet++) {
    const top = sheet * (settings.height + BETWEEN);
    const bottom = top + settings.height;
    polyline('SHEET', [at(0, bottom), at(settings.width, bottom), at(settings.width, top), at(0, top)]);
    for (const item of placed.filter((candidate) => candidate.sheet === sheet)) {
      for (const outline of item.plate.outlines) {
        polyline(
          'CUT',
          outline.map(([u, v]) => at(u + item.dx, top + item.dy - v)),
        );
      }
      const number = numberOf(item);
      const [x, y] = at(number.x, top + number.y);
      pairs.push(0, 'TEXT', 8, 'ENGRAVE', 10, x, 20, y, 30, 0, 40, number.size, 1, label(item.plate.number));
      // in the middle of that point, both ways
      pairs.push(72, 1, 11, x, 21, y, 31, 0, 73, 2);
    }
  }
  pairs.push(0, 'ENDSEC', 0, 'EOF');
  return pairs.join('\n') + '\n';
};
