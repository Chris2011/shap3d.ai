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
  /** one of BEARDS, '' for none */
  beard?: string;
  /** metres, the longest hairs of the beard */
  beardLength?: number;
  /** eyebrows: 0 none … 1 bushy */
  brows?: number;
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
  /** gathered at the back of the head, hanging from there */
  tied?: boolean;
}
// i18n-ignore-start – names of the styles in scripts
export const STYLES: Record<string, Style> = {
  // nothing on the head – for a beard or eyebrows alone
  bald: { length: 0.005, curl: 0, volume: 0, fringe: false, part: 0, fall: 0 },
  // the cap alone: hairs of a few millimetres
  buzz: { length: 0.005, curl: 0, volume: 0, fringe: false, part: 0, fall: 0 },
  short: { length: 0.055, curl: 0.05, volume: 0.35, fringe: false, part: 0.03, comb: [0.7, 0.7, -0.5], fall: 0.25 },
  bob: { length: 0.17, curl: 0.05, volume: 0.35, fringe: true, part: 0, comb: [1, 0.25, -0.5], fall: 0.8 },
  long: { length: 0.42, curl: 0.15, volume: 0.35, fringe: false, part: 0.02, comb: [1, 0.45, -0.4], fall: 0.9 },
  curly: { length: 0.16, curl: 0.9, volume: 0.8, fringe: false, part: 0, fall: 0.35 },
  ponytail: { length: 0.32, curl: 0.1, volume: 0.2, fringe: false, part: 0, fall: 0.7, tied: true },
};
/** the beards with the length they come in */
export const BEARDS: Record<string, number> = { stubble: 0.004, moustache: 0.014, goatee: 0.025, full: 0.03 };
export const MAX_BEARD = 0.3;
// i18n-ignore-end
export const HAIR_COLOURS = ['#1c1613', '#3b2417', '#6a4126', '#a8743d', '#d9b676', '#8c3b1c', '#b9b6b2'];
export const MAX_LENGTH = 0.8;

const clamp = (value: unknown, low: number, high: number, other: number) =>
  Number.isFinite(Number(value)) && value != null ? Math.min(high, Math.max(low, Number(value))) : other;

