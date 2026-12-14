// Poses from BVH files (MakeHuman's poses, the community library, motion capture): the hierarchy of joints with their
// offsets and channels, and per frame each joint's turn. MakeHuman writes them Z up, facing −Y, in decimetres – the
// axes of the plugin – with each joint's turn about the body's axes from the rest pose, as the skeleton's bones turn.
// Pure numbers – the tests run them in node.

export interface BvhJoint {
  name: string;
  parent: number;
  offset: [number, number, number];
  channels: string[];
}

export interface Bvh {
  joints: BvhJoint[];
  /** the channel values of every frame, in the order of the joints and their channels */
  frames: number[][];
  frameTime: number;
}

export const parseBvh = (text: string): Bvh => {
  const tokens = text.split(/\s+/).filter(Boolean);
  let at = 0;
  const next = () => tokens[at++];
  const joints: BvhJoint[] = [];
  const stack: number[] = [];
  if (next()?.toUpperCase() !== 'HIERARCHY') {
    throw new Error('not a BVH file'); // i18n-ignore – shown as is in the script console
  }
  let last = -1;
  while (at < tokens.length) {
    const token = next();
    const upper = token.toUpperCase();
    if (upper === 'ROOT' || upper === 'JOINT') {
      joints.push({ name: next(), parent: stack.length ? stack[stack.length - 1] : -1, offset: [0, 0, 0], channels: [] });
      last = joints.length - 1;
    } else if (upper === 'END') {
      // an end site: a tip without channels – skipped with its block
      next();
      last = -2;
    } else if (token === '{') {
      stack.push(last);
    } else if (token === '}') {
      stack.pop();
    } else if (upper === 'OFFSET' && last >= 0) {
      joints[last].offset = [Number(next()), Number(next()), Number(next())];
    } else if (upper === 'OFFSET') {
      at += 3;
    } else if (upper === 'CHANNELS') {
      const count = Number(next());
      joints[last].channels = Array.from({ length: count }, () => next());
    } else if (upper === 'MOTION') {
      break;
    }
  }
  // "Frames: n" and "Frame Time: t"
  const count = Number(tokens[at + 1]);
  const frameTime = Number(tokens[at + 4]);
  at += 5;
  const perFrame = joints.reduce((sum, joint) => sum + joint.channels.length, 0);
  const frames: number[][] = [];
  for (let frame = 0; frame < count && at + perFrame <= tokens.length; frame++) {
    frames.push(tokens.slice(at, at + perFrame).map(Number));
    at += perFrame;
  }
  return { joints, frames, frameTime: frameTime > 0 ? frameTime : 1 / 24 };
};

type Matrix3 = number[];
const multiply = (a: Matrix3, b: Matrix3): Matrix3 => {
  const out = new Array<number>(9);
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 3; column++) {
      out[row * 3 + column] = a[row * 3] * b[column] + a[row * 3 + 1] * b[3 + column] + a[row * 3 + 2] * b[6 + column];
    }
  }
  return out;
};
const axisTurn = (axis: string, degrees: number): Matrix3 => {
  const angle = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  if (axis === 'X') {
    return [1, 0, 0, 0, c, -s, 0, s, c];
  }
  if (axis === 'Y') {
    return [c, 0, s, 0, 1, 0, -s, 0, c];
  }
  return [c, -s, 0, s, c, 0, 0, 0, 1];
};
const round = (value: number) => Math.round(value * 1e4) / 1e4;

/** the turn of a rotation matrix as rx, ry, rz in degrees – the order X, Y, Z (R = Rx · Ry · Rz), as the Animation plugin keeps it */
export const eulerXYZ = (m: Matrix3) => {
  const ry = Math.asin(Math.max(-1, Math.min(1, m[2])));
  const locked = Math.abs(m[2]) > 0.9999999;
  const rx = locked ? Math.atan2(m[7], m[4]) : Math.atan2(-m[5], m[8]);
  const rz = locked ? 0 : Math.atan2(-m[1], m[0]);
  const degrees = (value: number) => round((value * 180) / Math.PI) + 0;
  return { rx: degrees(rx), ry: degrees(ry), rz: degrees(rz) };
};

/** each joint's turn in a frame (as a matrix): its rotation channels multiplied in the order the file lists them */
export const turnsAt = (bvh: Bvh, frame: number) => {
  const values = bvh.frames[Math.max(0, Math.min(bvh.frames.length - 1, frame))] ?? [];
  let at = 0;
  return bvh.joints.map((joint) => {
    let turn: Matrix3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
    for (const channel of joint.channels) {
      const value = values[at++] ?? 0;
      if (/rotation$/i.test(channel)) {
        turn = multiply(turn, axisTurn(channel[0].toUpperCase(), value));
      }
    }
    return turn;
  });
};

/** a frame as a pose of the skeleton: rx, ry, rz in degrees by joint name (joints that do not turn left out) */
export const poseOfFrame = (bvh: Bvh, frame: number) => {
  const pose: Record<string, { rx: number; ry: number; rz: number }> = {};
  turnsAt(bvh, frame).forEach((turn, index) => {
    const angles = eulerXYZ(turn);
    if (angles.rx || angles.ry || angles.rz) {
      pose[bvh.joints[index].name] = angles;
    }
  });
  return pose;
};

/** where each joint is in a frame (forward kinematics over the offsets, turns about each joint) – for checks */
export const jointPositions = (bvh: Bvh, frame: number) => {
  const turns = turnsAt(bvh, frame);
  const world: { turn: Matrix3; at: [number, number, number] }[] = [];
  bvh.joints.forEach((joint, index) => {
    const parent = world[joint.parent];
    if (!parent) {
      world.push({ turn: turns[index], at: [...joint.offset] });
      return;
    }
    const [x, y, z] = joint.offset;
    const t = parent.turn;
    const at: [number, number, number] = [
      parent.at[0] + t[0] * x + t[1] * y + t[2] * z,
      parent.at[1] + t[3] * x + t[4] * y + t[5] * z,
      parent.at[2] + t[6] * x + t[7] * y + t[8] * z,
    ];
    world.push({ turn: multiply(parent.turn, turns[index]), at });
  });
  return new Map(bvh.joints.map((joint, index) => [joint.name, world[index].at]));
};

/** a rotation matrix as its rotation vector (axis × angle in radians) – turns of a face add up this way */
export const rotationVector = (m: Matrix3): [number, number, number] => {
  const angle = Math.acos(Math.max(-1, Math.min(1, (m[0] + m[4] + m[8] - 1) / 2)));
  if (angle < 1e-9) {
    return [0, 0, 0];
  }
  const scale = angle / (2 * Math.sin(angle));
  return [(m[7] - m[5]) * scale, (m[2] - m[6]) * scale, (m[3] - m[1]) * scale];
};

/** a rotation vector back to a matrix (Rodrigues) */
export const fromRotationVector = ([x, y, z]: [number, number, number]): Matrix3 => {
  const angle = Math.hypot(x, y, z);
  if (angle < 1e-12) {
    return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  }
  const [u, v, w] = [x / angle, y / angle, z / angle];
  const [c, s, t] = [Math.cos(angle), Math.sin(angle), 1 - Math.cos(angle)];
  return [
    t * u * u + c,
    t * u * v - s * w,
    t * u * w + s * v,
    t * u * v + s * w,
    t * v * v + c,
    t * v * w - s * u,
    t * u * w - s * v,
    t * v * w + s * u,
    t * w * w + c,
  ];
};
