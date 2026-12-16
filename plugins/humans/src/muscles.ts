// The big skeletal muscles as data and as a layer under the skin: each has strands from its origin to its insertion, laid
// through points beside the bones. A point says how far it is on the way from the bone to the skin, so the muscles follow
// every body shape. Schematic: the courses are simplified, and there are no forces or cross-sections (they need a source).
// Pure numbers – the tests run them in node.
import type { Region } from './anatomy';

type Vec3 = [number, number, number];

/** beside a bone ("*" for its side): how far along it, which way (outward, forward, up), how far towards the skin (0…1) */
type StrandPoint = [bone: string, along: number, way: Vec3, depth: number];

interface Strand {
  /** half its thickness in cm, for a body of 1.7 m */
  size: number;
  points: StrandPoint[];
}

export interface Muscle {
  /** Latin name (Terminologia Anatomica) */
  ta: string;
  english: string;
  region: Region | 'neck';
  strands: Strand[];
}

// i18n-ignore-start – anatomical names (Latin and English) are data, not texts of the interface
const strand = (size: number, ...points: StrandPoint[]): Strand => ({ size, points });
const muscle = (ta: string, english: string, region: Muscle['region'], ...strands: Strand[]): Muscle => ({
  ta: `Musculus ${ta}`,
  english,
  region,
  strands,
});

const FRONT: Vec3 = [0, 1, 0];
const BACK: Vec3 = [0, -1, 0];
const OUT: Vec3 = [1, 0, 0];
const IN: Vec3 = [-1, 0, 0];
// the arms hang slanted at rest: across them, away from the body and towards it
const OUTER: Vec3 = [0.76, 0, 0.64];
const INNER: Vec3 = [-0.76, 0, -0.64];
// the palm looks down and inward at rest
const PALM: Vec3 = [-0.5, -0.2, -0.8];
const HAND_BACK: Vec3 = [0.5, 0.2, 0.8];