/** hair as given – what is missing from its style, numbers in their range; undefined for none or an unknown style */
export const keepHair = (given: Partial<Hair> | null | undefined): Hair | undefined => {
  const beard = Object.keys(BEARDS).includes(given?.beard ?? '') ? given!.beard! : '';
  const brows = clamp(given?.brows, 0, 1, 0);
  const style = given?.style ?? (beard || brows ? 'bald' : given ? 'short' : '');
  if (!Object.keys(STYLES).includes(style) || (style === 'bald' && !beard && !brows)) {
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
    beard,
    beardLength: beard ? clamp(given!.beardLength, 0.004, MAX_BEARD, BEARDS[beard]) : 0,
    brows,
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

// ---- the beard and the eyebrows, on the same mesh: how far a point lies inside, in metres
type Inside = (x: number, y: number, z: number) => number;
/** a height read from points along one direction */
const along = (points: [number, number][], at: number) => {
  const next = points.findIndex(([from]) => from >= at);
  if (next <= 0) {
    return points[next ? points.length - 1 : 0][1];
  }
  const [[a, low], [b, high]] = [points[next - 1], points[next]];
  return low + ((high - low) * (at - a)) / (b - a);
};
/** the lips' middle, and the cavity behind them that nothing grows in */
const MOUTH = 0.6605;
const inMouth: Inside = (x, y, z) => Math.min(0.032 - Math.abs(x), y + 0.134, z - 0.635, 0.7 - z);
/** the cheek line from the nose (front) to the sideburn, and the line on the throat */
const CHEEK: [number, number][] = [
  [-0.15, 0.68],
  [-0.14, 0.678],
  [-0.12, 0.676],
  [-0.1, 0.685],
  [-0.08, 0.708],
  [-0.066, 0.742],
];
const THROAT: [number, number][] = [
  [-0.14, 0.612],
  [-0.1, 0.618],
  [-0.066, 0.645],
];
const lips: Inside = (x, _, z) => (Math.hypot(x / 0.027, (z - MOUTH) / 0.0105) - 1) * 0.0105;
const wholeBeard: Inside = (x, y, z) => Math.min(along(CHEEK, y) - z, z - along(THROAT, y), -0.064 - y, lips(x, y, z), -inMouth(x, y, z));
const moustache: Inside = (x, y, z) => Math.min(wholeBeard(x, y, z), 0.033 - Math.abs(x), z - MOUTH + Math.abs(x) * 0.2);
const AREAS: Record<string, Inside> = {
  stubble: wholeBeard,
  full: wholeBeard,
  moustache,
  goatee: (x, y, z) => Math.min(wholeBeard(x, y, z), 0.033 - Math.abs(x), -0.115 - y),
};
/** the middle of an eyebrow from the nose outwards: distance from the middle, height */
const BROW: [number, number][] = [
  [0.012, 0.7425],
  [0.034, 0.748],
  [0.052, 0.7415],
];

export interface Grown {
  vertices: Vec3[];
  faces: number[][];
  faceUvs: number[][];
  /** per vertex the body vertices it hangs on with their shares – the three corners its strand grows between */
  refs: [number, number][][];
  /** per vertex of a strand that may swing: what it belongs to, and for a ponytail how far past the tie (metres) */
  hangs: ({ part: 'loose' | 'tail' | 'beard'; far: number } | undefined)[];
}

/** a triangle hairs grow on */
interface Patch {
  corners: [number, number, number];
  area: number;
}

/** how one strand grows */
interface Strand {
  /** the way it is combed, laid onto the skin */
  comb: Vec3;
  length: number;
  /** drawn together here, hanging on from there */
  tie?: { at: Vec3; onward: Vec3; out: Vec3 };
}

/** what the strands of one area share */
interface Growth {
  count: number;
  steps: number;
  width: number;
  curl: number;
  volume: number;
  fall: number;
  /** how far along the strand the comb still holds it, in metres */
  held?: number;
  /** single hairs side by side instead of a dense strand */
  single?: boolean;
  /** how far they lie off the skin at least, and by chance on top */
  clear?: [number, number];
  plan: (at0: Vec3, root: Vec3) => Strand;
  /** points outside grow nothing */
  inside?: Inside;
  /** what hangs long enough may swing */
  part?: 'loose' | 'tail' | 'beard';
}

// the picture: four columns beside the cap's – three of dense strands, the last of single hairs for stubble and eyebrows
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
  const grown: Grown = { vertices: [], faces: [], faceUvs: [], refs: [], hangs: [] };
  const normals = vertices.map((): Vec3 => [0, 0, 0]);
  const restAt = (k: number): Vec3 => [rest[k * 3], rest[k * 3 + 1], rest[k * 3 + 2]];
  const patches: Patch[] = [];
  const scalp: Patch[] = [];
  const heights = vertices.map((_, k) => aboveLine(rest[k * 3], rest[k * 3 + 1], rest[k * 3 + 2]));
  for (let k = 0; k < triangles.length; k += 3) {
    const corners: [number, number, number] = [triangles[k], triangles[k + 1], triangles[k + 2]];
    const [a, b, c] = corners.map((corner) => vertices[corner]);
    const across = cross(minus(b, a), minus(c, a));
    for (const corner of corners) {
      normals[corner] = add(normals[corner], across);
    }
    const patch: Patch = { corners, area: Math.hypot(...across) / 2 };
    patches.push(patch);
    if (corners.every((corner) => heights[corner] >= 0)) {
      scalp.push(patch);
    }
  }
  normals.forEach((normal, k) => (normals[k] = unit(normal)));
  if (!scalp.length) {
    return grown;
  }

  // ---- the cap: the scalp itself, just above the skin, thinning out towards the hairline
  const caps = new Map<number, number>();
  for (const { corners } of hair.style === 'bald' ? [] : scalp) {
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
  // ---- what strands must stay outside of: the nearest vertex of the body and its normal, looked up by cells
  const CELL = 0.03;
  const keyOf = (x: number, y: number, z: number) => x * 73856093 + y * 19349663 + z * 83492791;
  const cells = new Map<number, number[]>();
  const top = scalp.reduce((high, { corners }) => Math.max(high, vertices[corners[0]][2]), -Infinity);
  vertices.forEach(([x, y, z], k) => {
    if (inMouth(...restAt(k)) > 0) {
      return;
    }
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
  const strands = (
    area: Patch[],
    { count, steps, width, curl, volume, fall, held = 0.09, single, clear: off = [0.003, 0.004], plan, inside, part }: Growth,
  ) => {
    const curly = curl > 0.4;
    const whole = area.reduce((sum, patch) => sum + patch.area, 0);
    let at = 0;
    let passed = area[0]?.area ?? 0;
    for (let card = 0; card < count && area.length; card++) {
      // evenly over the area
      const target = ((card + random()) / count) * whole;
      while (passed < target && at < area.length - 1) {
        passed += area[++at].area;
      }
      const { corners } = area[at];
      const [r, s] = [Math.sqrt(random()), random()];
      const shares = [1 - r, r * (1 - s), r * s];
      const mix = (of: (corner: number) => Vec3) => corners.reduce((sum, corner, k) => add(sum, of(corner), shares[k]), [0, 0, 0] as Vec3);
      const at0 = mix(restAt);
      if (inside && inside(...at0) < 0) {
        continue;
      }
      const root = mix((corner) => vertices[corner]);
      const normal = unit(mix((corner) => normals[corner]));
      const refs = corners.map((corner, k): [number, number] => [corner, shares[k]]);

      const { comb, length: longest, tie } = plan(at0, root);
      const flat = unit(add(comb, normal, -dot(comb, normal)));
      const lift = 0.15 + volume * (0.5 + random() * 0.5);
      const length = longest * (0.85 + random() * 0.2);
      const step = length / steps;
      const clear = off[0] + random() * (off[1] + volume * 0.02);
      const tilt = (random() - 0.5) * 0.7;
      const turnsFrom = random() * Math.PI * 2;

      const line: Vec3[] = [add(root, normal, 0.001)];
      const outs: Vec3[] = [normal];
      let direction = unit(add(flat, normal, lift));
      let out = normal;
      /** the step at which a tied strand has come to its tie */
      let tied = tie ? Infinity : 0;
      for (let k = 1; k <= steps; k++) {
        if (tie && k < tied) {
          const towards = minus(tie.at, line[k - 1]);
          if (Math.hypot(...towards) <= step * 1.2) {
            tied = k;
            line.push(tie.at);
            outs.push(tie.out);
            direction = tie.onward;
            out = tie.out;
            continue;
          }
          direction = unit(add(unit(towards), direction, 0.15));
        } else {
          const combed = tie ? 0 : 0.35 * Math.max(0, 1 - (k * step) / held);
          direction = unit(add(add(direction, flat, combed), [0, 0, -1], fall * (0.4 + k / steps)));
        }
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
      const column = single ? CARDS - 1 : Math.floor(random() * (CARDS - 1));
      const [left, right] = [column / CARDS, (column + 1) / CARDS].map((u) => u * CAP_AT);
      const first = grown.vertices.length;
      const wave = curl * (curly ? 0.011 : 0.016);
      const turns = (length / (curly ? 0.06 : 0.12)) * Math.PI * 2;
      const alongAt = (points: Vec3[], k: number) => unit(minus(points[Math.min(steps, k + 1)], points[Math.max(0, k - 1)]));
      const wound = line.map((point, k) => {
        const way = alongAt(line, k);
        const aside = unit(cross(way, outs[k]));
        const angle = turnsFrom + (k / steps) * turns;
        // tied hair lies smooth up to the tie
        const swing = wave * Math.min(1, tie ? Math.max(0, k - tied) / 3 : (k / steps) * 3);
        return add(add(point, aside, Math.cos(angle) * swing), cross(aside, way), (1 + Math.sin(angle)) * swing);
      });
      wound.forEach((centre, k) => {
        const t = k / steps;
        const way = alongAt(wound, k);
        const aside = unit(cross(way, outs[k]));
        const across = add(aside, cross(aside, way), tilt);
        const half = (width / 2) * (1 - 0.35 * t) * (tie && k === tied ? 0.5 : 1);
        grown.vertices.push(add(centre, across, -half), add(centre, across, half));
        grown.refs.push(refs, refs);
        if (part) {
          const hang = { part, far: tie ? (k - tied) * step : k * step };
          grown.hangs[grown.vertices.length - 2] = hang;
          grown.hangs[grown.vertices.length - 1] = hang;
        }
        if (k) {
          const [a, b, c, d] = [first + k * 2 - 2, first + k * 2 - 1, first + k * 2 + 1, first + k * 2];
          const [v0, v1] = [1 - (k - 1) / steps, 1 - t];
          grown.faces.push([a, b, c], [a, c, d]);
          grown.faceUvs.push([left, v0, right, v0, right, v1], [left, v0, right, v1, left, v1]);
        }
      });
    }
  };

  if (hair.style !== 'bald' && hair.length >= 0.01) {
    const curly = hair.curl > 0.4;
    // a tied strand first has to come to the tie
    const reach = hair.length + (style.tied ? 0.16 : 0);
    const steps = Math.max(3, Math.min(curly || style.tied ? 26 : 16, Math.round(reach / (curly ? 0.011 : style.tied ? 0.02 : 0.028))));
    // a haircut ends at one height: strands from lower on the head are shorter
    const end = top - 0.1 - hair.length;
    const knot = style.tied ? knotOf(scalp, restAt, vertices, normals) : undefined;
    strands(scalp, {
      count: Math.min(1100, Math.floor((MOST_FACES - 60 - grown.faces.length) / (steps * 2))),
      steps,
      width: Math.min(0.03, 0.013 + hair.length * 0.04) * (curly ? 0.6 : 1),
      curl: hair.curl,
      volume: hair.volume,
      fall: style.fall,
      part: style.tied ? 'tail' : 'loose',
      plan: (at0, root) => {
        const side = at0[0] - style.part;
        const sign = Math.sign(side) || 1;
        const front = hair.fringe && angleOf(at0[0], at0[1]) < 48 && at0[1] < -0.1;
        // at the back hair falls away from the crown to all sides – combed apart there the nape would lie bare
        const behind = style.comb ? Math.min(1, Math.max(0, (at0[1] - MIDDLE + 0.02) / 0.05)) : 1;
        const [sideways, back, down] = style.comb ?? [0, 0, 0];
        const combed: Vec3 = [sideways * sign, back, down];
        const falling: Vec3 = [at0[0] * 12, 0.5, -0.6];
        if (front) {
          return { comb: [side * 4, -1, -0.8], length: Math.min(hair.length, 0.062) };
        }
        if (knot) {
          // the bundle is round: every strand passes the tie at its own place
          const angle = random() * Math.PI * 2;
          const out = add([Math.cos(angle), 0, 0], cross([1, 0, 0], knot.axis), Math.sin(angle));
          const at = add(knot.at, out, TIE * 0.8 * Math.sqrt(random()));
          return {
            comb: minus(at, root),
            length: Math.hypot(...minus(at, root)) * 1.2 + hair.length * (0.7 + random() * 0.3),
            tie: { at, out, onward: unit(add(knot.axis, out, 0.06 + hair.volume * 0.5)) },
          };
        }
        return {
          comb: add(add([0, 0, 0], combed, 1 - behind), falling, behind),
          length: Math.min(hair.length, Math.max(hair.length * 0.4, root[2] - end)),
        };
      },
    });
    if (knot) {
      // the tie: hair wound about the bundle, from the dense part of the picture
      const first = grown.vertices.length;
      const ROUND = 14;
      for (let k = 0; k <= ROUND; k++) {
        const angle = (k / ROUND) * Math.PI * 2;
        const out = add([Math.cos(angle), 0, 0], cross([1, 0, 0], knot.axis), Math.sin(angle));
        for (const [far, wide] of [
          [-0.009, 0.8],
          [0, 1.15],
          [0.009, 0.8],
        ]) {
          grown.vertices.push(add(add(knot.at, knot.axis, far), out, TIE * wide));
          grown.refs.push([[knot.vertex, 1]]);
        }
        for (const low of k ? [0, 1] : []) {
          const [a, b, c, d] = [k * 3 - 3 + low, k * 3 + low, k * 3 + 1 + low, k * 3 - 2 + low].map((index) => first + index);
          grown.faces.push([a, b, c], [a, c, d]);
          const [u0, u1] = [CAP_AT + 0.02, CAP_AT + 0.2];
          grown.faceUvs.push([u0, 0.8, u0, 0.85, u1, 0.85], [u0, 0.8, u1, 0.85, u1, 0.8]);
        }
      }
    }
  }

  if (hair.style === 'buzz') {
    // hairs of a few millimetres on the cap, forwards from the crown
    strands(scalp, {
      count: 2400,
      steps: 1,
      width: 0.01,
      curl: 0,
      volume: 0.15,
      fall: 0,
      single: true,
      clear: [0.0012, 0.001],
      plan: ([x]) => ({ comb: [x * 6, -0.7, -0.4], length: 0.007 }),
    });
  }

  // ---- the face: short cards as stubble, longer ones over them
  const partOf = (inside: Inside) => patches.filter(({ corners }) => corners.some((corner) => inside(...restAt(corner)) > -0.004));
  const beard = AREAS[hair.beard ?? ''];
  if (beard) {
    const longest = hair.beardLength ?? BEARDS[hair.beard!];
    const area = partOf(beard);
    const size = area.reduce((sum, patch) => sum + patch.area, 0);
    const beardPlan =
      (length: number) =>
      (at0: Vec3): Strand => {
        const onLip = moustache(...at0) > 0;
        return {
          comb: onLip ? [at0[0] * 60, 0, -0.7] : [-at0[0] * 5, -0.35, -1],
          // longest at the chin, trimmed short over the lips and towards the ears
          length: onLip ? Math.min(length, 0.011) : length * Math.max(0.3, Math.min(1, 1 - (at0[1] + 0.12) / 0.06)),
        };
      };
    strands(area, {
      count: Math.min(1400, Math.round(size * 90000)),
      steps: 1,
      width: 0.008,
      curl: 0,
      volume: 0,
      fall: 0,
      single: true,
      clear: [0.0006, 0.0006],
      plan: beardPlan(0.005),
      inside: beard,
    });
    if (longest > 0.005) {
      const steps = Math.max(3, Math.min(10, Math.round(longest / 0.01)));
      strands(area, {
        count: Math.min(900, Math.round(size * 70000), Math.floor(6000 / (steps * 2))),
        steps,
        width: 0.009 + longest * 0.05,
        curl: 0.1,
        volume: 0.15,
        fall: 0.8,
        held: 0.025,
        clear: [0.0015, 0.002],
        plan: beardPlan(longest),
        inside: beard,
        part: 'beard',
      });
    }
  }
  if (hair.brows) {
    const thick = 0.0018 + hair.brows * 0.003;
    const brow: Inside = (x, y, z) => {
      const aside = Math.abs(x);
      // thinner towards the temple
      const half = thick * Math.min(1, (0.06 - aside) / 0.025);
      return y < -0.1 ? Math.min(half - Math.abs(z - along(BROW, aside)), aside - BROW[0][0], BROW[BROW.length - 1][0] - aside) : -1;
    };
    strands(partOf(brow), {
      count: 700,
      steps: 2,
      width: 0.004,
      curl: 0,
      volume: 0,
      fall: 0,
      single: true,
      clear: [0.0004, 0.0006],
      plan: ([x]) => ({ comb: [Math.sign(x), 0, x * Math.sign(x) < 0.02 ? 0.9 : -0.15], length: 0.006 + hair.brows! * 0.005 }),
      inside: brow,
    });
  }
  // every vertex has its place in the list
  grown.hangs.length = grown.vertices.length;
  return grown;
};

/** the middle of the head and the height of the chin on a shaped body – the skin's points nearest to those of the base mesh */
export const headOf = (rest: ArrayLike<number>, vertices: Vec3[]) => {
  const at = (x: number, y: number, z: number) => {
    let best = 0;
    let least = Infinity;
    for (let k = 0; k < vertices.length; k++) {
      const far = Math.hypot(rest[k * 3] - x, rest[k * 3 + 1] - y, rest[k * 3 + 2] - z);
      if (far < least) {
        [best, least] = [k, far];
      }
    }
    return vertices[best];
  };
  const [left, right, front, back] = [at(0.075, MIDDLE, 0.76), at(-0.075, MIDDLE, 0.76), at(0, -0.155, 0.76), at(0, 0.05, 0.76)];
  return { middle: [(left[0] + right[0]) / 2, (front[1] + back[1]) / 2, left[2]] as Vec3, chin: at(0, -0.145, 0.625)[2] };
};

/** radius of a ponytail at its tie */
const TIE = 0.013;
/** where the ponytail is tied: at the back of the head, a little above the ears, off the skin */
const knotOf = (scalp: Patch[], restAt: (k: number) => Vec3, vertices: Vec3[], normals: Vec3[]) => {
  const way: Vec3 = [0, 0.82, 0.57];
  const reach = (k: number) => dot(unit(minus(restAt(k), [0, MIDDLE, 0.74])), way);
  const vertex = scalp.flatMap(({ corners }) => corners).reduce((best, k) => (reach(k) > reach(best) ? k : best));
  const axis = unit(add([0, 0, 0.15], [0, normals[vertex][1], normals[vertex][2]]));
  return { vertex, axis, at: add(vertices[vertex], axis, 0.018) };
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
  for (let column = 0; column < CARDS - 1; column++) {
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
  // single hairs, each thick at its root and pointed at its tip
  const SINGLE = 14;
  for (let hair = 0; hair < SINGLE; hair++) {
    const from = (CARDS - 1 + (hair + 0.3 + random() * 0.4) / SINGLE) * columnWidth;
    const end = HEIGHT * (0.6 + random() * 0.38);
    const to = from + (random() - 0.5) * 16;
    const wide = 2.2 + random() * 1.4;
    context.fillStyle = shade(0.6 + random() * 0.5);
    context.beginPath();
    context.moveTo(from - wide, 0);
    context.lineTo(from + wide, 0);
    context.quadraticCurveTo((from + to) / 2 + wide + 3, end * 0.6, to, end);
    context.quadraticCurveTo((from + to) / 2 - wide + 3, end * 0.6, from - wide, 0);
    context.fill();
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
    roughness: 0.6,
    hair: true,
  };
  made.set(name, material);
  return material;
};
