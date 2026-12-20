// A skin of the plugin's own, without a download: the colour of the origins is not the same everywhere – lips, cheeks,
// nose, ears, knuckles and knees are redder, palms and soles lighter, and all of it is a little uneven. Where that is gets
// worked out once on MakeHuman's base mesh before any slider and laid into its texture; a colour is then quickly mixed
// from it. Pure numbers (tested in node); the picture is made in look.ts.

type Vec3 = [number, number, number];

export interface SkinMesh {
  positions: ArrayLike<number>;
  triangles: ArrayLike<number>;
  /** per triangle: u, v of its three corners */
  uvs: ArrayLike<number>;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));
/** 0 at `from`, 1 at `to`, smooth between */
const step = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

const hash = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const ease = (t: number) => t * t * (3 - 2 * t);
/** smooth noise, 0 … 1 */
const noise = (x: number, y: number, z: number) => {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const k = Math.floor(z);
  const u = ease(x - i);
  const v = ease(y - j);
  const w = ease(z - k);
  const row = (b: number, c: number) => hash(i, j + b, k + c) * (1 - u) + hash(i + 1, j + b, k + c) * u;
  return (row(0, 0) * (1 - v) + row(1, 0) * v) * (1 - w) + (row(0, 1) * (1 - v) + row(1, 1) * v) * w;
};

/** round places with more blood close under the skin: middle (right half of the figure mirrored), reach, strength */
// i18n-ignore-start – places on the body
const RED: [Vec3, number, number][] = [
  [[0.045, -0.115, 0.69], 0.032, 0.38], // cheeks
  [[0, -0.17, 0.692], 0.016, 0.45], // tip of the nose
  [[0.017, -0.15, 0.688], 0.011, 0.5], // its sides
  [[0, -0.145, 0.63], 0.018, 0.25], // chin
  [[0.085, -0.045, 0.715], 0.032, 0.6], // ears
  [[0.033, -0.125, 0.7215], 0.013, 0.3], // under the eyes
  [[0.313, 0.02, 0.349], 0.04, 0.45], // elbows
  [[0.158, -0.08, -0.369], 0.05, 0.4], // knees
  // the fingers' joints and tips
  ...(
    [
      [0.409, -0.237, 0.226],
      [0.392, -0.288, 0.2],
      [0.45, -0.264, 0.203],
      [0.453, -0.285, 0.19],
      [0.453, -0.319, 0.159],
      [0.461, -0.248, 0.189],
      [0.471, -0.269, 0.167],
      [0.478, -0.301, 0.13],
      [0.47, -0.231, 0.182],
      [0.481, -0.246, 0.162],
      [0.492, -0.272, 0.122],
      [0.475, -0.212, 0.176],
      [0.481, -0.222, 0.158],
      [0.486, -0.235, 0.129],
    ] as Vec3[]
  ).map((at): [Vec3, number, number] => [at, 0.015, 0.4]),
  [[0.2, -0.16, -0.8], 0.05, 0.35], // toes
];
// i18n-ignore-end
const NIPPLE: Vec3 = [0.081, -0.157, 0.373];
/** where the palm of the left hand looks */
const PALM: Vec3 = [-0.89, 0.22, -0.4];

/** what a place of the skin has, each 0 … 1 */
export interface SkinPlace {
  red: number;
  lips: number;
  areola: number;
  /** palms and soles */
  pale: number;
  /** darker and lighter patches, 0.5 = as the colour */
  patch: number;
}

/** what a point of the base mesh (before any slider) has, and where the skin looks there */
export const skinPlace = ([px, y, z]: Vec3, [nx, ny, nz]: Vec3): SkinPlace => {
  const x = Math.abs(px);
  const outward = px < 0 ? -nx : nx;
  let red = 0;
  for (const [middle, reach, strength] of RED) {
    const [ax, ay, az] = [x - middle[0], y - middle[1], z - middle[2]];
    const far = (ax * ax + ay * ay + az * az) / (reach * reach);
    if (far < 4) {
      red = Math.max(red, strength * Math.exp(-far * 1.6));
    }
  }
  // the lips: wide and low, the upper one with a dip in its middle
  let lips = 0;
  if (y < -0.12 && z > 0.64 && z < 0.68) {
    const along = x / 0.0275;
    const upper = 0.0085 * Math.sqrt(Math.max(0, 1 - along ** 2)) * (1 - 0.18 * Math.exp(-((x / 0.004) ** 2)));
    const lower = 0.0105 * Math.max(0, 1 - along ** 2) ** 0.6;
    const over = z > 0.661 ? z - 0.661 - upper : 0.661 - z - lower;
    lips = along < 1 ? 1 - step(-0.0012, 0.0012, over) : 0;
  }
  const breast = Math.hypot(x - NIPPLE[0], y - NIPPLE[1], z - NIPPLE[2]);
  const areola = y < -0.1 && z > 0.3 ? 1 - step(0.011, 0.0165, breast + (noise(x * 300, y * 300, z * 300) - 0.5) * 0.003) : 0;
  const hand = x > 0.38 ? step(0.1, 0.6, outward * PALM[0] + ny * PALM[1] + nz * PALM[2]) : 0;
  const sole = z < -0.76 ? step(0.4, 0.9, -nz) : 0;
  const patch = 0.6 * noise(px * 28, y * 28, z * 28) + 0.4 * noise(px * 95, y * 95, z * 95);
  red = clamp(red + (noise(px * 45 + 9, y * 45, z * 45) - 0.5) * 0.22);
  return { red, lips, areola, pale: Math.max(hand, sole), patch };
};

/** the places laid into the texture: five numbers (0 … 255) per pixel, and which pixels lie on the body */
export interface SkinMap {
  size: number;
  places: Uint8Array;
  covered: Uint8Array;
}