/** the muscles of one side – every one of them is there twice */
export const MUSCLES: Muscle[] = [
  // head and neck
  muscle('temporalis', 'temporal muscle', 'skull', strand(1.2, ['head', 0.7, OUT, 0.85], ['jaw', 0.1, OUT, 0.8])),
  muscle('masseter', 'masseter', 'skull', strand(1.1, ['head', 0.15, [1, 0.9, 0], 0.8], ['jaw', 0.4, [1, -0.3, 0], 0.8])),
  muscle(
    'sternocleidomastoideus',
    'sternocleidomastoid',
    'neck',
    strand(1.1, ['clavicle*', 0, FRONT, 0.6], ['neck02', 0.5, [1, 0.5, 0], 0.8], ['head', 0.05, [1, -0.4, 0], 0.85]),
  ),
  // trunk
  muscle(
    'trapezius',
    'trapezius',
    'spine',
    strand(1.3, ['head', 0.1, [0.3, -1, 0], 0.85], ['neck01', 0.5, [0.7, -0.7, 0], 0.8], ['clavicle*', 1, [0, -0.3, 1], 0.6]),
    strand(1.6, ['spine01', 0.8, [0.15, -1, 0], 0.85], ['shoulder01*', 0.5, [0, -1, 0.3], 0.8]),
    strand(1.5, ['spine03', 0.8, [0.1, -1, 0], 0.88], ['spine02', 0.7, [0.4, -1, 0], 0.88], ['shoulder01*', 0.2, [-0.3, -1, 0], 0.8]),
  ),
  muscle(
    'latissimus dorsi',
    'latissimus dorsi',
    'spine',
    strand(1.8, ['spine04', 0.5, [0.2, -1, 0], 0.85], ['spine02', 0.1, [1, -0.8, 0], 0.88], ['upperarm01*', 0.9, INNER, 0.5]),
    strand(1.7, ['spine03', 0.6, [0.2, -1, 0], 0.85], ['spine02', 0.4, [1, -0.9, 0], 0.88], ['upperarm01*', 0.8, INNER, 0.5]),
    strand(1.5, ['spine02', 0.5, [0.2, -1, 0], 0.85], ['spine02', 0.7, [1, -1, 0], 0.85], ['upperarm01*', 0.7, INNER, 0.5]),
  ),
  muscle(
    'erector spinae',
    'erector spinae',
    'spine',
    strand(
      1.8,
      ['spine05', 0, [0.25, -1, 0], 0.6],
      ['spine03', 0.5, [0.25, -1, 0], 0.7],
      ['spine01', 0.5, [0.2, -1, 0], 0.65],
      ['neck01', 0.5, [0.2, -1, 0], 0.6],
    ),
  ),
  muscle(
    'pectoralis major',
    'pectoralis major',
    'thorax',
    strand(1.4, ['clavicle*', 0.5, [0, 1, -0.2], 0.7], ['upperarm01*', 0.9, [-0.3, 1, 0], 0.7]),
    strand(1.7, ['spine01', 0.3, [0.12, 1, 0], 0.88], ['clavicle*', 0.9, [0, 1, -0.6], 0.8], ['upperarm01*', 0.9, [-0.4, 1, -0.2], 0.65]),
    strand(1.6, ['spine02', 0.6, [0.25, 1, 0], 0.88], ['spine01', 0.2, [0.9, 1, 0], 0.85], ['upperarm01*', 0.8, [-0.6, 1, -0.4], 0.6]),
  ),
  muscle(
    'serratus anterior',
    'serratus anterior',
    'thorax',
    strand(1.3, ['spine02', 0.3, [1, 0.5, 0], 0.88], ['shoulder01*', 0.2, [0, -1, -0.5], 0.5]),
  ),
  muscle(
    'rectus abdominis',
    'rectus abdominis',
    'thorax',
    strand(1.6, ['spine02', 0.5, [0.2, 1, 0], 0.88], ['spine03', 0.5, [0.2, 1, 0], 0.88], ['spine05', 0, [0.1, 1, -0.4], 0.85]),
  ),
  muscle(
    'obliquus externus abdominis',
    'external oblique',
    'thorax',
    strand(1.5, ['spine02', 0.2, [1, 0.3, 0], 0.88], ['spine03', 0.2, [1, 0.7, 0], 0.88], ['spine05', 0.5, [0.6, 1, 0], 0.88]),
  ),
  // shoulder
  muscle(
    'deltoideus',
    'deltoid',
    'shoulder',
    strand(1.6, ['clavicle*', 0.9, [0, 1, 0.5], 0.6], ['upperarm01*', 0.5, [0.5, 1, 0.5], 0.7], ['upperarm02*', 0.35, OUTER, 0.55]),
    strand(1.7, ['shoulder01*', 0.6, [0.3, 0, 1], 0.6], ['upperarm01*', 0.5, OUTER, 0.7], ['upperarm02*', 0.35, OUTER, 0.6]),
    strand(1.6, ['shoulder01*', 0.4, [0, -1, 0.5], 0.7], ['upperarm01*', 0.5, [0.5, -1, 0.5], 0.7], ['upperarm02*', 0.35, OUTER, 0.5]),
  ),
  muscle('supraspinatus', 'supraspinatus', 'shoulder', strand(1, ['shoulder01*', 0, [0, -0.7, 1], 0.5], ['upperarm01*', 0.1, OUTER, 0.4])),
  muscle(
    'infraspinatus',
    'infraspinatus',
    'shoulder',
    strand(1.4, ['shoulder01*', 0, [-0.2, -1, -0.5], 0.75], ['upperarm01*', 0.2, BACK, 0.5]),
  ),
  muscle(
    'teres major',
    'teres major',
    'shoulder',
    strand(1.2, ['shoulder01*', 0.1, [0.1, -1, -1], 0.75], ['upperarm01*', 0.9, INNER, 0.4]),
  ),
  // upper arm
  muscle(
    'biceps brachii',
    'biceps',
    'arm',
    strand(1.6, ['shoulder01*', 1, FRONT, 0.4], ['upperarm02*', 0.4, [0.2, 1, 0.2], 0.55], ['lowerarm01*', 0.2, [-0.3, 0.5, 0.3], 0.4]),
    strand(1.6, ['shoulder01*', 0.8, FRONT, 0.4], ['upperarm02*', 0.4, [-0.4, 1, -0.4], 0.55], ['lowerarm01*', 0.2, [-0.4, 0.4, 0.2], 0.4]),
  ),
  muscle('coracobrachialis', 'coracobrachialis', 'arm', strand(0.9, ['shoulder01*', 0.8, FRONT, 0.35], ['upperarm02*', 0.3, INNER, 0.4])),
  muscle('brachialis', 'brachialis', 'arm', strand(1.3, ['upperarm02*', 0.3, FRONT, 0.3], ['lowerarm01*', 0.1, [-0.3, 0.5, 0.2], 0.3])),
  muscle(
    'triceps brachii',
    'triceps',
    'arm',
    strand(1.6, ['shoulder01*', 0.9, [0, -1, -0.4], 0.4], ['upperarm02*', 0.35, [-0.5, -1, -0.4], 0.6], ['lowerarm01*', 0, BACK, 0.6]),
    strand(1.5, ['upperarm01*', 0.6, [0.4, -1, 0.3], 0.4], ['upperarm02*', 0.4, [0.5, -1, 0.4], 0.6], ['lowerarm01*', 0, BACK, 0.65]),
    strand(1.2, ['upperarm02*', 0.2, BACK, 0.35], ['lowerarm01*', 0, BACK, 0.55]),
  ),
  // forearm
  muscle(
    'brachioradialis',
    'brachioradialis',
    'arm',
    strand(1.1, ['upperarm02*', 0.8, OUTER, 0.5], ['lowerarm01*', 0.6, [0.3, 0.4, 0.9], 0.65], ['wrist*', 0, [0, 0.8, 0.3], 0.6]),
  ),
  muscle('pronator teres', 'pronator teres', 'arm', strand(0.9, ['upperarm02*', 1, INNER, 0.6], ['lowerarm01*', 1, [0, 0.5, 0.5], 0.5])),
  muscle(
    'flexor carpi radialis',
    'flexor carpi radialis',
    'arm',
    strand(0.9, ['upperarm02*', 1, INNER, 0.6], ['lowerarm01*', 0.7, [-0.7, 0.2, -0.2], 0.65], ['wrist*', 0.5, PALM, 0.6]),
  ),
  muscle(
    'flexor digitorum superficialis',
    'superficial finger flexor',
    'arm',
    strand(1.1, ['upperarm02*', 1, INNER, 0.5], ['lowerarm01*', 0.8, PALM, 0.5], ['wrist*', 0, PALM, 0.5], ['metacarpal2*', 1, PALM, 0.6]),
  ),
  muscle(
    'flexor carpi ulnaris',
    'flexor carpi ulnaris',
    'arm',
    strand(0.9, ['upperarm02*', 1, INNER, 0.7], ['lowerarm01*', 0.7, [-0.3, -0.7, -0.6], 0.65], ['wrist*', 0.3, [-0.3, -0.7, -0.6], 0.6]),
  ),
  muscle(
    'extensor carpi radialis longus',
    'long radial wrist extensor',
    'arm',
    strand(0.9, ['upperarm02*', 0.9, OUTER, 0.6], ['lowerarm01*', 0.6, [0.7, 0.2, 0.7], 0.65], ['wrist*', 0.5, HAND_BACK, 0.6]),
  ),
  muscle(
    'extensor digitorum',
    'finger extensor',
    'arm',
    strand(
      1,
      ['upperarm02*', 1, OUTER, 0.6],
      ['lowerarm01*', 0.8, [0.8, 0, 0.5], 0.6],
      ['wrist*', 0, HAND_BACK, 0.6],
      ['metacarpal2*', 1, HAND_BACK, 0.6],
    ),
  ),
  muscle(
    'extensor carpi ulnaris',
    'extensor carpi ulnaris',
    'arm',
    strand(0.9, ['upperarm02*', 1, OUTER, 0.5], ['lowerarm01*', 0.7, [0.8, -0.6, 0], 0.65], ['wrist*', 0.3, [0.8, -0.5, 0], 0.6]),
  ),
  // hip
  muscle(
    'iliopsoas',
    'iliopsoas',
    'pelvis',
    strand(1.6, ['spine04', 0.5, [1, 0.4, 0], 0.3], ['upperleg01*', 0.2, [-0.4, 1, 0], 0.45], ['upperleg01*', 1, IN, 0.2]),
  ),
  muscle(
    'gluteus maximus',
    'gluteus maximus',
    'pelvis',
    strand(2.6, ['spine05', 0.2, [0.4, -1, 0], 0.7], ['upperleg01*', 0.1, [-0.2, -1, 0], 0.7], ['upperleg02*', 0.15, [1, -0.6, 0], 0.5]),
    strand(2.4, ['root', 0.2, [0.4, -1, -0.2], 0.6], ['upperleg01*', 0.6, [-0.3, -1, 0], 0.7], ['upperleg02*', 0.25, [0.7, -0.8, 0], 0.4]),
  ),
  muscle('gluteus medius', 'gluteus medius', 'pelvis', strand(2, ['pelvis*', 0.8, [0.5, -0.3, 1], 0.6], ['upperleg01*', 0.3, OUT, 0.6])),
  muscle(
    'tensor fasciae latae',
    'tensor fasciae latae',
    'pelvis',
    strand(1.3, ['pelvis*', 0.9, [0.6, 1, 0.5], 0.75], ['upperleg02*', 0.15, [1, 0.5, 0], 0.8], ['lowerleg01*', 0, OUT, 0.8]),
  ),
  // thigh
  muscle(
    'sartorius',
    'sartorius',
    'leg',
    strand(
      1,
      ['pelvis*', 0.9, [0.3, 1, 0.3], 0.8],
      ['upperleg02*', 0.3, [-0.3, 1, 0], 0.85],
      ['upperleg02*', 0.75, IN, 0.85],
      ['lowerleg01*', 0.15, [-1, 0.4, 0], 0.7],
    ),
  ),
  muscle(
    'rectus femoris',
    'rectus femoris',
    'leg',
    strand(
      1.9,
      ['upperleg01*', 0, FRONT, 0.5],
      ['upperleg02*', 0.4, FRONT, 0.68],
      ['upperleg02*', 0.9, FRONT, 0.6],
      ['lowerleg01*', 0.15, FRONT, 0.7],
    ),
  ),
  muscle(
    'vastus lateralis',
    'vastus lateralis',
    'leg',
    strand(2, ['upperleg02*', 0, OUT, 0.5], ['upperleg02*', 0.5, [1, 0.5, 0], 0.65], ['upperleg02*', 0.95, [0.6, 1, 0], 0.6]),
  ),
  muscle(
    'vastus medialis',
    'vastus medialis',
    'leg',
    strand(
      1.8,
      ['upperleg02*', 0.2, [-0.5, 1, 0], 0.4],
      ['upperleg02*', 0.75, [-0.8, 0.7, 0], 0.65],
      ['upperleg02*', 0.97, [-0.5, 1, 0], 0.6],
    ),
  ),
  muscle(
    'vastus intermedius',
    'vastus intermedius',
    'leg',
    strand(1.4, ['upperleg02*', 0.15, FRONT, 0.3], ['upperleg02*', 0.95, FRONT, 0.4]),
  ),
  muscle(
    'adductor longus',
    'adductor longus',
    'leg',
    strand(1.5, ['pelvis*', 0.25, [0, 1, -1], 0.6], ['upperleg02*', 0.4, [-1, 0.3, 0], 0.4]),
  ),
  muscle(
    'adductor magnus',
    'adductor magnus',
    'leg',
    strand(2.1, ['pelvis*', 0.35, [0, -0.5, -1], 0.6], ['upperleg02*', 0.35, [-1, -0.4, 0], 0.5], ['upperleg02*', 0.9, IN, 0.4]),
  ),
  muscle(
    'gracilis',
    'gracilis',
    'leg',
    strand(0.9, ['pelvis*', 0.2, [0, 0.3, -1], 0.7], ['upperleg02*', 0.4, IN, 0.85], ['lowerleg01*', 0.15, [-1, 0, 0], 0.75]),
  ),
  muscle(
    'biceps femoris',
    'biceps femoris',
    'leg',
    strand(1.7, ['upperleg01*', 1, [-0.3, -1, 0], 0.5], ['upperleg02*', 0.5, [0.4, -1, 0], 0.65], ['lowerleg01*', 0.1, [1, -0.5, 0], 0.7]),
  ),
  muscle(
    'semitendinosus',
    'semitendinosus',
    'leg',
    strand(
      1.3,
      ['upperleg01*', 1, [-0.4, -1, 0], 0.5],
      ['upperleg02*', 0.5, [-0.3, -1, 0], 0.72],
      ['lowerleg01*', 0.15, [-1, -0.3, 0], 0.7],
    ),
  ),
  muscle(
    'semimembranosus',
    'semimembranosus',
    'leg',
    strand(
      1.5,
      ['upperleg01*', 1, [-0.4, -1, 0], 0.4],
      ['upperleg02*', 0.6, [-0.7, -1, 0], 0.55],
      ['lowerleg01*', 0.05, [-1, -0.6, 0], 0.6],
    ),
  ),
  // lower leg
  muscle(
    'gastrocnemius',
    'gastrocnemius',
    'leg',
    strand(
      1.8,
      ['upperleg02*', 0.95, [-0.5, -1, 0], 0.5],
      ['lowerleg01*', 0.55, [-0.5, -1, 0], 0.65],
      ['lowerleg02*', 0.4, BACK, 0.7],
      ['foot*', 0, BACK, 0.75],
    ),
    strand(
      1.7,
      ['upperleg02*', 0.95, [0.5, -1, 0], 0.5],
      ['lowerleg01*', 0.5, [0.5, -1, 0], 0.65],
      ['lowerleg02*', 0.4, BACK, 0.7],
      ['foot*', 0, BACK, 0.75],
    ),
  ),
  muscle(
    'soleus',
    'soleus',
    'leg',
    strand(1.8, ['lowerleg01*', 0.25, BACK, 0.3], ['lowerleg01*', 0.95, BACK, 0.5], ['foot*', 0, BACK, 0.65]),
  ),
  muscle(
    'tibialis anterior',
    'tibialis anterior',
    'leg',
    strand(
      1.1,
      ['lowerleg01*', 0.2, [0.5, 1, 0], 0.6],
      ['lowerleg01*', 0.8, [0.4, 1, 0], 0.65],
      ['lowerleg02*', 0.9, FRONT, 0.6],
      ['foot*', 0.7, IN, 0.6],
    ),
  ),
  muscle(
    'extensor digitorum longus',
    'long toe extensor',
    'leg',
    strand(
      0.8,
      ['lowerleg01*', 0.2, [1, 0.8, 0], 0.6],
      ['lowerleg02*', 0.2, [1, 1, 0], 0.65],
      ['lowerleg02*', 0.95, [0.4, 1, 0], 0.6],
      ['toe3-1*', 0, [0, 0, 1], 0.6],
    ),
  ),
  muscle(
    'fibularis longus',
    'long fibular muscle',
    'leg',
    strand(
      0.9,
      ['lowerleg01*', 0.15, [1, 0.1, 0], 0.65],
      ['lowerleg01*', 0.9, OUT, 0.7],
      ['lowerleg02*', 0.95, [1, -0.6, 0], 0.65],
      ['foot*', 0.5, [1, 0, -0.5], 0.6],
    ),
  ),
  muscle(
    'tibialis posterior',
    'tibialis posterior',
    'leg',
    strand(1, ['lowerleg01*', 0.4, BACK, 0.15], ['lowerleg02*', 0.95, [-1, -0.5, 0], 0.6], ['foot*', 0.6, [-1, 0, -0.4], 0.6]),
  ),
];
// i18n-ignore-end

