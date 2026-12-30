// Teeth, gums and a tongue. MakeHuman's base mesh has helper vertices for them that follow every slider and the bones of
// jaw and tongue; the shapes here are the plugin's own, made once on the unshaped body and hung on those helpers.
// Pure: the tests run it in node.

type Vec = [number, number, number];
export interface MouthMesh {
  vertices: Vec[];
  faces: number[][];
  /** per vertex: the base vertices (MakeHuman numbers) it hangs on; their shares add up to 1, some may be below 0 */
  hangs: [number, number][][];
}
interface Shape {
  points: Vec[];
  faces: number[][];
}
interface Row {
  gum: number[];
  edge: number[];
  /** all its helper vertices, first and last */
  range: [number, number];
  /** widths of the teeth from the middle to the back, mm */
  widths: number[];
  /** the bite, mm at the front teeth and less to the back: the edge longer, the whole row further back */
  bite: { longer: number; back: number };
}

/** the helpers along the left half of each row of teeth, from the middle to the back: above the teeth and at their edge */
const UPPER: Row = {
  gum: [15061, 15060, 15062, 15063, 15064, 15065, 15066, 15067, 15068],
  edge: [15069, 15086, 15071, 15070, 15085, 15078, 15077, 15076, 15080],
  range: [15060, 15127],
  widths: [8.6, 6.8, 7.8, 7.1, 6.8, 10.4, 9.8, 8.8],
  bite: { longer: 3.6, back: 0 },
};
const LOWER: Row = {
  gum: [14993, 14992, 14994, 14995, 14996, 14997, 14998, 14999, 15000],
  edge: [15010, 15001, 15002, 15003, 15004, 15005, 15006, 15007, 15008],
  range: [14992, 15059],
  widths: [5.6, 6.1, 7, 7.1, 7.2, 11, 10.6, 10],
  bite: { longer: 0, back: 2.6 },
};
const TONGUE: [number, number] = [13380, 13605];
/** the tongue from its tip to its root, mm on the unshaped body: y, underside z, top z, half its width */
const TONGUE_ALONG = [
  [-137.4, 654.6, 656, 5],
  [-135.4, 653.2, 658.2, 9.5],
  [-130.5, 653.4, 660.6, 13.5],
  [-124, 654, 662.6, 15.8],
  [-116, 652, 664.4, 17],
  [-107, 646, 665.6, 17.8],
  [-97, 640, 665, 18.6],
  [-86, 635, 662.4, 20],
  [-75, 632, 656.6, 20.5],
  [-65, 634, 650.8, 17],
];
const MM = 1e-3;

const mix = (a: Vec, b: Vec, share: number): Vec => [0, 1, 2].map((axis) => a[axis] + (b[axis] - a[axis]) * share) as Vec;
const away = (point: Vec, ...ways: [Vec, number][]): Vec =>
  ways.reduce<Vec>((at, [way, far]) => [at[0] + way[0] * far, at[1] + way[1] * far, at[2] + way[2] * far], point);

/** rings of points joined to a skin, closed around; both ends closed over a middle point */
const skinOver = (rings: Vec[][], start: Vec, end: Vec): Shape => {
  const around = rings[0].length;
  const points = [...rings.flat(), start, end];
  const faces: number[][] = [];
  for (let k = 0; k < around; k++) {
    const next = (k + 1) % around;
    faces.push([points.length - 2, next, k]);
    for (let ring = 0; ring + 1 < rings.length; ring++) {
      const [a, b] = [ring * around, (ring + 1) * around];
      faces.push([a + k, a + next, b + next], [a + k, b + next, b + k]);
    }
    const last = (rings.length - 1) * around;
    faces.push([last + k, last + next, points.length - 1]);
  }
  return { points, faces };
};

/** faces outwards, whichever way the rings ran */
const outwards = ({ points, faces }: Shape): Shape => {
  let volume = 0;
  for (const [a, b, c] of faces) {
    const [p, q, r] = [points[a], points[b], points[c]];
    volume += p[0] * (q[1] * r[2] - q[2] * r[1]) + p[1] * (q[2] * r[0] - q[0] * r[2]) + p[2] * (q[0] * r[1] - q[1] * r[0]);
  }
  return { points, faces: volume < 0 ? faces.map(([a, b, c]) => [a, c, b]) : faces };
};