/** works out every pixel of the texture that lies on the body, and a few around, so no seam shows */
export const mapSkin = ({ positions, triangles, uvs }: SkinMesh, size: number): SkinMap => {
  const normals = new Float64Array(positions.length);
  const at = (k: number): Vec3 => [positions[k * 3], positions[k * 3 + 1], positions[k * 3 + 2]];
  for (let k = 0; k < triangles.length; k += 3) {
    const [a, b, c] = [at(triangles[k]), at(triangles[k + 1]), at(triangles[k + 2])];
    const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const across = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (let corner = 0; corner < 3; corner++) {
      across.forEach((value, axis) => (normals[triangles[k + corner] * 3 + axis] += value));
    }
  }
  const places = new Uint8Array(size * size * 5);
  const covered = new Uint8Array(size * size);
  for (let k = 0; k < triangles.length; k += 3) {
    const corners = [0, 1, 2].map((corner) => ({
      x: uvs[k * 2 + corner * 2] * size - 0.5,
      y: (1 - uvs[k * 2 + corner * 2 + 1]) * size - 0.5,
      vertex: triangles[k + corner],
    }));
    const [a, b, c] = corners;
    const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (!area) {
      continue;
    }
    const [left, right] = [Math.min(a.x, b.x, c.x), Math.max(a.x, b.x, c.x)];
    const [top, bottom] = [Math.min(a.y, b.y, c.y), Math.max(a.y, b.y, c.y)];
    for (let y = Math.max(0, Math.ceil(top)); y <= Math.min(size - 1, bottom); y++) {
      for (let x = Math.max(0, Math.ceil(left)); x <= Math.min(size - 1, right); x++) {
        const s = ((x - a.x) * (c.y - a.y) - (y - a.y) * (c.x - a.x)) / area;
        const t = ((b.x - a.x) * (y - a.y) - (b.y - a.y) * (x - a.x)) / area;
        const pixel = y * size + x;
        if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6 || covered[pixel]) {
          continue;
        }
        const first = 1 - s - t;
        const mix = (from: ArrayLike<number>): Vec3 => [
          from[a.vertex * 3] * first + from[b.vertex * 3] * s + from[c.vertex * 3] * t,
          from[a.vertex * 3 + 1] * first + from[b.vertex * 3 + 1] * s + from[c.vertex * 3 + 1] * t,
          from[a.vertex * 3 + 2] * first + from[b.vertex * 3 + 2] * s + from[c.vertex * 3 + 2] * t,
        ];
        const normal = mix(normals);
        const long = Math.hypot(...normal) || 1;
        const place = skinPlace(mix(positions), [normal[0] / long, normal[1] / long, normal[2] / long]);
        places.set(
          [place.red, place.lips, place.areola, place.pale, place.patch].map((value) => Math.round(value * 255)),
          pixel * 5,
        );
        covered[pixel] = 1;
      }
    }
  }
  // the rim grows outwards by some pixels
  for (let round = 2; round < 8; round++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const pixel = y * size + x;
        if (covered[pixel]) {
          continue;
        }
        const from = [x && pixel - 1, x < size - 1 && pixel + 1, y && pixel - size, y < size - 1 && pixel + size].find(
          (other) => other && covered[other] && covered[other] < round,
        );
        if (from) {
          places.copyWithin(pixel * 5, from * 5, from * 5 + 5);
          covered[pixel] = round;
        }
      }
    }
  }
  return { size, places, covered };
};

/** the colour of a place on skin of `colour` (each channel 0 … 255) */
export const skinTone = (colour: Vec3, { red, lips, areola, pale, patch }: SkinPlace): Vec3 => {
  // how dark the skin is: palms and soles differ more on dark skin, redness shows more on light
  const light = (colour[0] * 0.3 + colour[1] * 0.59 + colour[2] * 0.11) / 255;
  const shade = 1 + (patch - 0.5) * 0.12;
  let [r, g, b] = colour.map((value) => value * shade);
  const blush = red * (0.45 + 0.55 * light);
  r *= 1 + 0.02 * blush;
  g *= 1 - 0.26 * blush;
  b *= 1 - 0.2 * blush;
  const towards = (to: Vec3, share: number) => {
    r += (to[0] - r) * share;
    g += (to[1] - g) * share;
    b += (to[2] - b) * share;
  };
  towards([r + (235 - r) * 0.45, g + (190 - g) * 0.45, b + (165 - b) * 0.45], pale * (1 - light) * 1.1);
  towards([r * 0.9, g * 0.62, b * 0.64], lips * 0.9);
  towards([r * 0.76, g * 0.58, b * 0.54], areola * 0.85);
  return [r, g, b].map((value) => Math.min(255, Math.max(0, value))) as Vec3;
};

/** the picture of a skin of `colour` ("#rrggbb") as pixels – red, green, blue, opaque */
export const paintSkin = ({ size, places, covered }: SkinMap, colour: string): Uint8ClampedArray<ArrayBuffer> => {
  const base = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16)) as Vec3;
  const pixels = new Uint8ClampedArray(size * size * 4);
  for (let pixel = 0; pixel < size * size; pixel++) {
    const [red, lips, areola, pale, patch] = covered[pixel] ? [0, 1, 2, 3, 4].map((k) => places[pixel * 5 + k] / 255) : [0, 0, 0, 0, 0.5];
    const [r, g, b] = skinTone(base, { red, lips, areola, pale, patch });
    pixels[pixel * 4] = r;
    pixels[pixel * 4 + 1] = g;
    pixels[pixel * 4 + 2] = b;
    pixels[pixel * 4 + 3] = 255;
  }
  return pixels;
};
