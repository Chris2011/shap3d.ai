import type { Matrix4 } from 'three';

/** SketchUp stores lengths in inches, Shap3D.ai in metres */
export const INCH = 0.0254;

/**
 * An openskp placement – 9 values of a row-major 3×3 matrix (columns are where the axes go), the translation in
 * inches and a divisor – as the column-major 16 values of a three.js matrix (Matrix4.fromArray) in metres.
 */
export const matrixFromSkp = (values: number[]): number[] => {
  const [m00, m01, m02, m10, m11, m12, m20, m21, m22, x, y, z] = values;
  const divisor = values[12] || 1;
  const scaled = (value: number) => value / divisor;
  return [
    ...[m00, m10, m20].map(scaled),
    0,
    ...[m01, m11, m21].map(scaled),
    0,
    ...[m02, m12, m22].map(scaled),
    0,
    ...[x, y, z].map((value) => scaled(value * INCH)),
    1,
  ];
};

/** the other way: the 3×3 part row-major and the translation in inches, as openskp's writer takes them */
export const matrixToSkp = (matrix: Matrix4) => {
  const e = matrix.elements; // column-major
  return {
    matrix3x3: [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]] as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ],
    translation: [e[12] / INCH, e[13] / INCH, e[14] / INCH] as [number, number, number],
  };
};

/** "#rrggbb" from 0–255 channels and back – by hand, as three.js colours would go through colour management */
export const hexColor = ({ r, g, b }: { r: number; g: number; b: number }) =>
  '#' +
  [r, g, b]
    .map((channel) =>
      Math.round(Math.min(255, Math.max(0, channel)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
export const rgbOf = (color: string): [number, number, number] => {
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  const value = match ? parseInt(match[1], 16) : 0xcccccc;
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
};
