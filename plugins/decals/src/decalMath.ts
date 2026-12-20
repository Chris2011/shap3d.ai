// The numbers behind a decal: the rectangle it lies in (centre, facing, turn, size), where a model point falls in it,
// and laying one colour over another – plain numbers only, tested in test/decalMath.test.ts.

export type Vec = [number, number, number];

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a: Vec): Vec => {
  const size = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / size, a[1] / size, a[2] / size];
};

export interface DecalFrame {
  centre: Vec;
  /** out of the surface, towards whoever looks at the decal */
  normal: Vec;
  /** the picture's right and up, square to the normal */
  right: Vec;
  up: Vec;
  /** metres */
  width: number;
  height: number;
}

/**
 * The decal's rectangle at a point of a surface facing `normal`: upright – its up as close to the model's z as the
 * surface allows (on a floor or ceiling: along y) – then turned by `turn` degrees about the normal.
 */
export const decalFrame = (centre: Vec, facing: Vec, width: number, height: number, turn = 0): DecalFrame => {
  const normal = normalize(facing);
  const reference: Vec = Math.abs(normal[2]) > 0.95 ? [0, 1, 0] : [0, 0, 1];
  let right = normalize(cross(reference, normal));
  let up = cross(normal, right);
  const [cos, sin] = [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)];
  [right, up] = [
    [cos * right[0] + sin * up[0], cos * right[1] + sin * up[1], cos * right[2] + sin * up[2]],
    [cos * up[0] - sin * right[0], cos * up[1] - sin * right[1], cos * up[2] - sin * right[2]],
  ];
  return { centre, normal, right, up, width, height };
};

/**
 * Where a model point lies in the decal, projected straight along its normal: [0 … 1 from left, 0 … 1 from top] – null
 * outside the rectangle, or further in front of or behind it than `depth` metres.
 */
export const decalPoint = (frame: DecalFrame, point: Vec, depth: number): [number, number] | null => {
  const offset: Vec = [point[0] - frame.centre[0], point[1] - frame.centre[1], point[2] - frame.centre[2]];
  if (Math.abs(dot(offset, frame.normal)) > depth) {
    return null;
  }
  const s = dot(offset, frame.right) / frame.width + 0.5;
  const t = 0.5 - dot(offset, frame.up) / frame.height;
  // a hair of slack, so the edge itself counts despite rounding
  const inside = (value: number) => value >= -1e-9 && value <= 1 + 1e-9;
  return inside(s) && inside(t) ? [Math.min(1, Math.max(0, s)), Math.min(1, Math.max(0, t))] : null;
};

/** a colour (r, g, b 0 … 255) with the decal's (r, g, b, a 0 … 255) laid over it */
export const over = (base: [number, number, number], [r, g, b, a]: [number, number, number, number]): [number, number, number] => {
  const share = a / 255;
  return [base[0] + (r - base[0]) * share, base[1] + (g - base[1]) * share, base[2] + (b - base[2]) * share];
};

/**
 * Where a face shows the picture it brought along: from its corners (`along`, `across` in its plane) and their texture
 * coordinates (u, v one after another). Null for a face without area.
 */
export const picturePlace = (along: number[], across: number[], uv: number[]) => {
  const area = (b: number, c: number) => (along[b] - along[0]) * (across[c] - across[0]) - (along[c] - along[0]) * (across[b] - across[0]);
  let [second, third] = [1, 2];
  for (let b = 1; b < along.length; b++) {
    for (let c = b + 1; c < along.length; c++) {
      if (Math.abs(area(b, c)) > Math.abs(area(second, third))) {
        [second, third] = [b, c];
      }
    }
  }
  const whole = area(second, third);
  if (!whole) {
    return null;
  }
  return (x: number, y: number): [number, number] => {
    const [dx, dy] = [x - along[0], y - across[0]];
    const s = (dx * (across[third] - across[0]) - (along[third] - along[0]) * dy) / whole;
    const t = ((along[second] - along[0]) * dy - dx * (across[second] - across[0])) / whole;
    const at = (axis: 0 | 1) => uv[axis] + s * (uv[second * 2 + axis] - uv[axis]) + t * (uv[third * 2 + axis] - uv[axis]);
    return [at(0), at(1)];
  };
};
