// The inside of a shell: every face of a closed body moved inwards by the wall thickness, each corner where the moved
// planes of its faces meet. Plain numbers only, checked in scripts/checks/shellOffset.check.mts.

export type Vec = [number, number, number];

export interface PlaneFace {
  /** outward unit normal */
  normal: Vec;
  /** its corners (indices into the positions) – the outline and any holes */
  corners: number[];
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** solves the 3 × 3 system m · x = v (Cramer's rule); null when it has no single answer */
const solve = (m: number[][], v: Vec): Vec | null => {
  const det = (a: number[][]) =>
    a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) -
    a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) +
    a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]);
  const d = det(m);
  if (Math.abs(d) < 1e-18) {
    return null;
  }
  const column = (index: number) => m.map((row, r) => row.map((value, c) => (c === index ? v[r] : value)));
  return [det(column(0)) / d, det(column(1)) / d, det(column(2)) / d];
};

/**
 * Each corner moved inwards by `distance`: onto the planes of its faces, each moved by `distance` against its normal.
 * Where more than three planes meet, the point fits them best (least squares); where fewer distinct planes meet (a
 * corner in the middle of a flat side), it moves straight in along them, so it stays where it belongs.
 */
export const offsetCorners = (positions: Vec[], faces: PlaneFace[], distance: number): Vec[] => {
  const planesAt = positions.map(() => [] as { normal: Vec; level: number }[]);
  for (const face of faces) {
    for (const corner of new Set(face.corners)) {
      const planes = planesAt[corner];
      // coplanar faces give one plane
      if (!planes.some((plane) => dot(plane.normal, face.normal) > 1 - 1e-9)) {
        planes.push({ normal: face.normal, level: dot(face.normal, positions[corner]) - distance });
      }
    }
  }
  return positions.map((point, index) => {
    const planes = planesAt[index];
    if (!planes.length) {
      return point;
    }
    // where it would go along the mean normal – it holds the point where the planes leave it free
    const mean = planes.reduce<Vec>(
      (sum, plane) => [sum[0] + plane.normal[0], sum[1] + plane.normal[1], sum[2] + plane.normal[2]],
      [0, 0, 0],
    );
    const length = Math.hypot(...mean) || 1;
    const guess: Vec = [
      point[0] - (mean[0] / length) * distance,
      point[1] - (mean[1] / length) * distance,
      point[2] - (mean[2] / length) * distance,
    ];
    const weight = planes.length >= 3 ? 1e-9 : 1e-3;
    const m = [0, 1, 2].map((r) => [0, 1, 2].map((c) => (r === c ? weight : 0)));
    const v: Vec = [guess[0] * weight, guess[1] * weight, guess[2] * weight];
    for (const { normal, level } of planes) {
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          m[r][c] += normal[r] * normal[c];
        }
        v[r] += normal[r] * level;
      }
    }
    return solve(m, v) ?? guess;
  });
};