/** the shaped body: its triangles, where its bones are at rest, how tall it is and how muscular (0…1) */
export interface MuscleBody {
  vertices: Vec3[];
  triangles: ArrayLike<number>;
  bones: Map<string, { head: Vec3; tail: Vec3 }>;
  height: number;
  strength: number;
}

/** a strand laid into a body at rest */
export interface LaidStrand {
  ta: string;
  english: string;
  side: 'L' | 'R';
  /** where its points are, and the bone each one moves with */
  line: Vec3[];
  bones: string[];
  /** its middle line and how thick it is there */
  middles: Vec3[];
  radii: number[];
}

const RING = 6;
const STEPS = 3;

/** the bones a strand's ring hangs on: those of the two points it lies between */
export const boneShares = (bones: string[], ring: number): [string, number][] => {
  const k = Math.min(Math.floor(ring / STEPS), bones.length - 2);
  const u = ring / STEPS - k;
  if (bones[k] === bones[k + 1]) {
    return [[bones[k], 1]];
  }
  const shares: [string, number][] = [
    [bones[k], 1 - u],
    [bones[k + 1], u],
  ];
  return shares.filter(([, weight]) => weight > 0);
};

const minus = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const along = (a: Vec3, b: Vec3, by: number): Vec3 => [a[0] + b[0] * by, a[1] + b[1] * by, a[2] + b[2] * by];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => along([0, 0, 0], a, 1 / (Math.hypot(...a) || 1));

