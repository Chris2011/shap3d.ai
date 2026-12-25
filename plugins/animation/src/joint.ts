// A joint's own axes: a bone whose joint is not lined up with its group (an arm hanging slanted) names them as a turn
// (`axes`, Euler XYZ in degrees, from the group's axes); its limits are then about those axes. The bone's turn from its
// rest is seen in the joint's axes, each part kept within its range and turned back. Pure numbers, no three.js.

export type Matrix3 = number[][];
export type Turn = { rx: number; ry: number; rz: number };
export type Ranges = Partial<Record<keyof Turn, [number, number]>>;

const RAD = Math.PI / 180;

/** the rotation of Euler XYZ angles in degrees: R = Rx · Ry · Rz */
export const rotationOf = (rx: number, ry: number, rz: number): Matrix3 => {
  const [cx, sx, cy, sy, cz, sz] = [
    Math.cos(rx * RAD),
    Math.sin(rx * RAD),
    Math.cos(ry * RAD),
    Math.sin(ry * RAD),
    Math.cos(rz * RAD),
    Math.sin(rz * RAD),
  ];
  return [
    [cy * cz, -cy * sz, sy],
    [cx * sz + sx * sy * cz, cx * cz - sx * sy * sz, -sx * cy],
    [sx * sz - cx * sy * cz, sx * cz + cx * sy * sz, cx * cy],
  ];
};

export const multiply = (a: Matrix3, b: Matrix3): Matrix3 =>
  a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j] + row[1] * b[1][j] + row[2] * b[2][j]));
export const transpose = (a: Matrix3): Matrix3 => [0, 1, 2].map((i) => [a[0][i], a[1][i], a[2][i]]);
const wrap = (angle: number) => ((((angle + 180) % 360) + 360) % 360) - 180;

/** both Euler XYZ readings of a rotation, in degrees – the second with y beyond ±90° */
export const eulersOf = (m: Matrix3): [number, number, number][] => {
  const y = Math.asin(Math.max(-1, Math.min(1, m[0][2])));
  const near = Math.abs(m[0][2]) > 0.999999;
  // at ±90° only x ± z is known: z goes to 0
  const x = near ? Math.atan2(Math.sign(m[0][2]) * m[1][0], m[1][1]) : Math.atan2(-m[1][2], m[2][2]);
  const z = near ? 0 : Math.atan2(-m[0][1], m[0][0]);
  const first: [number, number, number] = [x / RAD, y / RAD, z / RAD];
  return [first, [wrap(first[0] + 180), wrap(180 - first[1]), wrap(first[2] + 180)]];
};

/**
 * a turn (the group's Euler channels) kept within ranges about the joint's own `axes`, measured from `rest`. The turn
 * is read in the joint's axes with y within ±90° – so a joint's large ranges belong on x and z, y turns along the bone.
 */
export const limitTurn = (rest: Turn, turn: Turn, axes: [number, number, number], ranges: Ranges): Turn => {
  const restRotation = rotationOf(rest.rx, rest.ry, rest.rz);
  const frame = rotationOf(...axes);
  const own = multiply(transpose(restRotation), rotationOf(turn.rx, turn.ry, turn.rz));
  const reading = eulersOf(multiply(multiply(transpose(frame), own), frame))[0];
  const kept = (['rx', 'ry', 'rz'] as const).map((channel, k) => {
    const range = ranges[channel];
    return range ? Math.min(range[1], Math.max(range[0], reading[k])) : reading[k];
  }) as [number, number, number];
  if (kept.every((angle, k) => Math.abs(angle - reading[k]) < 1e-9)) {
    return turn;
  }
  const back = multiply(restRotation, multiply(multiply(frame, rotationOf(...kept)), transpose(frame)));
  // the reading nearest the turn asked for, so keys do not jump by half a turn
  const [a, b] = eulersOf(back);
  const distance = (angles: number[]) =>
    Math.abs(wrap(angles[0] - turn.rx)) + Math.abs(wrap(angles[1] - turn.ry)) + Math.abs(wrap(angles[2] - turn.rz));
  const near = distance(a) <= distance(b) ? a : b;
  const round = (value: number) => Math.round(value * 1e6) / 1e6 || 0; // no -0
  return {
    rx: round(turn.rx + wrap(near[0] - turn.rx)),
    ry: round(turn.ry + wrap(near[1] - turn.ry)),
    rz: round(turn.rz + wrap(near[2] - turn.rz)),
  };
};
