// The numbers behind moving parts on their joints by hand – plain numbers only, tested in test/poseMath.test.ts.

export type Vec3 = [number, number, number];

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/** the turn (degrees, right-handed about `axis`) from `from` to `to`, both seen from the hinge */
export const turnAbout = (from: Vec3, to: Vec3, axis: Vec3) => (Math.atan2(dot(cross(from, to), axis), dot(from, to)) * 180) / Math.PI;

/**
 * Where along a line (`origin` + t·`direction`, direction of length 1) the pointer's ray comes closest – null when
 * the ray runs along the line.
 */
export const alongLine = (origin: Vec3, direction: Vec3, rayOrigin: Vec3, rayDirection: Vec3) => {
  const between = sub(origin, rayOrigin);
  const b = dot(direction, rayDirection);
  const [d, e] = [dot(direction, between), dot(rayDirection, between)];
  const denominator = 1 - b * b;
  if (denominator < 1e-9) {
    return null;
  }
  return (b * e - d) / denominator;
};

/** a joint's position (degrees or metres from its rest) kept within its limits */
export const withinLimits = (value: number, min?: number, max?: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, value));