/** how far it is to the skin from a point in a direction – the nearest hit, or the outermost; 0 when there is none */
type SkinDistance = (from: Vec3, way: Vec3, outermost?: boolean) => number;

/** slices of the body this high (m) hold its triangles: a ray looks only into those it crosses */
const SLICE = 0.04;
/** no skin is further than this from a bone (m) */
const REACH = 0.5;

/** rays against the body's skin (Möller–Trumbore) – laid out flat and by height, as there are about a thousand rays */
export const skinOfBody = (body: Pick<MuscleBody, 'vertices' | 'triangles'>): SkinDistance => {
  const count = body.triangles.length / 3;
  const flat = new Float64Array(count * 9);
  const slices = new Map<number, number[]>();
  for (let k = 0; k < count; k++) {
    const a = body.vertices[body.triangles[k * 3]];
    flat.set(a, k * 9);
    flat.set(minus(body.vertices[body.triangles[k * 3 + 1]], a), k * 9 + 3);
    flat.set(minus(body.vertices[body.triangles[k * 3 + 2]], a), k * 9 + 6);
    const heights = [0, 1, 2].map((corner) => body.vertices[body.triangles[k * 3 + corner]][2]);
    for (let slice = Math.floor(Math.min(...heights) / SLICE); slice <= Math.floor(Math.max(...heights) / SLICE); slice++) {
      (slices.get(slice) ?? slices.set(slice, []).get(slice)!).push(k * 9);
    }
  }
  return ([ox, oy, oz], [dx, dy, dz], outermost = false) => {
    let best = 0;
    const [low, high] = [Math.min(oz, oz + dz * REACH), Math.max(oz, oz + dz * REACH)];
    for (let slice = Math.floor(low / SLICE); slice <= Math.floor(high / SLICE); slice++) {
      // single numbers instead of destructured triples: this runs millions of times
      for (const k of slices.get(slice) ?? []) {
        const bx = flat[k + 3];
        const by = flat[k + 4];
        const bz = flat[k + 5];
        const cx = flat[k + 6];
        const cy = flat[k + 7];
        const cz = flat[k + 8];
        const px = dy * cz - dz * cy;
        const py = dz * cx - dx * cz;
        const pz = dx * cy - dy * cx;
        const inverse = 1 / (bx * px + by * py + bz * pz);
        const sx = ox - flat[k];
        const sy = oy - flat[k + 1];
        const sz = oz - flat[k + 2];
        const u = (sx * px + sy * py + sz * pz) * inverse;
        if (!(u >= 0 && u <= 1)) {
          continue;
        }
        const qx = sy * bz - sz * by;
        const qy = sz * bx - sx * bz;
        const qz = sx * by - sy * bx;
        const v = (dx * qx + dy * qy + dz * qz) * inverse;
        const distance = (cx * qx + cy * qy + cz * qz) * inverse;
        if (v >= 0 && u + v <= 1 && distance > 1e-6 && (!best || (outermost ? distance > best : distance < best))) {
          best = distance;
        }
      }
    }
    return best;
  };
};

