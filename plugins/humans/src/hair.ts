// Hair of the plugin's own, without a download: strands grow from the scalp of the base mesh, are combed, fall over head
// and shoulders and become hair cards – narrow strips with a picture of many fine hairs –, over a cap that keeps the skin
// from showing through. Always the same strands for the same settings, so a slider does not shuffle them. The growing is
// pure (tested in node); only hairMaterial() draws, on a canvas.
import type { MaterialDef } from '../../../src/core/document';

type Vec3 = [number, number, number];

export interface Hair {
  style: string;
  /** "#rrggbb" */
  colour: string;
  /** metres, the longest strands */
  length: number;
  /** 0 straight … 1 tight curls */
  curl: number;
  /** 0 flat on the head … 1 standing off */
  volume: number;
  /** hair over the forehead */
  fringe: boolean;
}

interface Style {
  length: number;
  curl: number;
  volume: number;
  fringe: boolean;
  /** where the hair parts (metres from the middle, to the human's left) */
  part: number;
  /** how it is combed: to the sides, to the back, down – without, it falls from the crown to all sides */
  comb?: Vec3;
  /** how fast it bends down – short hair keeps its direction */
  fall: number;
}
// i18n-ignore-start – names of the styles in scripts
export const STYLES: Record<string, Style> = {
  // the cap alone: hairs of a few millimetres
  buzz: { length: 0.005, curl: 0, volume: 0, fringe: false, part: 0, fall: 0 },
  short: { length: 0.055, curl: 0.05, volume: 0.35, fringe: false, part: 0.03, comb: [0.7, 0.7, -0.5], fall: 0.25 },
  bob: { length: 0.17, curl: 0.05, volume: 0.35, fringe: true, part: 0, comb: [1, 0.25, -0.5], fall: 0.8 },
  long: { length: 0.42, curl: 0.15, volume: 0.35, fringe: false, part: 0.02, comb: [1, 0.45, -0.4], fall: 0.9 },
  curly: { length: 0.16, curl: 0.9, volume: 0.8, fringe: false, part: 0, fall: 0.35 },
};
// i18n-ignore-end
export const HAIR_COLOURS = ['#1c1613', '#3b2417', '#6a4126', '#a8743d', '#d9b676', '#8c3b1c', '#b9b6b2'];
export const MAX_LENGTH = 0.8;

const clamp = (value: unknown, low: number, high: number, other: number) =>
  Number.isFinite(Number(value)) && value != null ? Math.min(high, Math.max(low, Number(value))) : other;

/** hair as given – what is missing from its style, numbers in their range; undefined for none or an unknown style */
export const keepHair = (given: Partial<Hair> | null | undefined): Hair | undefined => {
  const style = given?.style ?? (given ? 'short' : '');
  if (!Object.keys(STYLES).includes(style)) {
    return undefined;
  }
  const own = STYLES[style];
  return {
    style,
    colour: /^#[0-9a-f]{6}$/i.test(given!.colour ?? '') ? given!.colour!.toLowerCase() : HAIR_COLOURS[1],
    length: clamp(given!.length, 0.005, MAX_LENGTH, own.length),
    curl: clamp(given!.curl, 0, 1, own.curl),
    volume: clamp(given!.volume, 0, 1, own.volume),
    fringe: given!.fringe ?? own.fringe,
  };
};

const add = (a: Vec3, b: Vec3, by = 1): Vec3 => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const size = Math.hypot(...a);
  return size ? [a[0] / size, a[1] / size, a[2] / size] : [0, 0, 1];
};

// ---- the scalp, on MakeHuman's base mesh before any slider: its vertices keep their place on the head in every human
/** the middle of the head seen from above (y) */
const MIDDLE = -0.055;
/** how high the hairline runs around the head: degrees from the front, height */
const HAIRLINE: [number, number][] = [
  [0, 0.799],
  [30, 0.797],
  [50, 0.785],
  [66, 0.758],
  [80, 0.742],
  [92, 0.768],
  [112, 0.768],
  [128, 0.715],
  [150, 0.688],
  [180, 0.683],
];
const angleOf = (x: number, y: number) => (Math.atan2(Math.abs(x), MIDDLE - y) * 180) / Math.PI;
/** how far a point of the base mesh lies above the hairline, in metres */
const aboveLine = (x: number, y: number, z: number) => {
  const angle = angleOf(x, y);
  const next = Math.max(
    1,
    HAIRLINE.findIndex(([at]) => at >= angle),
  );
  const [[a, low], [b, high]] = [HAIRLINE[next - 1], HAIRLINE[next]];
  return z - (low + ((high - low) * (angle - a)) / (b - a));
};

