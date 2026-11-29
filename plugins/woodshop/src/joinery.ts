// Joints as shapes on a board's face – plain numbers only, tested in test/joinery.test.ts; joint.ts cuts them.
// A face is described in its own 2D frame: u along the board's length in the face (across an end face: its width),
// v across it.

export type JointKind = 'tenon' | 'mortise' | 'fingers' | 'tails' | 'pins';

export interface JointSettings {
  kind: JointKind;
  /** tenon: how far it stands out; mortise: how long the slot is; all in metres */
  length: number;
  /** tenon: its thickness; mortise: the slot's width */
  thickness: number;
  /** tenon: the shoulder left at each side of its width */
  shoulder: number;
  /** mortise, fingers and pins: how deep they are cut (fingers, tails, pins: the mating board's thickness) */
  depth: number;
  /** fingers: fingers and gaps together across the face; tails and pins: how many tails */
  count: number;
  /** fingers: the first one at the face's start is a finger (else a gap) – the mating board starts the other way */
  startWithFinger: boolean;
  /** dovetails: the slope of their sides in degrees (1:6 ≈ 9.5° for softwood, 1:8 ≈ 7° for hardwood) */
  angle: number;
  /** pins: the tails' wide end lies on the other face of the board */
  flip: boolean;
  /** tenon: cut the matching mortise into the board its end touches, in the same step */
  mate: boolean;
}

export const DEFAULT_JOINT: JointSettings = {
  kind: 'tenon',
  length: 0.03,
  thickness: 0.008,
  shoulder: 0.01,
  depth: 0.019,
  count: 5,
  startWithFinger: true,
  angle: 9.5,
  flip: false,
  mate: true,
};

export interface Extent {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/** a shape on the face: its corners as (u, v) */
export type Outline = [number, number][];

const rect = ({ u0, u1, v0, v1 }: Extent): Outline => [
  [u0, v0],
  [u1, v0],
  [u1, v1],
  [u0, v1],
];

/** dovetails: the tails' places across a width – gap, tail, gap … gap, all as wide as each other */
const dovetailSegments = (from: number, to: number, tails: number) => {
  const count = 2 * Math.max(1, Math.round(tails)) + 1;
  const step = (to - from) / count;
  return Array.from({ length: count }, (_, index) => ({ a: from + index * step, b: from + (index + 1) * step, isTail: index % 2 === 1 }));
};

/**
 * What a joint cuts on a face of extent `face`, the cursor at (u, v):
 * - `keep`: a rectangle that stays, everything else of the face is pushed back by `depth` (a tenon)
 * - `pockets`: shapes pushed in by `depth` – or right through the board when `through` (tails)
 * Null when it does not fit.
 */
export const jointCut = (settings: JointSettings, face: Extent, u: number, v: number) => {
  const width = face.u1 - face.u0;
  const height = face.v1 - face.v0;
  const slope = Math.tan((settings.angle * Math.PI) / 180);
  if (settings.kind === 'tenon') {
    const thickness = Math.min(settings.thickness, height);
    const keep = {
      u0: face.u0 + settings.shoulder,
      u1: face.u1 - settings.shoulder,
      v0: (face.v0 + face.v1 - thickness) / 2,
      v1: (face.v0 + face.v1 + thickness) / 2,
    };
    const fits = keep.u1 - keep.u0 > 1e-4 && settings.thickness < height - 1e-4 && settings.length > 0;
    return fits ? { keep, pockets: [] as Outline[], depth: settings.length, through: false } : null;
  }
  if (settings.kind === 'mortise') {
    const pocket = {
      u0: u - settings.length / 2,
      u1: u + settings.length / 2,
      v0: v - settings.thickness / 2,
      v1: v + settings.thickness / 2,
    };
    const inside = pocket.u0 >= face.u0 - 1e-9 && pocket.u1 <= face.u1 + 1e-9 && pocket.v0 >= face.v0 - 1e-9 && pocket.v1 <= face.v1 + 1e-9;
    return inside && settings.depth > 0 ? { keep: null, pockets: [rect(pocket)], depth: settings.depth, through: false } : null;
  }
  if (settings.kind === 'tails') {
    // on the wide face at the end nearer the cursor: the gaps between the tails, narrower at the end – right through
    const atEnd = Math.abs(u - face.u1) < Math.abs(u - face.u0) ? face.u1 : face.u0;
    const base = atEnd === face.u1 ? atEnd - settings.depth : atEnd + settings.depth;
    const flare = settings.depth * slope;
    const segments = dovetailSegments(face.v0, face.v1, settings.count);
    const pockets = segments
      .filter((segment) => !segment.isTail)
      .map(({ a, b }): Outline => {
        const [left, right] = [a > face.v0 + 1e-9 ? flare : 0, b < face.v1 - 1e-9 ? flare : 0];
        return [
          [base, a],
          [base, b],
          [atEnd, b - right],
          [atEnd, a + left],
        ];
      });
    const fits = settings.depth > 0 && settings.depth < width && 2 * flare < segments[0].b - segments[0].a;
    return fits ? { keep: null, pockets, depth: 0, through: true } : null;
  }
  if (settings.kind === 'pins') {
    // on the end face: the sockets for the tails, wide on the face where the tails' ends show
    const flare = height * slope;
    const [narrow, wide] = settings.flip ? [face.v0, face.v1] : [face.v1, face.v0];
    const segments = dovetailSegments(face.u0, face.u1, settings.count);
    const pockets = segments
      .filter((segment) => segment.isTail)
      .map(({ a, b }): Outline => [
        [a, narrow],
        [b, narrow],
        [b + flare, wide],
        [a - flare, wide],
      ]);
    const fits = settings.depth > 0 && 2 * flare < segments[0].b - segments[0].a;
    return fits ? { keep: null, pockets, depth: settings.depth, through: false } : null;
  }
  const count = Math.max(2, Math.round(settings.count));
  const step = width / count;
  const pockets: Outline[] = [];
  for (let index = 0; index < count; index++) {
    const isGap = settings.startWithFinger ? index % 2 === 1 : index % 2 === 0;
    if (isGap) {
      pockets.push(rect({ u0: face.u0 + index * step, u1: face.u0 + (index + 1) * step, v0: face.v0, v1: face.v1 }));
    }
  }
  return step > 1e-4 && settings.depth > 0 ? { keep: null, pockets, depth: settings.depth, through: false } : null;
};
