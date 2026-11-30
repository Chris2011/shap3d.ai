// The numbers behind the analysis views – plain numbers only, tested in test/analysisMath.test.ts.
// Faces come as { corners: 9 numbers per triangle, normal } in model coordinates.

export type Vec = [number, number, number];
export type Colour = [number, number, number];

export interface AnalysisFace {
  corners: number[];
  normal: Vec;
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const degrees = (radians: number) => (radians * 180) / Math.PI;

/** a face's draft against the pull direction (degrees): +90 faces along it, 0 runs parallel to it, −90 faces against it */
export const draftAngle = (normal: Vec, pull: Vec) => degrees(Math.asin(Math.max(-1, Math.min(1, dot(normal, pull)))));

/** draft colours: enough towards the pull (green), enough against it (blue, the other mould half), too little (red) */
export const DRAFT_COLOURS: Record<'along' | 'against' | 'short', Colour> = {
  along: [0.2, 0.7, 0.32],
  against: [0.22, 0.45, 0.88],
  short: [0.9, 0.25, 0.2],
};
export const draftColour = (angle: number, least: number): Colour =>
  angle >= least ? DRAFT_COLOURS.along : angle <= -least ? DRAFT_COLOURS.against : DRAFT_COLOURS.short;

/** a ramp from blue (0) through green and yellow to red (1) – r, g, b 0 … 1 */
export const ramp = (share: number): Colour => {
  const hue = (1 - Math.min(1, Math.max(0, share))) * (240 / 360);
  const [s, l] = [0.75, 0.5];
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + hue * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
};

const keyOf = (corners: number[], index: number) =>
  `${corners[index].toFixed(5)},${corners[index + 1].toFixed(5)},${corners[index + 2].toFixed(5)}`;

/** for every corner position: the normals of the faces meeting there */
const normalsAt = (faces: AnalysisFace[]) => {
  const meeting = new Map<string, Vec[]>();
  for (const { corners, normal } of faces) {
    for (let index = 0; index < corners.length; index += 3) {
      const key = keyOf(corners, index);
      const list = meeting.get(key) ?? [];
      if (!list.some((other) => dot(other, normal) > 0.99999)) {
        list.push(normal);
      }
      meeting.set(key, list);
    }
  }
  return meeting;
};

/**
 * Per corner, in the faces' order: the normal smoothed over the neighbouring faces that meet it at less than `crease`
 * degrees (curved surfaces look round, sharp edges stay sharp), and the bend there – the largest angle (degrees)
 * to such a smoothly joining face: how strongly a curved surface turns. Sharp edges are meant and do not count.
 */
export const cornerShading = (faces: AnalysisFace[], crease: number) => {
  const meeting = normalsAt(faces);
  const limit = Math.cos((crease * Math.PI) / 180);
  const normals: number[] = [];
  const bends: number[] = [];
  for (const { corners, normal } of faces) {
    for (let index = 0; index < corners.length; index += 3) {
      const around = meeting.get(keyOf(corners, index))!;
      const sum: Vec = [0, 0, 0];
      let bend = 0;
      for (const other of around) {
        const cos = Math.max(-1, Math.min(1, dot(other, normal)));
        if (cos >= limit) {
          bend = Math.max(bend, degrees(Math.acos(cos)));
          sum[0] += other[0];
          sum[1] += other[1];
          sum[2] += other[2];
        }
      }
      const size = Math.hypot(...sum) || 1;
      normals.push(sum[0] / size, sum[1] / size, sum[2] / size);
      bends.push(bend);
    }
  }
  return { normals, bends };
};