/** a smooth line through points (Catmull–Rom) at `at` = 0 … points − 1 */
const through = (points: Vec3[], at: number): Vec3 => {
  const k = Math.min(Math.floor(at), points.length - 2);
  const u = at - k;
  const [a, b, c, d] = [points[Math.max(k - 1, 0)], points[k], points[k + 1], points[Math.min(k + 2, points.length - 1)]];
  return [0, 1, 2].map(
    (i) =>
      0.5 * (2 * b[i] + (c[i] - a[i]) * u + (2 * a[i] - 5 * b[i] + 4 * c[i] - d[i]) * u * u + (3 * b[i] - a[i] - 3 * c[i] + d[i]) * u ** 3),
  ) as Vec3;
};

/**
 * The muscles of both sides in a shaped body at rest, as one mesh: spindles along their strands. Each vertex hangs on
 * the bones of the two points it lies between, so the muscles bend and stretch with the skeleton. With it the list:
 * each muscle's side, the bones its first strand starts and ends at, and that strand's length in metres.
 */
export const shapeMuscles = (body: MuscleBody) => {
  const vertices: Vec3[] = [];
  const faces: number[][] = [];
  const weights: [string, number][][] = [];
  const list: { ta: string; english: string; region: Muscle['region']; side: 'L' | 'R'; from: string; to: string; length: number }[] = [];
  const laid: LaidStrand[] = [];
  const toSkin = skinOfBody(body);
  const scale = (body.height / 1.7) * (0.8 + 0.4 * body.strength) * 0.01;
  for (const side of ['L', 'R'] as const) {
    for (const { ta, english, region, strands } of MUSCLES) {
      strands.forEach(({ size, points }, index) => {
        const bones = points.map(([bone]) => bone.replace('*', `.${side}`));
        const starts: Vec3[] = [];
        const line: Vec3[] = [];
        // a muscle is never thicker than the room left under the skin
        const room: number[] = [];
        points.forEach(([, at, way, depth], k) => {
          const bone = body.bones.get(bones[k])!;
          const start = along(bone.head, minus(bone.tail, bone.head), at);
          const direction = unit([side === 'L' ? way[0] : -way[0], -way[1], way[2]]);
          // the mouth is a hollow in the head: the cheek counts, not its inside
          const distance = toSkin(start, direction, bones[k] === 'head' || bones[k] === 'jaw');
          starts.push(start);
          line.push(along(start, direction, distance * depth));
          room.push(distance * (1 - depth));
        });
        const spans = line.length - 1;
        const rings = spans * STEPS;
        const middles = Array.from({ length: rings + 1 }, (_, r) => through(line, r / STEPS));
        const first = vertices.length;
        const own: LaidStrand = { ta, english, side, line, bones, middles: [], radii: [] };
        laid.push(own);
        let across: Vec3 | null = null;
        middles.forEach((middle, r) => {
          const tangent = unit(minus(middles[Math.min(r + 1, rings)], middles[Math.max(r - 1, 0)]));
          // carried on from the ring before, so the spindle does not twist
          const seed: Vec3 = across ?? (Math.abs(tangent[0]) < 0.8 ? [1, 0, 0] : [0, 1, 0]);
          across = unit(along(seed, tangent, -dot(seed, tangent)));
          const other = cross(tangent, across);
          const k = Math.min(Math.floor(r / STEPS), spans - 1);
          const u = r / STEPS - k;
          const belly = size * scale * (0.2 + 0.8 * Math.sin((Math.PI * r) / rings));
          const radius = Math.min(belly, room[k] * (1 - u) + room[k + 1] * u);
          // between its points a line may cut a hollow of the body: it is drawn in towards the bones
          if (u > 0) {
            const start = along(starts[k], minus(starts[k + 1], starts[k]), u);
            const reach = Math.hypot(...minus(middle, start));
            const outward = unit(minus(middle, start));
            const distance = toSkin(start, outward, bones[k] === 'head' && bones[k + 1] === 'jaw');
            if (distance && reach > distance - radius * 1.1) {
              middle = along(start, outward, Math.max(distance - radius * 1.1, distance * 0.5));
            }
          }
          own.middles.push(middle);
          own.radii.push(radius);
          for (let j = 0; j < RING; j++) {
            const angle = (j / RING) * 2 * Math.PI;
            vertices.push(along(along(middle, across, radius * Math.cos(angle)), other, radius * Math.sin(angle)));
            weights.push(boneShares(bones, r));
          }
        });
        for (let r = 0; r < rings; r++) {
          for (let j = 0; j < RING; j++) {
            const [a, b] = [first + r * RING + j, first + r * RING + ((j + 1) % RING)];
            faces.push([a, b, b + RING], [a, b + RING, a + RING]);
          }
        }
        for (let j = 1; j < RING - 1; j++) {
          const last = first + rings * RING;
          faces.push([first, first + j + 1, first + j], [last, last + j, last + j + 1]);
        }
        if (!index) {
          const length = middles.slice(1).reduce((sum, middle, r) => sum + Math.hypot(...minus(middle, middles[r])), 0);
          list.push({ ta, english, region, side, from: bones[0], to: bones[spans], length: Math.round(length * 1e4) / 1e4 });
        }
      });
    }
  }
  return { vertices, faces, weights, list, strands: laid };
};