export interface Grown {
  vertices: Vec3[];
  faces: number[][];
  faceUvs: number[][];
  /** per vertex the body vertices it hangs on with their shares – the three corners its strand grows between */
  refs: [number, number][][];
}

// the picture: four columns of strands beside the cap's
const CARDS = 4;
const CAP_AT = 0.75;
/** cards and steps stay below this many faces */
const MOST_FACES = 16000;

/** numbers from 0 to 1, the same ones every time */
const dice = () => {
  let seed = 20261218;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
};

export const growHair = (
  hair: Hair,
  /** the base mesh before any slider (x, y, z in a row) – where the scalp is found */
  rest: ArrayLike<number>,
  triangles: ArrayLike<number>,
  /** the same vertices shaped */
  vertices: Vec3[],
): Grown => {
  const style = STYLES[hair.style];
  const grown: Grown = { vertices: [], faces: [], faceUvs: [], refs: [] };
  const normals = vertices.map((): Vec3 => [0, 0, 0]);
  const scalp: { corners: [number, number, number]; area: number }[] = [];
  const heights = vertices.map((_, k) => aboveLine(rest[k * 3], rest[k * 3 + 1], rest[k * 3 + 2]));
  for (let k = 0; k < triangles.length; k += 3) {
    const corners: [number, number, number] = [triangles[k], triangles[k + 1], triangles[k + 2]];
    const [a, b, c] = corners.map((corner) => vertices[corner]);
    const across = cross(minus(b, a), minus(c, a));
    for (const corner of corners) {
      normals[corner] = add(normals[corner], across);
    }
    if (corners.every((corner) => heights[corner] >= 0)) {
      scalp.push({ corners, area: Math.hypot(...across) / 2 });
    }
  }
  normals.forEach((normal, k) => (normals[k] = unit(normal)));
  if (!scalp.length) {
    return grown;
  }

  // ---- the cap: the scalp itself, just above the skin, thinning out towards the hairline
  const caps = new Map<number, number>();
  for (const { corners } of scalp) {
    for (const corner of corners) {
      if (!caps.has(corner)) {
        caps.set(corner, grown.vertices.length);
        grown.vertices.push(add(vertices[corner], normals[corner], 0.0015));
        grown.refs.push([[corner, 1]]);
      }
    }
    grown.faces.push(corners.map((corner) => caps.get(corner)!));
    grown.faceUvs.push(
      corners.flatMap((corner) => [
        CAP_AT + 0.01 + (angleOf(rest[corner * 3], rest[corner * 3 + 1]) / 180) * (0.98 - CAP_AT),
        0.01 + Math.min(1, heights[corner] / 0.018) * 0.98,
      ]),
    );
  }
  if (hair.length < 0.01) {
    return grown;
  }

  // ---- what strands must stay outside of: the nearest vertex of the body and its normal, looked up by cells
  const CELL = 0.03;
  const keyOf = (x: number, y: number, z: number) => x * 73856093 + y * 19349663 + z * 83492791;
  const cells = new Map<number, number[]>();
  const top = scalp.reduce((high, { corners }) => Math.max(high, vertices[corners[0]][2]), -Infinity);
  vertices.forEach(([x, y, z], k) => {
    if (z > top - hair.length - 0.35) {
      const key = keyOf(Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL));
      const list = cells.get(key);
      if (list) {
        list.push(k);
      } else {
        cells.set(key, [k]);
      }
    }
  });
  const nearest = (point: Vec3) => {
    const [x, y, z] = point.map((part) => Math.floor(part / CELL));
    let best = -1;
    let least = Infinity;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        for (let k = -1; k <= 1; k++) {
          for (const vertex of cells.get(keyOf(x + i, y + j, z + k)) ?? []) {
            const away = minus(point, vertices[vertex]);
            const distance = dot(away, away);
            if (distance < least) {
              least = distance;
              best = vertex;
            }
          }
        }
      }
    }
    return best;
  };

  // ---- the strands
  const random = dice();
  const curly = hair.curl > 0.4;
  const steps = Math.max(3, Math.min(curly ? 26 : 16, Math.round(hair.length / (curly ? 0.011 : 0.028))));
  const count = Math.min(1100, Math.floor((MOST_FACES - grown.faces.length) / (steps * 2)));
  const width = Math.min(0.03, 0.013 + hair.length * 0.04) * (curly ? 0.6 : 1);
  const whole = scalp.reduce((sum, { area }) => sum + area, 0);
  // a haircut ends at one height: strands from lower on the head are shorter
  const end = top - 0.1 - hair.length;
  let at = 0;
  let passed = scalp[0].area;
  for (let card = 0; card < count; card++) {
    // evenly over the scalp's area
    const target = ((card + random()) / count) * whole;
    while (passed < target && at < scalp.length - 1) {
      passed += scalp[++at].area;
    }
    const { corners } = scalp[at];
    const [r, s] = [Math.sqrt(random()), random()];
    const shares = [1 - r, r * (1 - s), r * s];
    const mix = (of: (corner: number) => Vec3) => corners.reduce((sum, corner, k) => add(sum, of(corner), shares[k]), [0, 0, 0] as Vec3);
    const root = mix((corner) => vertices[corner]);
    const normal = unit(mix((corner) => normals[corner]));
    const at0 = mix((corner) => [rest[corner * 3], rest[corner * 3 + 1], rest[corner * 3 + 2]]);
    const refs = corners.map((corner, k): [number, number] => [corner, shares[k]]);

    const side = at0[0] - style.part;
    const sign = Math.sign(side) || 1;
    const front = hair.fringe && angleOf(at0[0], at0[1]) < 48 && at0[1] < -0.1;
    // at the back hair falls away from the crown to all sides – combed apart there the nape would lie bare
    const behind = style.comb ? Math.min(1, Math.max(0, (at0[1] - MIDDLE + 0.02) / 0.05)) : 1;
    const [sideways, back, down] = style.comb ?? [0, 0, 0];
    const combed: Vec3 = [sideways * sign, back, down];
    const falling: Vec3 = [at0[0] * 12, 0.5, -0.6];
    const comb: Vec3 = front ? [side * 4, -1, -0.8] : add(add([0, 0, 0], combed, 1 - behind), falling, behind);
    const flat = unit(add(comb, normal, -dot(comb, normal)));
    const lift = 0.15 + hair.volume * (0.5 + random() * 0.5);
    const length =
      (front ? Math.min(hair.length, 0.062) : Math.min(hair.length, Math.max(hair.length * 0.4, root[2] - end))) * (0.85 + random() * 0.2);
    const step = length / steps;
    const clear = 0.003 + random() * (0.004 + hair.volume * 0.02);
    const tilt = (random() - 0.5) * 0.7;
    const turnsFrom = random() * Math.PI * 2;

    const line: Vec3[] = [add(root, normal, 0.001)];
    const outs: Vec3[] = [normal];
    let direction = unit(add(flat, normal, lift));
    let out = normal;
    for (let k = 1; k <= steps; k++) {
      direction = unit(add(add(direction, flat, 0.35 * Math.max(0, 1 - (k * step) / 0.09)), [0, 0, -1], style.fall * (0.4 + k / steps)));
      let point = add(line[k - 1], direction, step);
      const near = nearest(point);
      if (near >= 0) {
        const height = dot(minus(point, vertices[near]), normals[near]);
        // the first steps rise from the skin to the strand's own layer
        const least = clear * Math.min(1, k / 2);
        if (height < least) {
          point = add(point, normals[near], least - height);
        }
        out = unit(add(out, normals[near], 0.8));
      }
      direction = unit(minus(point, line[k - 1]));
      // pushed aside it must not get longer
      point = add(line[k - 1], direction, step);
      line.push(point);
      outs.push(out);
    }

    // ---- a strip along the strand, lying flat on the head, its curls wound about it
    const column = Math.floor(random() * CARDS);
    const [left, right] = [column / CARDS, (column + 1) / CARDS].map((u) => u * CAP_AT);
    const first = grown.vertices.length;
    const wave = hair.curl * (curly ? 0.011 : 0.016);
    const turns = (length / (curly ? 0.06 : 0.12)) * Math.PI * 2;
    const alongAt = (points: Vec3[], k: number) => unit(minus(points[Math.min(steps, k + 1)], points[Math.max(0, k - 1)]));
    const wound = line.map((point, k) => {
      const along = alongAt(line, k);
      const aside = unit(cross(along, outs[k]));
      const angle = turnsFrom + (k / steps) * turns;
      const swing = wave * Math.min(1, (k / steps) * 3);
      return add(add(point, aside, Math.cos(angle) * swing), cross(aside, along), (1 + Math.sin(angle)) * swing);
    });
    wound.forEach((centre, k) => {
      const t = k / steps;
      const along = alongAt(wound, k);
      const aside = unit(cross(along, outs[k]));
      const across = add(aside, cross(aside, along), tilt);
      const half = (width / 2) * (1 - 0.35 * t);
      grown.vertices.push(add(centre, across, -half), add(centre, across, half));
      grown.refs.push(refs, refs);
      if (k) {
        const [a, b, c, d] = [first + k * 2 - 2, first + k * 2 - 1, first + k * 2 + 1, first + k * 2];
        const [v0, v1] = [1 - (k - 1) / steps, 1 - t];
        grown.faces.push([a, b, c], [a, c, d]);
        grown.faceUvs.push([left, v0, right, v0, right, v1], [left, v0, right, v1, left, v1]);
      }
    });
  }
  return grown;
};

