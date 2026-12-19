// Hair that swings: chains of bones through what hangs – a ponytail, long hair at the back and both sides, a long beard –,
// the weights of the hair on them, and their motion worked out from the head's: springs back to how the hair was grown,
// slowed by the air, pulled down where the head tilts, kept out of head, neck and shoulders. Pure numbers, tested in node.
import type { Grown } from './hair';

type Vec3 = [number, number, number];

/** hair bones hang on the skeleton's after its own */
export interface HairJoint {
  name: string;
  parent: string;
  head: Vec3;
  tail: Vec3;
}

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3, by = 1): Vec3 => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const size = Math.hypot(...a);
  return size ? [a[0] / size, a[1] / size, a[2] / size] : [0, 0, 1];
};
const smooth = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};

/** one chain: how far each vertex lies along it (metres) and how much it belongs to it */
interface Chain {
  name: (index: number) => string;
  parent: string;
  /** vertices with how far along and their share */
  members: { index: number; far: number; share: number }[];
  /** over this length the hair lets go of the head */
  loose: number;
}

const two = (index: number) => String(index + 1).padStart(2, '0');

/**
 * the chains of grown hair and, per vertex, the hair bones it hangs on (what is missing to 1 stays with the head) –
 * none where nothing hangs long enough to swing
 */
export const hairChains = ({ vertices, hangs }: Pick<Grown, 'vertices' | 'hangs'>, head: { middle: Vec3; chin: number }) => {
  const joints: HairJoint[] = [];
  const weights = new Map<number, [string, number][]>();
  const of = (part: string) => hangs.flatMap((hang, index) => (hang?.part === part ? [{ index, far: hang.far, share: 1 }] : []));
  // i18n-ignore-start – bone names
  const chains: Chain[] = [{ name: (k) => `ponytail${two(k)}`, parent: 'head', members: of('tail'), loose: 0.015 }];
  // loose hair swings from below the ears on, in three parts with soft borders
  const from = head.chin + 0.06;
  const hanging = of('loose').map((entry) => {
    const [x, y] = minus(vertices[entry.index], head.middle);
    return {
      ...entry,
      far: from - vertices[entry.index][2],
      side: Math.sign(x) || 1,
      back: smooth((y / Math.max(1e-6, Math.hypot(x, y)) + 0.25) / 0.7),
    };
  });
  chains.push({
    name: (k) => `hairback${two(k)}`,
    parent: 'head',
    members: hanging.map(({ index, far, back }) => ({ index, far, share: back })),
    loose: 0.05,
  });
  for (const [side, end] of [
    [1, 'L'],
    [-1, 'R'],
  ] as const) {
    chains.push({
      name: (k) => `hairside${two(k)}.${end}`,
      parent: 'head',
      members: hanging.filter((entry) => entry.side === side).map(({ index, far, back }) => ({ index, far, share: 1 - back })),
      loose: 0.05,
    });
  }
  chains.push({
    name: (k) => `beard${two(k)}`,
    parent: 'jaw',
    members: of('beard').map(({ index }) => ({ index, far: head.chin - vertices[index][2], share: 1 })),
    loose: 0.03,
  });
  // i18n-ignore-end
  for (const { name, parent, members, loose } of chains) {
    const inside = members.filter(({ far, share }) => far > 0 && share > 0.05);
    const long = inside.reduce((most, { far, share }) => (share > 0.4 ? Math.max(most, far) : most), 0);
    if (inside.length < 20 || long < 0.05) {
      continue;
    }
    const count = Math.max(2, Math.min(5, Math.round(long / 0.08)));
    const each = long / count;
    // the joints: the middle of the hair at each distance
    const points: Vec3[] = [];
    for (let k = 0; k <= count; k++) {
      const sum: Vec3 = [0, 0, 0];
      let total = 0;
      for (const { index, far, share } of inside) {
        const near = share * Math.max(0, 1 - Math.abs(far - k * each) / (each * 0.5));
        if (near > 0) {
          vertices[index].forEach((value, axis) => (sum[axis] += value * near));
          total += near;
        }
      }
      if (total) {
        points.push([sum[0] / total, sum[1] / total, sum[2] / total]);
      }
    }
    for (let k = 0; k + 1 < points.length; k++) {
      joints.push({ name: name(k), parent: k ? name(k - 1) : parent, head: points[k], tail: points[k + 1] });
    }
    const last = points.length - 2;
    for (const { index, far, share } of inside) {
      const own = share * smooth(far / loose);
      const at = Math.min(last, Math.max(0, far / each - 0.5));
      const low = Math.min(last, Math.floor(at));
      for (const [bone, weight] of [
        [low, 1 - (at - low)],
        [low + 1, at - low],
      ]) {
        if (own * weight > 0.01) {
          weights.set(index, [...(weights.get(index) ?? []), [name(bone), own * weight]]);
        }
      }
    }
  }
  return { joints, weights };
};

