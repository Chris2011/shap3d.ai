// The view as a page of PDF: its lines stay lines, in a drawing scale or as big as the paper lets them. Numbers and text
// only – checked in scripts/checks/viewPdf.check.mts.
import type { ViewLine } from '../../../engine/viewRender';

/** sheets upright, in mm */
export const PAPERS = { a4: [210, 297], a3: [297, 420], a2: [420, 594], a1: [594, 841], a0: [841, 1189] } as const;
export type Paper = keyof typeof PAPERS;
export const SCALES = [1, 2, 5, 10, 20, 50, 100, 200, 500];

const MARGIN = 10;
/** how many pixels the longer side of the drawing is traced with */
const PIXELS = 2400;

/** where the view lies on the sheet, in mm from its top left, and how it has to be traced for that */
export interface SheetPlace {
  page: { width: number; height: number };
  box: { x: number; y: number; width: number; height: number };
  /** pixels to trace */
  width: number;
  height: number;
  /** metres from top to bottom of the box – only with a scale */
  orthoHeight?: number;
}

/**
 * A view of `view` pixels on a sheet that lies as the view does, upright or across. With a scale (50 for 1:50) the sheet
 * shows as much as fits on it around the middle of the view, without one the whole view.
 */
export const placeOnSheet = (view: { width: number; height: number }, paper: Paper, scale?: number): SheetPlace => {
  const [short, long] = PAPERS[paper];
  const [width, height] = view.width >= view.height ? [long, short] : [short, long];
  const room = { width: width - 2 * MARGIN, height: height - 2 * MARGIN };
  const fit = Math.min(room.width / view.width, room.height / view.height);
  const size = scale ? room : { width: view.width * fit, height: view.height * fit };
  const pixels = PIXELS / Math.max(size.width, size.height);
  return {
    page: { width, height },
    box: { x: (width - size.width) / 2, y: (height - size.height) / 2, ...size },
    width: Math.round(size.width * pixels),
    height: Math.round(size.height * pixels),
    orthoHeight: scale ? (size.height * scale) / 1000 : undefined,
  };
};

/** does what reaches so many metres from the middle of the view, to the side and up or down, lie in the box at 1:scale */
export const fitsOnSheet = ({ box }: SheetPlace, reach: { x: number; y: number }, scale: number) => {
  // a tenth of a millimetre is no cut
  const room = 0.1;
  return (reach.x * 2000) / scale <= box.width + room && (reach.y * 2000) / scale <= box.height + room;
};

const number = (value: number) => String(Math.round(value * 1000) / 1000);

/** the PDF of a sheet: groups of traced lines, each with its width in mm, and a word at the bottom right (ASCII) */
export const sheetPdf = (place: SheetPlace, groups: { lines: ViewLine[]; width: number }[], note = '') => {
  const { page, box } = place;
  // points to the inch, mm to the inch
  const point = 72 / 25.4;
  const [across, down] = [box.width / place.width, box.height / place.height];
  const at = (x: number, y: number) => `${number(box.x + x * across)} ${number(box.y + y * down)}`;
  // in mm from the top left from here on, round line ends
  const content = [`${number(point)} 0 0 ${number(-point)} 0 ${number(page.height * point)} cm 1 J 1 j`];
  for (const { lines, width } of groups) {
    content.push(`${width} w`, ...lines.map(([x1, y1, x2, y2]) => `${at(x1, y1)} m ${at(x2, y2)} l S`));
  }
  if (note) {
    const size = 3.5;
    // right-aligned by the width of Helvetica's digits
    const x = page.width - MARGIN - note.length * size * 0.556;
    content.push(`BT /F1 ${size} Tf 1 0 0 -1 ${number(x)} ${number(page.height - MARGIN / 2)} Tm (${note}) Tj ET`);
  }
  const stream = content.join('\n');
  const objects = [
    '<</Type/Catalog/Pages 2 0 R>>',
    '<</Type/Pages/Kids[3 0 R]/Count 1>>',
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${number(page.width * point)} ${number(page.height * point)}]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>`,
    `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`,
    '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
  ];
  let text = '%PDF-1.4\n';
  const starts = objects.map((object, index) => {
    const start = text.length;
    text += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const table = text.length;
  text += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  text += starts.map((start) => `${String(start).padStart(10, '0')} 00000 n \n`).join('');
  return `${text}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF\n`;
};