/** how much wider a muscle gets than its shortening alone would make it – set by eye; more on a muscular body */
const swelling = (strength: number) => 2 + 8 * strength;

/**
 * How far a strand pushes the points around it outward when it has become twice as wide: most at its belly, fading
 * with the distance, and only points that move with its bones – an arm does not push the chest beside it.
 */
export const bulgeOf = (
  { bones, middles, radii }: Pick<LaidStrand, 'bones' | 'middles' | 'radii'>,
  points: Iterable<{ id: number; at: Vec3; weights: [string, number][] }>,
  strength: number,
) => {
  const offsets = new Map<number, Vec3>();
  const own = new Set(bones);
  const spread = 2.5 * Math.max(...radii);
  const reach = 1.75 * spread;
  const low = [0, 1, 2].map((k) => Math.min(...middles.map((middle) => middle[k])) - reach);
  const high = [0, 1, 2].map((k) => Math.max(...middles.map((middle) => middle[k])) + reach);
  for (const { id, at, weights } of points) {
    if (at[0] < low[0] || at[0] > high[0] || at[1] < low[1] || at[1] > high[1] || at[2] < low[2] || at[2] > high[2]) {
      continue;
    }
    const share = weights.reduce((sum, [bone, weight]) => sum + (own.has(bone) ? weight : 0), 0);
    let nearest = 0;
    let distance = Infinity;
    middles.forEach((middle, k) => {
      const far = Math.hypot(at[0] - middle[0], at[1] - middle[1], at[2] - middle[2]);
      if (far < distance) {
        [nearest, distance] = [k, far];
      }
    });
    if (!share || distance > reach || distance < 1e-6) {
      continue;
    }
    const belly = Math.sin((Math.PI * nearest) / (middles.length - 1));
    const push = radii[nearest] * belly * share * Math.exp(-((distance / spread) ** 2)) * swelling(strength);
    if (push > 1e-5) {
      offsets.set(id, along([0, 0, 0], minus(at, middles[nearest]), push / distance));
    }
  }
  return offsets;
};

/**
 * how much wider a strand has become (0: as at rest) with its points moved by their bones – a muscle keeps its volume,
 * so it widens with the root of its shortening; `moved` is a column-major 4 × 4 matrix per bone
 */
export const widening = ({ line, bones }: Pick<LaidStrand, 'line' | 'bones'>, moved: (bone: string) => ArrayLike<number> | undefined) => {
  const now = line.map((point, k): Vec3 => {
    const m = moved(bones[k]);
    return m ? ([0, 1, 2].map((i) => m[i] * point[0] + m[i + 4] * point[1] + m[i + 8] * point[2] + m[i + 12]) as Vec3) : point;
  });
  const length = (points: Vec3[]) => points.slice(1).reduce((sum, point, k) => sum + Math.hypot(...minus(point, points[k])), 0);
  const wider = Math.sqrt(length(line) / (length(now) || 1)) - 1;
  // the resting pose is not exactly 0 in floating point
  return Math.abs(wider) < 1e-6 ? 0 : Math.max(-0.2, Math.min(0.6, wider));
};
