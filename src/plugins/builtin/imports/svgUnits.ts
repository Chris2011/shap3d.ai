// How big one SVG user unit is in metres: from the root's width and viewBox (a drawing in mm stays in mm), otherwise a
// CSS pixel (1/96 inch). Plain text only – checked in scripts/checks/svgUnits.check.mts.

const PER_UNIT: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254, pt: 0.0254 / 72, pc: 0.0254 / 6, px: 0.0254 / 96 };
export const PIXEL = PER_UNIT.px;

export const svgUnitMetres = (text: string) => {
  const root = /<svg\b[^>]*>/i.exec(text)?.[0] ?? '';
  const attribute = (name: string) => new RegExp(`\\s${name}\\s*=\\s*["']([^"']*)["']`, 'i').exec(root)?.[1]?.trim();
  const width = /^([\d.eE+-]+)\s*(mm|cm|m|in|pt|pc|px)?$/.exec(attribute('width') ?? '');
  const viewBox = attribute('viewBox')
    ?.split(/[\s,]+/)
    .map(Number)
    .filter((value) => Number.isFinite(value));
  const widthMetres = width ? Number(width[1]) * PER_UNIT[width[2] ?? 'px'] : NaN;
  // the viewBox maps its width onto the root's width; without either a user unit is a pixel
  if (viewBox?.length === 4 && viewBox[2] > 0 && widthMetres > 0) {
    return widthMetres / viewBox[2];
  }
  return PIXEL;
};
