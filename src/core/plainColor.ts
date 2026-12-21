/**
 * A plain colour ("#rrggbb" – faces use it without a material) from sRGB parts 0 … 1, in steps of 8 of 255, so
 * near-equal neighbours of vertex colours on a flat part join into one face.
 */
export const plainColor = (r: number, g: number, b: number) =>
  '#' +
  [r, g, b]
    .map((part) => Math.min(255, Math.max(0, Math.round(((part || 0) * 255) / 8) * 8)))
    .map((part) => part.toString(16).padStart(2, '0'))
    .join('');
