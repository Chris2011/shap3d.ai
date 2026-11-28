// Joints as rectangles on a board's face – plain numbers only, tested in test/joinery.test.ts; joint.ts cuts them.
// A face is described in its own 2D frame: u along the board's width (or length) in the face, v across it.

export type JointKind = 'tenon' | 'mortise' | 'fingers';

export interface JointSettings {
  kind: JointKind;
  /** tenon: how far it stands out; mortise: how long the slot is; all in metres */
  length: number;
  /** tenon: its thickness; mortise: the slot's width */
  thickness: number;
  /** tenon: the shoulder left at each side of its width */
  shoulder: number;
  /** mortise and fingers: how deep they are cut (fingers: the mating board's thickness) */
  depth: number;
  /** fingers: how many fingers and gaps together across the face */
  count: number;
  /** fingers: the first one at the face's start is a finger (else a gap) – the mating board starts the other way */
  startWithFinger: boolean;
}

export const DEFAULT_JOINT: JointSettings = {
  kind: 'tenon',
  length: 0.03,
  thickness: 0.008,
  shoulder: 0.01,
  depth: 0.019,
  count: 5,
  startWithFinger: true,
};

export interface Extent {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/**
 * What a joint cuts on a face of extent `face`, the cursor at (u, v):
 * - `keep`: a rectangle that stays, everything else of the face is pushed back by `depth` (a tenon)
 * - `pockets`: rectangles pushed in by `depth` (a mortise, the gaps between fingers)
 * Null when it does not fit.
 */
export const jointCut = (settings: JointSettings, face: Extent, u: number, v: number) => {
  const width = face.u1 - face.u0;
  const height = face.v1 - face.v0;
  if (settings.kind === 'tenon') {
    const thickness = Math.min(settings.thickness, height);
    const keep = {
      u0: face.u0 + settings.shoulder,
      u1: face.u1 - settings.shoulder,
      v0: (face.v0 + face.v1 - thickness) / 2,
      v1: (face.v0 + face.v1 + thickness) / 2,
    };
    const fits = keep.u1 - keep.u0 > 1e-4 && settings.thickness < height - 1e-4 && settings.length > 0;
    return fits ? { keep, pockets: [], depth: settings.length } : null;
  }
  if (settings.kind === 'mortise') {
    const pocket = {
      u0: u - settings.length / 2,
      u1: u + settings.length / 2,
      v0: v - settings.thickness / 2,
      v1: v + settings.thickness / 2,
    };
    const inside = pocket.u0 >= face.u0 - 1e-9 && pocket.u1 <= face.u1 + 1e-9 && pocket.v0 >= face.v0 - 1e-9 && pocket.v1 <= face.v1 + 1e-9;
    return inside && settings.depth > 0 ? { keep: null, pockets: [pocket], depth: settings.depth } : null;
  }
  const count = Math.max(2, Math.round(settings.count));
  const step = width / count;
  const pockets: Extent[] = [];
  for (let index = 0; index < count; index++) {
    const isGap = settings.startWithFinger ? index % 2 === 1 : index % 2 === 0;
    if (isGap) {
      pockets.push({ u0: face.u0 + index * step, u1: face.u0 + (index + 1) * step, v0: face.v0, v1: face.v1 });
    }
  }
  return step > 1e-4 && settings.depth > 0 ? { keep: null, pockets, depth: settings.depth } : null;
};