const joined = (shapes: Shape[]): Shape => {
  const all: Shape = { points: [], faces: [] };
  for (const { points, faces } of shapes) {
    const from = all.points.length;
    all.points.push(...points);
    all.faces.push(...faces.map((face) => face.map((corner) => corner + from)));
  }
  return all;
};
const mirrored = ({ points, faces }: Shape): Shape => ({
  points: points.map(([x, y, z]) => [-x, y, z]),
  faces: faces.map(([a, b, c]) => [a, c, b]),
});

/** half a row of teeth as a curve: gum, edge and the way outwards at a length along its edge */
const archOf = (row: Row, at: (index: number) => Vec) => {
  const fade = (index: number) => Math.max(0, 1 - index / 6) * MM;
  const back = (point: Vec, index: number): Vec => [point[0], point[1] + row.bite.back * fade(index), point[2]];
  const gum = row.gum.map(at).map(back);
  const edge = row.edge.map(at).map((point, index) => {
    const [x, y, z] = back(point, index);
    return [x, y, z + Math.sign(z - gum[index][2]) * row.bite.longer * fade(index)] as Vec;
  });
  const lengths = [0];
  for (let k = 1; k < edge.length; k++) {
    lengths.push(lengths[k - 1] + Math.hypot(edge[k][0] - edge[k - 1][0], edge[k][1] - edge[k - 1][1]));
  }
  const total = lengths[lengths.length - 1];
  // smooth through the nine points; mirrored before the first
  const through = (line: Vec[], length: number): Vec => {
    let k = 0;
    while (k < lengths.length - 2 && lengths[k + 1] < length) {
      k++;
    }
    const t = (length - lengths[k]) / (lengths[k + 1] - lengths[k]);
    const [before, a, b, after] = [
      k ? line[k - 1] : ([-line[1][0], line[1][1], line[1][2]] as Vec),
      line[k],
      line[k + 1],
      line[Math.min(k + 2, line.length - 1)],
    ];
    return [0, 1, 2].map(
      (axis) =>
        a[axis] +
        0.5 *
          t *
          (b[axis] -
            before[axis] +
            t * (2 * before[axis] - 5 * a[axis] + 4 * b[axis] - after[axis] + t * (3 * (a[axis] - b[axis]) + after[axis] - before[axis]))),
    ) as Vec;
  };
  return {
    total,
    along: (length: number) => {
      const [a, b] = [through(edge, Math.max(0, length - 0.5 * MM)), through(edge, Math.min(total, length + 0.5 * MM))];
      const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const side: Vec = [(b[0] - a[0]) / long, (b[1] - a[1]) / long, 0];
      return { gum: through(gum, length), edge: through(edge, length), side, out: [side[1], -side[0], 0] as Vec };
    },
  };
};

/** how much of the way from the edge to the gum's far side is tooth */
const CROWN = 0.5;

