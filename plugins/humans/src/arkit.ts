// Apple's 52 ARKit face shapes – the names face tracking and game engines expect – each mixed from MakeHuman's face pose
// units (see face.ts), and how far each point of a body moves for one: the face's bones turned, the skin following its
// weights. Mixed by eye from units that come close; ARKit's own shapes are not copied. Pure numbers – tested in node.
import { expressionPose, type FaceUnits } from './face.ts';

type Vec3 = [number, number, number];

// i18n-ignore-start – ARKit's and MakeHuman's names
/** the shapes of the left side (or of none) by their unit weights; each "Left" one has its "Right" mirror */
const LEFT_OR_MIDDLE: [string, Record<string, number>][] = [
  ['eyeBlinkLeft', { LeftUpperLidClosed: 1 }],
  ['eyeLookDownLeft', { LeftEyeDown: 1 }],
  // the left eye looks in towards the nose: to the right
  ['eyeLookInLeft', { LeftEyeturnRight: 1 }],
  ['eyeLookOutLeft', { LeftEyeturnLeft: 1 }],
  ['eyeLookUpLeft', { LeftEyeUp: 1 }],
  ['eyeSquintLeft', { LeftLowerLidUp: 0.8, LeftCheekUp: 0.3 }],
  ['eyeWideLeft', { LeftUpperLidOpen: 1 }],
  ['jawForward', { ChinForward: 1 }],
  ['jawLeft', { ChinLeft: 1 }],
  ['jawOpen', { JawDrop: 1 }],
  ['mouthClose', { lowerLipUp: 0.6 }],
  ['mouthFunnel', { LipsKiss: 0.6, JawDrop: 0.15 }],
  ['mouthPucker', { LipsKiss: 1 }],
  ['mouthLeft', { MouthMoveLeft: 1 }],
  ['mouthSmileLeft', { MouthLeftPullUp: 1 }],
  ['mouthFrownLeft', { MouthLeftPullDown: 1 }],
  ['mouthDimpleLeft', { MouthLeftPullSide: 0.6 }],
  ['mouthStretchLeft', { MouthLeftPlatysma: 1 }],
  ['mouthRollLower', { lowerLipBackward: 1 }],
  ['mouthRollUpper', { UpperLipBackward: 1 }],
  ['mouthShrugLower', { lowerLipUp: 0.6, lowerLipForward: 0.3 }],
  ['mouthShrugUpper', { UpperLipForward: 0.6 }],
  ['mouthPressLeft', { MouthLeftPullSide: 0.3, lowerLipUp: 0.15 }],
  ['mouthLowerDownLeft', { lowerLipDown: 0.5 }],
  ['mouthUpperUpLeft', { UpperLipUp: 0.5 }],
  ['browDownLeft', { LeftBrowDown: 1 }],
  ['browInnerUp', { LeftInnerBrowUp: 1, RightInnerBrowUp: 1 }],
  ['browOuterUpLeft', { LeftOuterBrowUp: 1 }],
  ['cheekPuff', { CheeksPump: 1 }],
  ['cheekSquintLeft', { LeftCheekUp: 1 }],
  ['noseSneerLeft', { NoseWrinkler: 0.5, NasolabialDeepener: 0.3 }],
  ['tongueOut', { TongueOut: 1 }],
];

const mirrored = (name: string) => name.replace(/Left|Right/g, (side) => (side === 'Left' ? 'Right' : 'Left'));

const shapes = LEFT_OR_MIDDLE.flatMap(([name, weights]): [string, Record<string, number>][] => {
  // a unit without side used for one side of the face (mouthPressLeft …) stays as it is on the other
  const right = Object.fromEntries(Object.entries(weights).map(([unit, weight]) => [mirrored(unit), weight]));
  return name.endsWith('Left')
    ? [
        [name, weights],
        [mirrored(name), right],
      ]
    : [[name, weights]];
});
const eye = (side: string) => shapes.filter(([name]) => name.startsWith('eye') && name.endsWith(side));

/** ARKit's 52 shapes in Apple's order – the left eye's, the right eye's, then the rest left and right in turn */
export const ARKIT: Record<string, Record<string, number>> = Object.fromEntries([
  ...eye('Left'),
  ...eye('Right'),
  ...shapes.filter(([name]) => !name.startsWith('eye')),
]);
// i18n-ignore-end

/** unit weights with ARKit's shapes among them – each shape given becomes its units, the rest stay */
export const withArkit = (weights: Record<string, number>) => {
  const units: Record<string, number> = {};
  for (const [name, weight] of Object.entries(weights)) {
    for (const [unit, share] of Object.entries(ARKIT[name] ?? { [name]: 1 })) {
      units[unit] = (units[unit] ?? 0) + Number(weight) * share;
    }
  }
  return units;
};

/** a turn in degrees about x, then y, then z (R = Rx · Ry · Rz, as the Animation plugin keys it) as rows */
const rotation = ({ rx, ry, rz }: { rx: number; ry: number; rz: number }) => {
  const [a, b, c] = [rx, ry, rz].map((angle) => (angle * Math.PI) / 180);
  const [cx, sx, cy, sy, cz, sz] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  return [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
};

/** a turn and a shift: p ↦ turn · p + shift */
type Place = { turn: number[][]; shift: Vec3 };
const apply = ({ turn, shift }: Place, point: Vec3): Vec3 =>
  turn.map((row, i) => row[0] * point[0] + row[1] * point[1] + row[2] * point[2] + shift[i]) as Vec3;
const then = (outer: Place, inner: Place): Place => ({
  turn: outer.turn.map((row) => [0, 1, 2].map((j) => row[0] * inner.turn[0][j] + row[1] * inner.turn[1][j] + row[2] * inner.turn[2][j])),
  shift: apply(outer, inner.shift),
});

/**
 * How far points move in each ARKit shape: the face's bones turned about their heads (parents before children), each
 * point following its bones by weight. Per shape the points that move, by number; the others stay.
 */
export const arkitMorphs = (
  units: FaceUnits,
  joints: { name: string; parent: number; head: Vec3 }[],
  points: Vec3[],
  weights: (index: number) => [number, number][],
) =>
  Object.values(ARKIT).map((shape) => {
    const turns = expressionPose(units, shape);
    const places: (Place | null)[] = [];
    joints.forEach(({ name, parent, head }, index) => {
      const turn = turns[name];
      const above = parent >= 0 ? places[parent] : null;
      // about its head: shift it there, turn, shift back
      const own: Place | null = turn ? { turn: rotation(turn), shift: [0, 0, 0] } : null;
      if (own) {
        const turned = apply(own, head);
        own.shift = [head[0] - turned[0], head[1] - turned[1], head[2] - turned[2]];
      }
      places[index] = above && own ? then(above, own) : (above ?? own);
    });
    const moved = new Map<number, Vec3>();
    points.forEach((point, index) => {
      let delta: Vec3 | null = null;
      for (const [joint, weight] of weights(index)) {
        const place = places[joint];
        if (place) {
          const to = apply(place, point);
          delta ??= [0, 0, 0];
          delta = [delta[0] + (to[0] - point[0]) * weight, delta[1] + (to[1] - point[1]) * weight, delta[2] + (to[2] - point[2]) * weight];
        }
      }
      // less than a tenth of a millimetre is nothing
      if (delta && Math.hypot(...delta) > 1e-4) {
        moved.set(index, delta);
      }
    });
    return moved;
  });