// ---------------------------------------------------------------- the motion
/** 16 numbers, column by column */
type Matrix = ArrayLike<number>;
export const times = (a: Matrix, b: Matrix): number[] =>
  Array.from({ length: 16 }, (_, k) => {
    const [row, column] = [k % 4, Math.floor(k / 4) * 4];
    return a[row] * b[column] + a[row + 4] * b[column + 1] + a[row + 8] * b[column + 2] + a[row + 12] * b[column + 3];
  });
const carry = (m: Matrix, [x, y, z]: Vec3): Vec3 => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];
const turn = (m: Matrix, [x, y, z]: Vec3): Vec3 => [
  m[0] * x + m[4] * y + m[8] * z,
  m[1] * x + m[5] * y + m[9] * z,
  m[2] * x + m[6] * y + m[10] * z,
];
const turnBack = (m: Matrix, [x, y, z]: Vec3): Vec3 => [
  m[0] * x + m[1] * y + m[2] * z,
  m[4] * x + m[5] * y + m[6] * z,
  m[8] * x + m[9] * y + m[10] * z,
];
const between = (a: Matrix, b: Matrix, t: number) => Array.from({ length: 16 }, (_, k) => a[k] + (b[k] - a[k]) * t);

/** the shortest turn of one direction onto another, as a matrix */
const turnOnto = (from: Vec3, to: Vec3): number[] => {
  const [a, b] = [unit(from), unit(to)];
  const axis = cross(a, b);
  const c = Math.max(-0.999, dot(a, b));
  const k = 1 / (1 + c);
  const [x, y, z] = axis;
  return [
    x * x * k + c,
    x * y * k + z,
    x * z * k - y,
    0,
    x * y * k - z,
    y * y * k + c,
    y * z * k + x,
    0,
    x * z * k + y,
    y * z * k - x,
    z * z * k + c,
    0,
    0,
    0,
    0,
    1,
  ];
};
/** a turn about a point instead of the origin */
const about = (m: number[], point: Vec3) => {
  const moved = turn(m, point);
  return [...m.slice(0, 12), point[0] - moved[0], point[1] - moved[1], point[2] - moved[2], 1];
};
const DEGREES = 180 / Math.PI;
/** hair bends at most this far at each joint (radians) – more would fold it */
const MOST_BEND = 50 / DEGREES;
/** a direction no further from `rest` than hair bends */
const bent = (rest: Vec3, wanted: Vec3): Vec3 => {
  const [a, b] = [unit(rest), unit(wanted)];
  const c = dot(a, b);
  if (c >= Math.cos(MOST_BEND)) {
    return b;
  }
  const aside = add(b, a, -c);
  // straight back: any side will do
  const side = Math.hypot(...aside) > 1e-6 ? unit(aside) : unit(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  return add(a.map((value) => value * Math.cos(MOST_BEND)) as Vec3, side, Math.sin(MOST_BEND));
};
/** a turn as degrees about x, then y, then z (R = Rx · Ry · Rz, as the Animation plugin keys it) */
const anglesOf = (m: Matrix) => ({
  rx: Math.atan2(-m[9], m[10]) * DEGREES,
  ry: Math.asin(Math.min(1, Math.max(-1, m[8]))) * DEGREES,
  rz: Math.atan2(-m[4], m[0]) * DEGREES,
});

/** something hair does not go through: a line between two points of bones, as thick as `radius` */
export interface Capsule {
  bone: string;
  from: Vec3;
  to: Vec3;
  radius: number;
}

export type Turns = Record<string, { rx: number; ry: number; rz: number }>;

/**
 * How the hair bones turn in every frame. `moved(frame, bone)` is where a bone of the body is carried in the model
 * (what it does to a point of the body at rest). The hair starts at rest in the first frame.
 */
export const swing = (
  joints: HairJoint[],
  moved: (frame: number, bone: string) => Matrix,
  frames: number,
  fps: number,
  { softness = 0.5, capsules = [] as Capsule[] } = {},
): Turns[] => {
  const out: Turns[] = Array.from({ length: frames }, () => ({}));
  const names = new Set(joints.map((joint) => joint.name));
  for (const first of joints.filter((joint) => !names.has(joint.parent))) {
    const chain = [first];
    for (let next: HairJoint | undefined = first; next;) {
      next = joints.find((joint) => joint.parent === chain[chain.length - 1].name);
      if (next) {
        chain.push(next);
      }
    }
    const rest = [first.head, ...chain.map((joint) => joint.tail)];
    const sizes = chain.map((joint) => Math.hypot(...minus(joint.tail, joint.head)));
    // how close each point may come to each body part: no closer than it was grown
    const reach = capsules.map(({ from, to, radius }) =>
      rest.map((point) => Math.min(radius, 0.98 * Math.hypot(...minus(point, onLine(point, from, to))))),
    );
    const substeps = Math.max(1, Math.ceil(240 / fps));
    const dt = 1 / fps / substeps;
    let points = rest.map((point) => carry(moved(0, first.parent), point));
    const speeds = rest.map((): Vec3 => [0, 0, 0]);
    for (let frame = 0; frame < frames; frame++) {
      for (let sub = 1; sub <= (frame ? substeps : 0); sub++) {
        const now = (bone: string) => between(moved(frame - 1, bone), moved(frame, bone), sub / substeps);
        const held = now(first.parent);
        // at rest the grown shape bears its weight; what the head's tilt changes of it pulls
        const pull = add([0, 0, -9.81], turn(held, [0, 0, 9.81]));
        const walls = capsules.map(({ bone, from, to }) => {
          const place = now(bone);
          return [carry(place, from), carry(place, to)] as const;
        });
        const next: Vec3[] = [carry(held, rest[0])];
        let place: Matrix = held;
        for (let k = 1; k < rest.length; k++) {
          const pace = Math.PI * 2 * (3.2 - 2.3 * softness) * (1 - (0.35 * k) / rest.length);
          const home = minus(carry(held, rest[k]), points[k]);
          speeds[k] = add(add(speeds[k], home, pace * pace * dt), pull, dt);
          const slowed = Math.exp(-0.5 * pace * dt);
          let point = add(points[k], speeds[k], slowed * dt);
          walls.forEach(([from, to], wall) => {
            const on = onLine(point, from, to);
            const off = minus(point, on);
            const distance = Math.hypot(...off);
            if (distance < reach[wall][k]) {
              point = add(on, unit(off), reach[wall][k]);
            }
          });
          // a strand does not stretch, nor fold
          const along = minus(rest[k], rest[k - 1]);
          const way = bent(along, turnBack(place, minus(point, next[k - 1])));
          point = add(next[k - 1], unit(turn(place, way)), sizes[k - 1]);
          place = times(place, about(turnOnto(along, way), rest[k - 1]));
          next.push(point);
          speeds[k] = minus(point, points[k]).map((value) => value / dt) as Vec3;
        }
        points = next;
      }
      // the points as turns of the bones, each in its parent
      let place: Matrix = moved(frame, first.parent);
      chain.forEach((joint, k) => {
        const wanted = turnBack(place, minus(points[k + 1], points[k]));
        const own = turnOnto(minus(joint.tail, joint.head), wanted);
        out[frame][joint.name] = anglesOf(own);
        place = times(place, about(own, joint.head));
      });
    }
  }
  return out;
};

const onLine = (point: Vec3, from: Vec3, to: Vec3): Vec3 => {
  const way = minus(to, from);
  const size = dot(way, way);
  return add(from, way, size ? Math.min(1, Math.max(0, dot(minus(point, from), way) / size)) : 0);
};

/** head, neck and shoulders from the skeleton's joints, as thick as they are on a grown human and smaller on a child */
export const capsulesOf = (joint: (name: string) => { head: Vec3; tail: Vec3 } | undefined): Capsule[] => {
  // i18n-ignore-start – bone names
  const [head, neck, chest, left, right] = ['head', 'neck01', 'spine01', 'upperarm01.L', 'upperarm01.R'].map(joint);
  if (!head || !neck || !chest || !left || !right) {
    return [];
  }
  const size = Math.hypot(...minus(head.tail, head.head));
  const middle = add(head.head, minus(head.tail, head.head), 0.55);
  return [
    { bone: 'head', from: add(middle, [0, -0.5 * size, 0]), to: add(middle, [0, 0.1 * size, 0]), radius: 0.5 * size },
    { bone: 'neck01', from: neck.head, to: head.head, radius: 0.35 * size },
    { bone: 'spine01', from: left.head, to: right.head, radius: 0.38 * size },
    { bone: 'spine01', from: add(chest.head, [0, 0.02, 0]), to: neck.head, radius: 0.5 * size },
  ];
  // i18n-ignore-end
};