const teethOf = (row: Row, at: (index: number) => Vec): { teeth: Shape; gums: Shape } => {
  const arch = archOf(row, at);
  const whole = row.widths.reduce((sum, width) => sum + width, 0);
  const teeth: Shape[] = [];
  const profiles: Vec[][] = [];
  const depthAt = (number: number) => (number < 2 ? 5.4 : number < 3 ? 6.4 : number < 5 ? 7.4 : 8.6) * MM;
  let from = 0;
  row.widths.forEach((given, number) => {
    const width = (given / whole) * arch.total;
    const place = arch.along(from + width / 2);
    const front = number < 3;
    const depth = depthAt(number);
    const neck = mix(place.edge, place.gum, CROWN);
    // from inside the gum to the edge: height, share of the width, share of the depth
    const rings = [
      [-0.12, 0.74, 0.8],
      [0.2, 0.9, 1],
      [0.62, 0.98, front ? 0.72 : 0.98],
      [front ? 0.94 : 0.9, front ? 0.92 : 0.86, front ? 0.34 : 0.8],
    ].map(([height, wide, deep]) => {
      // its outer face stays where the edge is, bulging a little
      const bulge = 0.5 * MM * Math.sin(Math.PI * Math.min(1, Math.max(0, height)));
      const middle = away(mix(neck, place.edge, height), [place.out, bulge - (depth * deep) / 2]);
      return Array.from({ length: 12 }, (_, k) => {
        const angle = (k / 12) * Math.PI * 2;
        // a rounded box, not an oval
        const round = (value: number) => Math.sign(value) * Math.abs(value) ** 0.6;
        return away(
          middle,
          [place.side, (round(Math.cos(angle)) * wide * width * 0.97) / 2],
          [place.out, (round(Math.sin(angle)) * depth * deep) / 2],
        );
      });
    });
    const middleOf = (ring: Vec[]): Vec => [0, 1, 2].map((axis) => ring.reduce((sum, point) => sum + point[axis], 0) / 12) as Vec;
    // cutting teeth end straight, canines in a point, molars in a hollow
    const top = middleOf(rings[3]);
    const up = Math.sign(place.edge[2] - neck[2]);
    top[2] += up * MM * (number < 2 ? 0.5 : number < 3 ? 1.1 : -0.4);
    teeth.push(outwards(skinOver(rings, middleOf(rings[0]), top)));
    // the gum, reaching down between two teeth
    for (const share of number ? [0.25, 0.5, 0.75, 1] : [0, 0.25, 0.5, 0.75, 1]) {
      const here = arch.along(Math.min(arch.total, from + width * share));
      const reach = CROWN - 0.13 * (2 * share - 1) ** 2;
      const line = mix(here.edge, here.gum, reach);
      const high = mix(here.edge, here.gum, 0.96);
      profiles.push([
        away(high, [here.out, -0.6 * MM]),
        away(mix(line, high, 0.4), [here.out, 0.3 * MM]),
        away(line, [here.out, -0.5 * MM]),
        away(line, [here.out, -depth + 0.4 * MM]),
        away(mix(line, high, 0.4), [here.out, -depth - 1 * MM]),
        away(high, [here.out, -depth - 1.6 * MM]),
      ]);
    }
    from += width;
  });
  const half = joined(teeth);
  // one gum from the last tooth on one side to the last on the other
  const around = [...profiles.slice(1).reverse(), ...profiles.map((profile) => profile.map(([x, y, z]): Vec => [-x, y, z]))];
  const middle = (ring: Vec[]) => mix(ring[1], ring[4], 0.5);
  return {
    teeth: joined([half, mirrored(half)]),
    gums: outwards(skinOver(around, middle(around[0]), middle(around[around.length - 1]))),
  };
};

const tongueShape = (): Shape => {
  const ROUND = 20;
  const STEPS = 3;
  const rings: Vec[][] = [];
  for (let step = 0; step <= (TONGUE_ALONG.length - 1) * STEPS; step++) {
    const k = Math.min(Math.floor(step / STEPS), TONGUE_ALONG.length - 2);
    const t = step / STEPS - k;
    const row = (index: number) => TONGUE_ALONG[Math.min(TONGUE_ALONG.length - 1, Math.max(0, index))];
    const [y, under, over, half] = row(k).map((a, column) => {
      const [before, b, after] = [row(k - 1)[column], row(k + 1)[column], row(k + 2)[column]];
      return a + 0.5 * t * (b - before + t * (2 * before - 5 * a + 4 * b - after + t * (3 * (a - b) + after - before)));
    });
    // its sides sit high, its underside is narrow
    const middle = under + (over - under) * 0.6;
    rings.push(
      Array.from({ length: ROUND }, (_, corner): Vec => {
        const angle = (corner / ROUND) * Math.PI * 2;
        const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
        // the furrow along its middle
        const furrow = sin > 0 ? 1.1 * Math.exp(-((cos / 0.22) ** 2)) * Math.min(1, half / 14) : 0;
        const z = middle + sin * (sin > 0 ? over - middle : middle - under) - furrow;
        return [cos * half * MM, y * MM, z * MM];
      }),
    );
  }
  const [tip, root] = [TONGUE_ALONG[0], TONGUE_ALONG[TONGUE_ALONG.length - 1]];
  const end = ([y, under, over]: number[], by: number): Vec => [0, (y + by) * MM, ((under + over) / 2) * MM];
  return outwards(skinOver(rings, end(tip, -0.8), end(root, 1.5)));
};

