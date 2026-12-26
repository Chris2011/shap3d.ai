import * as THREE from 'three';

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

/**
 * The colours at the corners of a face (linear, 0 … 1) as the face keeps them: its plain colour, their mean, and all of
 * them (Face.colors) unless the plain colour says it already.
 */
export const colorsOfFace = (corners: THREE.Color[]): { material: string; colors?: number[] } => {
  const mean = corners.reduce((sum, corner) => sum.add(corner), new THREE.Color(0, 0, 0)).multiplyScalar(1 / corners.length);
  const { r, g, b } = mean.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  const material = plainColor(r, g, b);
  return corners.every((corner) => `#${corner.getHexString()}` === material)
    ? { material }
    : { material, colors: corners.flatMap((corner) => corner.toArray().map((part) => Math.min(1, Math.max(0, part || 0)))) };
};
