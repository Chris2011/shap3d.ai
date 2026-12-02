/**
 * Line types with a letter or sign in the line, as plans mark pipes and fences: —G—G— for gas, —×—×— for a fence. The
 * line is drawn in dashes; the text sits in the gaps, upright along the line. All sizes in paper millimetres.
 */

/** the signs offered (any short text works – these are the usual ones); '' = a plain line */
export const LINE_TEXTS = ['', 'G', 'W', 'A', 'E', 'H', '×', '○'] as const;

/** at most this many characters fit in a gap */
export const MAX_LINE_TEXT = 4;

export interface LineTextLayout {
  /** letter height */
  size: number;
  /** the drawn part and the gap of the dash pattern */
  dash: number;
  gap: number;
  /** where along the line each text's middle is */
  offsets: number[];
}

/**
 * How a line of `length` with `text` is cut: dashes a few letters long, gaps as wide as the text plus a little room;
 * the line starts and ends with a dash. Too short for one text: no text, a plain line.
 */
export const lineTextLayout = (length: number, width: number, text: string): LineTextLayout | null => {
  const shown = text.trim().slice(0, MAX_LINE_TEXT);
  if (!shown || length <= 0) {
    return null;
  }
  const size = 2 + width * 2;
  // a letter is about 0.6 of its height wide
  const gap = shown.length * size * 0.6 + size * 0.8;
  const dash = size * 4;
  const period = dash + gap;
  const count = Math.floor((length - dash) / period);
  if (count < 1) {
    return null;
  }
  // the rest is shared out among the dashes; the line ends on a dash at least as long as `dash`
  const stretched = (length - dash) / count;
  return {
    size,
    dash: stretched - gap,
    gap,
    offsets: Array.from({ length: count }, (_, index) => index * stretched + stretched - gap / 2),
  };
};

export type Point2 = [number, number];

/** the points of an arc (degrees, clockwise on paper, 0 = right), close enough for placing text on it */
export const arcPoints = (arc: { cx: number; cy: number; r: number; start: number; end: number }): Point2[] => {
  const sweep = (((arc.end - arc.start) % 360) + 360) % 360 || 360;
  const steps = Math.max(8, Math.ceil(sweep / 5));
  return Array.from({ length: steps + 1 }, (_, step) => {
    const angle = ((arc.start + (sweep * step) / steps) * Math.PI) / 180;
    return [arc.cx + arc.r * Math.cos(angle), arc.cy + arc.r * Math.sin(angle)];
  });
};

export const polylineLength = (points: Point2[]) =>
  points.reduce((sum, point, index) => (index ? sum + Math.hypot(point[0] - points[index - 1][0], point[1] - points[index - 1][1]) : 0), 0);

/** the point `distance` along the polyline and the line's direction there (degrees, clockwise), turned to read upright */
export const pointAlong = (points: Point2[], distance: number) => {
  let left = distance;
  for (let index = 1; index < points.length; index++) {
    const [ax, ay] = points[index - 1];
    const [bx, by] = points[index];
    const length = Math.hypot(bx - ax, by - ay);
    if (left <= length || index === points.length - 1) {
      const share = length ? Math.min(1, left / length) : 0;
      let angle = (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
      if (angle > 90) {
        angle -= 180;
      } else if (angle <= -90) {
        angle += 180;
      }
      return { x: ax + (bx - ax) * share, y: ay + (by - ay) * share, angle };
    }
    left -= length;
  }
  return { x: points[0]?.[0] ?? 0, y: points[0]?.[1] ?? 0, angle: 0 };
};
