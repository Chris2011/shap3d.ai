// Inverse kinematics on the joints of a chain of bones: where the joints must go so the tip reaches a target, the
// lengths of the bones kept. Two bones are solved exactly (stable, no jitter) in the plane a pole target gives; longer
// chains with FABRIK, then each inner joint turned towards the pole. Pure numbers – the tests run it in node; turning
// the bones to the joints found is the rig's work (pose.ts).

export type Point = [number, number, number];

const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: Point, by: number): Point => [a[0] * by, a[1] * by, a[2] * by];
const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: Point) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: Point): Point => {
  const size = length(a);
  return size > 1e-12 ? scale(a, 1 / size) : [0, 0, 0];
};
/** any direction square to `a` */
const across = (a: Point): Point => unit(Math.abs(a[0]) < 0.9 ? cross(a, [1, 0, 0]) : cross(a, [0, 1, 0]));

/**
 * The direction from the root towards which the joint between bones bends: the pole's side, else the side the chain
 * bends to now, else any – square to the line from root to target
 */
const bendDirection = (root: Point, toTarget: Point, joint: Point, pole?: Point) => {
  const axis = unit(toTarget);
  for (const towards of [pole && sub(pole, root), sub(joint, root)]) {
    if (!towards) {
      continue;
    }
    const square = sub(towards, scale(axis, dot(towards, axis)));
    if (length(square) > 1e-9) {
      return unit(square);
    }
  }
  return across(axis);
};

/** two bones (root → joint → tip) reaching for the target: the new joint and tip; past their reach they point at it */
export const solveTwoBones = (root: Point, joint: Point, tip: Point, target: Point, pole?: Point): [Point, Point] => {
  const upper = length(sub(joint, root)),
    lower = length(sub(tip, joint));
  const toTarget = sub(target, root);
  const reach = Math.min(Math.max(length(toTarget), Math.abs(upper - lower) + 1e-9), upper + lower - 1e-9);
  const axis = length(toTarget) > 1e-12 ? unit(toTarget) : unit(sub(tip, root));
  // the law of cosines: how far along the axis the joint is, and how far out to the bend side
  const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const bend = bendDirection(root, axis, joint, pole);
  const newJoint = add(root, add(scale(axis, along), scale(bend, out)));
  const newTip = add(newJoint, scale(unit(sub(add(root, scale(axis, reach)), newJoint)), lower));
  return [newJoint, newTip];
};

/** FABRIK: the joints (root first) moved so the last reaches the target, the root kept, every bone its length */
export const fabrik = (points: Point[], target: Point, iterations = 24, tolerance = 1e-6): Point[] => {
  const lengths = points.slice(1).map((point, k) => length(sub(point, points[k])));
  const total = lengths.reduce((sum, value) => sum + value, 0);
  const root = points[0];
  const solved = points.map((point) => [...point] as Point);
  if (length(sub(target, root)) >= total) {
    // out of reach: stretched straight towards it
    const direction = unit(sub(target, root));
    for (let k = 1; k < solved.length; k++) {
      solved[k] = add(solved[k - 1], scale(direction, lengths[k - 1]));
    }
    return solved;
  }
  for (let round = 0; round < iterations && length(sub(solved[solved.length - 1], target)) > tolerance; round++) {
    // backwards from the tip on the target …
    solved[solved.length - 1] = [...target];
    for (let k = solved.length - 2; k >= 0; k--) {
      solved[k] = add(solved[k + 1], scale(unit(sub(solved[k], solved[k + 1])), lengths[k]));
    }
    // … and forwards from the root in its place
    solved[0] = [...root];
    for (let k = 1; k < solved.length; k++) {
      solved[k] = add(solved[k - 1], scale(unit(sub(solved[k], solved[k - 1])), lengths[k - 1]));
    }
  }
  return solved;
};

/** an inner joint turned about the line through its neighbours until it is as near the pole as it can be */
const towardsPole = (before: Point, joint: Point, after: Point, pole: Point): Point => {
  const axis = unit(sub(after, before));
  const centre = add(before, scale(axis, dot(sub(joint, before), axis)));
  const radius = length(sub(joint, centre));
  const toPole = sub(pole, centre);
  const square = sub(toPole, scale(axis, dot(toPole, axis)));
  return radius > 1e-12 && length(square) > 1e-12 ? add(centre, scale(unit(square), radius)) : joint;
};

/** the joints of a chain (root first, its tip last) solved for a target, with an optional pole */
export const solveChain = (points: Point[], target: Point, pole?: Point): Point[] => {
  if (points.length < 2) {
    return points;
  }
  if (points.length === 2) {
    const bone = length(sub(points[1], points[0]));
    return [points[0], add(points[0], scale(unit(sub(target, points[0])), bone))];
  }
  if (points.length === 3) {
    return [points[0], ...solveTwoBones(points[0], points[1], points[2], target, pole)];
  }
  const solved = fabrik(points, target);
  if (pole) {
    for (let k = 1; k < solved.length - 1; k++) {
      solved[k] = towardsPole(solved[k - 1], solved[k], solved[k + 1], pole);
    }
  }
  return solved;
};
