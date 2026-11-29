// The nested sheets as files for the workshop or a CNC: SVG (to print or look at) and DXF (R12, lines and texts) – in
// millimetres, the sheets one below the other. Plain numbers only, tested in test/nesting.test.ts.
import type { Placed, SheetSettings } from './nesting';

/** one sheet to draw, with its heading (material, thickness, number) */
export interface TitledSheet {
  title: string;
  pieces: Placed[];
}

/** room between two sheets in the file, in mm */
const GAP = 150;
const mm = (metres: number) => Math.round(metres * 10000) / 10;
const escapeXml = (text: string) => text.replace(/[&<>"]/g, (char) => `&${{ '&': 'amp', '<': 'lt', '>': 'gt', '"': 'quot' }[char]};`);
/** a piece's label: its name and its size along × across the grain */
const label = (piece: Placed) => `${piece.name} ${mm(piece.length)} × ${mm(piece.width)}`;

export const sheetsSvg = (sheets: TitledSheet[], settings: SheetSettings) => {
  const [width, height] = [mm(settings.length), mm(settings.width)];
  const total = sheets.length * (height + GAP);
  const parts = sheets.map((sheet, index) => {
    const top = index * (height + GAP) + GAP * 0.6;
    const pieces = sheet.pieces.map((piece) => {
      const [x, y, w, h] = [mm(piece.x), top + mm(piece.y), mm(piece.sizeX), mm(piece.sizeY)];
      const size = Math.min(40, h / 3, w / 8);
      return (
        `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#e9d9b8" stroke="#6b5434" stroke-width="2"/>` +
        `<text x="${x + w / 2}" y="${y + h / 2}" font-size="${Math.max(size, 6)}" text-anchor="middle" dominant-baseline="middle">${escapeXml(label(piece))}</text>`
      );
    });
    return (
      `<text x="0" y="${top - 30}" font-size="60">${escapeXml(sheet.title)}</text>` +
      `<rect x="0" y="${top}" width="${width}" height="${height}" fill="#f7f3ea" stroke="#333" stroke-width="3"/>` +
      pieces.join('')
    );
  });
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}mm" height="${total}mm" viewBox="0 0 ${width} ${total}" font-family="sans-serif">` +
    parts.join('') +
    '</svg>\n'
  );
};

/** DXF R12: each sheet and piece as four lines (layers SHEET, PARTS), names as texts (LABELS); y up, the first sheet on top */
export const sheetsDxf = (sheets: TitledSheet[], settings: SheetSettings) => {
  const [width, height] = [mm(settings.length), mm(settings.width)];
  const lines: (string | number)[] = [0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES'];
  const rectangle = (layer: string, x: number, y: number, w: number, h: number) => {
    const corners = [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ];
    corners.forEach(([x0, y0], index) => {
      const [x1, y1] = corners[(index + 1) % 4];
      lines.push(0, 'LINE', 8, layer, 10, x0, 20, y0, 30, 0, 11, x1, 21, y1, 31, 0);
    });
  };
  // DXF texts are one line of plain characters
  const text = (layer: string, x: number, y: number, size: number, value: string) =>
    lines.push(0, 'TEXT', 8, layer, 10, x, 20, y, 30, 0, 40, size, 1, value.replace(/[\r\n]+/g, ' '));
  sheets.forEach((sheet, index) => {
    const bottom = -(index + 1) * (height + GAP);
    text('LABELS', 0, bottom + height + 30, 60, sheet.title);
    rectangle('SHEET', 0, bottom, width, height);
    for (const piece of sheet.pieces) {
      // the sheet's y runs down from its top edge
      const [x, w, h] = [mm(piece.x), mm(piece.sizeX), mm(piece.sizeY)];
      const y = bottom + height - mm(piece.y) - h;
      rectangle('PARTS', x, y, w, h);
      text('LABELS', x + 10, y + h / 2, Math.max(6, Math.min(40, h / 3, w / 8)), label(piece));
    }
  });
  lines.push(0, 'ENDSEC', 0, 'EOF');
  return lines.join('\n') + '\n';
};