// ---------------------------------------------------------------- the picture
const WIDTH = 1024;
const HEIGHT = 512;
const made = new Map<string, MaterialDef>();

/** the hair's material: many fine hairs side by side, see-through between their tips; drawn once per colour */
export const hairMaterial = (colour: string, name: string): MaterialDef => {
  const known = made.get(name);
  if (known) {
    return known;
  }
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const context = canvas.getContext('2d')!;
  const [r, g, b] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));
  const random = dice();
  const shade = (by: number) => `rgb(${[r, g, b].map((part) => Math.min(255, Math.round(part * by + (by - 0.8) * 14))).join(',')})`;
  const columnWidth = (WIDTH * CAP_AT) / CARDS;
  for (let column = 0; column < CARDS; column++) {
    context.save();
    context.beginPath();
    context.rect(column * columnWidth + 1, 0, columnWidth - 2, HEIGHT);
    context.clip();
    for (let hair = 0; hair < 130; hair++) {
      const from = (column + 0.04 + random() * 0.92) * columnWidth;
      const middle = (column + 0.5) * columnWidth;
      const to = from + (middle - from) * (0.1 + random() * 0.4) + (random() - 0.5) * 24;
      // hairs at the sides end earlier: the strip has no straight edge
      const end = HEIGHT * Math.min(1, 1.1 - 0.5 * Math.abs((from - middle) / columnWidth) - random() * 0.45);
      const tone = context.createLinearGradient(0, 0, 0, HEIGHT);
      const by = 0.7 + random() * 0.55;
      tone.addColorStop(0, shade(by * 0.75));
      tone.addColorStop(0.4, shade(by));
      tone.addColorStop(1, shade(by * 1.15));
      context.strokeStyle = tone;
      context.lineWidth = 1.5 + random() * 2.5;
      context.lineCap = 'round';
      context.beginPath();
      context.moveTo(from, -4);
      context.bezierCurveTo(from + (random() - 0.5) * 14, end * 0.35, to + (random() - 0.5) * 18, end * 0.7, to, end);
      context.stroke();
    }
    context.restore();
  }
  // the cap: dense above, single short hairs at the hairline
  const capFrom = WIDTH * CAP_AT;
  context.fillStyle = shade(0.75);
  context.fillRect(capFrom, 0, WIDTH - capFrom, HEIGHT * 0.3);
  for (let hair = 0; hair < 2600; hair++) {
    const x = capFrom + random() * (WIDTH - capFrom);
    const y = HEIGHT * 0.95 * Math.sqrt(random()) * (0.5 + 0.5 * random());
    context.strokeStyle = shade(0.6 + random() * 0.7);
    context.lineWidth = 1 + random();
    context.beginPath();
    context.moveTo(x, y);
    context.lineTo(x + (random() - 0.5) * 6, y + 14 + random() * 22);
    context.stroke();
  }
  const material: MaterialDef = {
    name,
    color: '#ffffff',
    opacity: 1,
    image: canvas.toDataURL('image/png'),
    imageAspect: HEIGHT / WIDTH,
    textureSize: 1,
    roughness: 0.8,
  };
  made.set(name, material);
  return material;
};