/** solves a 4 × 4 system (Gauss, with pivots) */
const solve = (matrix: number[][], right: number[]) => {
  const rows = matrix.map((row, k) => [...row, right[k]]);
  for (let k = 0; k < 4; k++) {
    const best = rows.reduce((top, row, index) => (index >= k && Math.abs(row[k]) > Math.abs(rows[top][k]) ? index : top), k);
    [rows[k], rows[best]] = [rows[best], rows[k]];
    for (let other = 0; other < 4; other++) {
      if (other !== k) {
        const factor = rows[other][k] / rows[k][k];
        rows[other] = rows[other].map((value, column) => value - factor * rows[k][column]);
      }
    }
  }
  return rows.map((row, k) => row[4] / row[k]);
};

/**
 * A shape hung on helper vertices by moving least squares: each point is a sum of the helpers near it that gives the
 * point itself, so whatever turns, scales or stretches the helpers does the same to the shape, without steps
 */
const hangOn = (points: Vec[], [first, last]: [number, number], at: (index: number) => Vec) => {
  const helpers = Array.from({ length: last - first + 1 }, (_, k) => ({ index: first + k, place: at(first + k) }));
  return points.map((point): [number, number][] => {
    const near = helpers
      .map(({ index, place }) => ({
        index,
        // in units of a centimetre, from the point: well scaled for the equations
        way: [0, 1, 2].map((axis) => (place[axis] - point[axis]) * 100) as Vec,
      }))
      .map((helper) => ({ ...helper, far: Math.hypot(...helper.way) }))
      .sort((a, b) => a.far - b.far)
      .slice(0, 40);
    const reach = near[near.length - 1].far;
    const rows = near.map(({ way, far }) => ({ terms: [1, ...way], pull: Math.max(0, 1 - (far / reach) ** 2) ** 2 + 1e-4 }));
    const matrix = [0, 1, 2, 3].map((a) =>
      [0, 1, 2, 3].map((b) => rows.reduce((sum, { terms, pull }) => sum + pull * terms[a] * terms[b], 0)),
    );
    const found = solve(matrix, [1, 0, 0, 0]);
    return near.map(({ index }, k) => [index, rows[k].pull * rows[k].terms.reduce((sum, term, column) => sum + term * found[column], 0)]);
  });
};

/** teeth, gums and tongue on the unshaped body: `at` gives its base vertices (MakeHuman numbers) in metres */
export const makeMouth = (at: (index: number) => Vec) => {
  const [upper, lower] = [UPPER, LOWER].map((row) => ({ ...teethOf(row, at), range: row.range }));
  const tongue = tongueShape();
  const hung = (parts: [Shape, [number, number]][]): MouthMesh => {
    const { points, faces } = joined(parts.map(([shape]) => shape));
    return { vertices: points, faces, hangs: parts.flatMap(([shape, range]) => hangOn(shape.points, range, at)) };
  };
  return {
    teeth: hung([
      [upper.teeth, upper.range],
      [lower.teeth, lower.range],
    ]),
    gums: hung([
      [upper.gums, upper.range],
      [lower.gums, lower.range],
    ]),
    tongue: hung([[tongue, TONGUE]]),
  };
};

/** a mesh of the mouth on a shaped body */
export const placeMouth = ({ hangs }: MouthMesh, positionOf: (index: number) => Vec | undefined): Vec[] =>
  hangs.map((shares) => shares.reduce<Vec>((point, [index, share]) => away(point, [positionOf(index)!, share]), [0, 0, 0]));

/** the bone weights of a vertex come from the helpers that pull it, not from those that push */
export const mouthRefs =
  ({ hangs }: MouthMesh) =>
  (index: number): [number, number][] => {
    const pulling = hangs[index].filter(([, share]) => share > 0);
    const all = pulling.reduce((sum, [, share]) => sum + share, 0);
    return pulling.map(([helper, share]) => [helper, share / all]);
  };
