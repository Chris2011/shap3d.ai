// The numbers behind matching a photo (like SketchUp's Match Photo): two lines along the red axis and two along the
// green one meet in their vanishing points; from those come the camera's focal length and turn, from the origin and
// one known length along red its place – plain numbers only, tested in test/matchMath.test.ts.
// Photo points are pixels from the photo's centre, x to the right, y down; the camera looks through that centre.
import type { Vec } from './scanMath';

export type Point2 = [number, number];
export type Line2 = [Point2, Point2];

export interface MatchInput {
  /** two lines along the red axis (x) */
  red: [Line2, Line2];
  /** two lines along the green axis (y) */
  green: [Line2, Line2];
  /** where the axes cross */
  origin: Point2;
  /** a point on the red axis, `length` metres from the origin */
  lengthPoint: Point2;
  length: number;
}

export interface MatchCamera {
  position: Vec;
  /** where the camera looks, and its up, in the model (unit vectors) */
  forward: Vec;
  up: Vec;
  /** focal length in photo pixels */
  focal: number;
  /**
   * how far the camera is turned about its view from level (radians) – the app's camera has no such turn, so the
   * photo is shown turned by this angle instead (canvas `rotate(roll)` about its centre)
   */
  roll: number;
}

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: Vec): Vec => {
  const size = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / size, a[1] / size, a[2] / size];
};

/** where two lines meet – null for parallel ones */
export const intersect = ([[ax, ay], [bx, by]]: Line2, [[cx, cy], [dx, dy]]: Line2): Point2 | null => {
  const denominator = (ax - bx) * (cy - dy) - (ay - by) * (cx - dx);
  if (Math.abs(denominator) < 1e-9) {
    return null;
  }
  const share = ((ax - cx) * (cy - dy) - (ay - cy) * (cx - dx)) / denominator;
  return [ax + share * (bx - ax), ay + share * (by - ay)];
};

/** the camera that sees the photo – null when the lines give none (parallel, or vanishing points on one side) */
export const solveMatch = ({ red, green, origin, lengthPoint, length }: MatchInput): MatchCamera | null => {
  const [vx, vy] = [intersect(...red), intersect(...green)];
  if (!vx || !vy) {
    return null;
  }
  // the axes are square to each other: (vx, f)·(vy, f) = 0
  const focalSquared = -(vx[0] * vy[0] + vx[1] * vy[1]);
  if (!(focalSquared > 0)) {
    return null;
  }
  const f = Math.sqrt(focalSquared);
  // the model's axes seen from the camera (x right, y down, z ahead): red towards its vanishing point for now
  let dirX = normalize([vx[0], vx[1], f]);
  let dirY = normalize([vy[0], vy[1], f]);
  let dirZ = cross(dirX, dirY);
  if (dirZ[1] > 0) {
    // blue must point up in the photo (y down): green then runs away from its vanishing point
    dirY = [-dirY[0], -dirY[1], -dirY[2]];
    dirZ = cross(dirX, dirY);
  }
  // the origin lies on its ray s·r; the known length along red fixes s (least squares over x and y)
  const ray: Vec = [origin[0], origin[1], f];
  let [top, bottom] = [0, 0];
  for (const axis of [0, 1]) {
    const a = lengthPoint[axis] * ray[2] - f * ray[axis];
    const b = length * (f * dirX[axis] - lengthPoint[axis] * dirX[2]);
    top += a * b;
    bottom += a * a;
  }
  let s = bottom > 1e-12 ? top / bottom : 0;
  if (s < 0) {
    // the length point lies away from red's vanishing point: red runs the other way – green too, so blue stays up
    [dirX, dirY, s] = [dirX.map((v) => -v) as Vec, dirY.map((v) => -v) as Vec, -s];
  }
  if (!(s > 0)) {
    return null;
  }
  // camera → model: the transpose of [dirX dirY dirZ]; the camera sits at −Mᵀ·t
  const toModel = (v: Vec): Vec => [dot(dirX, v), dot(dirY, v), dot(dirZ, v)];
  const offset = toModel([s * ray[0], s * ray[1], s * ray[2]]);
  const forward = toModel([0, 0, 1]);
  const up = toModel([0, -1, 0]);
  // the app's camera keeps blue up: its up is blue made square to the view
  const along = forward[2];
  const level = normalize([-along * forward[0], -along * forward[1], 1 - along * forward[2]]);
  const roll = Math.atan2(dot(cross(level, up), forward), dot(level, up));
  return { position: [-offset[0], -offset[1], -offset[2]], forward, up, focal: f, roll };
};
