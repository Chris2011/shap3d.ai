// Facial expressions: MakeHuman's 59 face pose units (raise the left brow, pull up a mouth corner, drop the jaw …,
// assets/face.s3dh – see tools/convert.mjs), each the turns of the face's bones, mixed by weights the way an .mhpose
// expression names them. Turns add up as rotation vectors – small, so the order does not matter. Pure numbers.
import { eulerXYZ, fromRotationVector } from './bvh.ts';

export interface FaceUnits {
  /** the units' names, as MakeHuman and its .mhpose files call them */
  units: string[];
  /** per unit: the turned bones' rotation vectors (radians) */
  poses: Record<string, [number, number, number]>[];
}

export const readFaceUnits = (text: string): FaceUnits => {
  const read = JSON.parse(text) as FaceUnits;
  if (!Array.isArray(read?.units) || !Array.isArray(read.poses) || read.units.length !== read.poses.length) {
    throw new Error('not a face units file'); // i18n-ignore – programming error
  }
  return read;
};

/** an .mhpose file's unit weights ("unit_poses": { "LeftBrowDown": 0.5, … }) – only units MakeHuman knows */
export const parseMhpose = (text: string, face: FaceUnits) => {
  const read = JSON.parse(text) as { name?: string; unit_poses?: Record<string, number> };
  const known = new Set(face.units);
  const weights = Object.fromEntries(
    Object.entries(read.unit_poses ?? {}).filter(([unit, weight]) => known.has(unit) && Number.isFinite(Number(weight))),
  ) as Record<string, number>;
  return { name: typeof read.name === 'string' ? read.name : '', weights };
};

/** the face's bones turned by the units at their weights (× strength): rx, ry, rz in degrees by bone */
export const expressionPose = (face: FaceUnits, weights: Record<string, number>, strength = 1) => {
  const sums = new Map<string, [number, number, number]>();
  face.units.forEach((unit, index) => {
    const weight = Number(weights[unit] ?? 0) * strength;
    if (!weight) {
      return;
    }
    for (const [bone, vector] of Object.entries(face.poses[index])) {
      const sum = sums.get(bone) ?? [0, 0, 0];
      sums.set(bone, [sum[0] + vector[0] * weight, sum[1] + vector[1] * weight, sum[2] + vector[2] * weight]);
    }
  });
  return Object.fromEntries([...sums].map(([bone, vector]) => [bone, eulerXYZ(fromRotationVector(vector))]));
};

/** every face bone a unit turns – they are set (back to rest where the expression leaves them) */
export const faceBones = (face: FaceUnits) => [...new Set(face.poses.flatMap((pose) => Object.keys(pose)))];
