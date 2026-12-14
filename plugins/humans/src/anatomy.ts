// The anatomical skeleton (B10 step 7a, part 1): the 206 bones of a grown-up by their Latin names (Terminologia
// Anatomica) with the bone of MakeHuman's skeleton each one follows, and the joints with their kind and range of
// motion (neutral-zero method) – the ranges become the limits of the skeleton's bones where its axes match the body's
// (legs, spine, neck, head, jaw). FMA ids and the bones' own meshes come with the anatomy view (7c, BodyParts3D).

export type Region = 'skull' | 'ear' | 'hyoid' | 'spine' | 'thorax' | 'shoulder' | 'arm' | 'hand' | 'pelvis' | 'leg' | 'foot';

export interface AnatomyBone {
  /** Latin, as in Terminologia Anatomica */
  ta: string;
  english: string;
  region: Region;
  side?: 'L' | 'R';
  /** the bone of MakeHuman's default skeleton it moves with */
  follows: string;
}

export type JointKind = 'ball' | 'hinge' | 'pivot' | 'saddle' | 'condyloid' | 'plane' | 'cartilaginous' | 'fixed';

export interface AnatomyJoint {
  ta: string;
  english: string;
  kind: JointKind;
  side?: 'L' | 'R';
  /** the bone of MakeHuman's skeleton that turns in it – none for joints that barely move */
  carrier?: string;
  /** degrees about the body's axes from the rest pose (x: right, y: back, z: up – a knee bends about x) */
  limits?: Partial<Record<'rx' | 'ry' | 'rz', [number, number]>>;
  /**
   * the limits are about the bone's own axes instead (the arms, hanging slanted): x across the bone in the body's
   * plane, y along it, z back – forward is a negative rx, a left bone turns outward with a negative rz
   */
  along?: boolean;
  /** with `along`: the ranges count from the bone hanging straight down (neutral-zero), not from its rest – a shoulder */
  hanging?: boolean;
  /** with `along`: the ranges count from the bone in line with the one above (neutral-zero) – an elbow bent at rest */
  straight?: boolean;
}

// i18n-ignore-start – anatomical names (Latin and English) are data, not texts of the interface
const SIDES = ['L', 'R'] as const;
const LATIN_SIDE = { L: 'sinister', R: 'dexter' } as const;
const ENGLISH_SIDE = { L: 'left', R: 'right' } as const;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

const one = (ta: string, english: string, region: Region, follows: string): AnatomyBone => ({ ta, english, region, follows });
/** a bone on both sides – `follows` gets the side (".L") when it names a sided bone with "*" */
const pair = (ta: string, english: string, region: Region, follows: string): AnatomyBone[] =>
  SIDES.map((side) => ({
    ta: `${ta} ${LATIN_SIDE[side]}`,
    english: `${english}, ${ENGLISH_SIDE[side]}`,
    region,
    side,
    follows: follows.replace('*', `.${side}`),
  }));

const skull: AnatomyBone[] = [
  one('Os frontale', 'frontal bone', 'skull', 'head'),
  ...pair('Os parietale', 'parietal bone', 'skull', 'head'),
  ...pair('Os temporale', 'temporal bone', 'skull', 'head'),
  one('Os occipitale', 'occipital bone', 'skull', 'head'),
  one('Os sphenoidale', 'sphenoid bone', 'skull', 'head'),
  one('Os ethmoidale', 'ethmoid bone', 'skull', 'head'),
  ...pair('Os nasale', 'nasal bone', 'skull', 'head'),
  ...pair('Maxilla', 'maxilla', 'skull', 'head'),
  ...pair('Os lacrimale', 'lacrimal bone', 'skull', 'head'),
  ...pair('Os zygomaticum', 'zygomatic bone', 'skull', 'head'),
  ...pair('Os palatinum', 'palatine bone', 'skull', 'head'),
  ...pair('Concha nasalis inferior', 'inferior nasal concha', 'skull', 'head'),
  one('Vomer', 'vomer', 'skull', 'head'),
  one('Mandibula', 'mandible', 'skull', 'jaw'),
];

const ear: AnatomyBone[] = [
  ...pair('Malleus', 'malleus', 'ear', 'head'),
  ...pair('Incus', 'incus', 'ear', 'head'),
  ...pair('Stapes', 'stapes', 'ear', 'head'),
];

// the cervical spine on the neck's three bones, the thoracic and lumbar on the five of the spine (spine05 lowest)
const vertebra = (ta: string, english: string, follows: string) => one(ta, english, 'spine', follows);
const spine: AnatomyBone[] = [
  vertebra('Atlas (C1)', 'atlas (C1)', 'neck03'),
  vertebra('Axis (C2)', 'axis (C2)', 'neck03'),
  ...[3, 4, 5, 6, 7].map((n) =>
    vertebra(`Vertebra cervicalis ${ROMAN[n - 1]} (C${n})`, `cervical vertebra C${n}`, n <= 5 ? 'neck02' : 'neck01'),
  ),
  ...Array.from({ length: 12 }, (_, k) =>
    vertebra(
      `Vertebra thoracica ${ROMAN[k]} (T${k + 1})`,
      `thoracic vertebra T${k + 1}`,
      k < 4 ? 'spine01' : k < 8 ? 'spine02' : 'spine03',
    ),
  ),
  ...[1, 2, 3, 4, 5].map((n) =>
    vertebra(`Vertebra lumbalis ${ROMAN[n - 1]} (L${n})`, `lumbar vertebra L${n}`, n <= 3 ? 'spine04' : 'spine05'),
  ),
  vertebra('Os sacrum', 'sacrum', 'root'),
  vertebra('Os coccygis', 'coccyx', 'root'),
];

const thorax: AnatomyBone[] = [
  one('Sternum', 'sternum', 'thorax', 'spine02'),
  ...Array.from({ length: 12 }, (_, k) =>
    pair(`Costa ${ROMAN[k]}`, `rib ${k + 1}`, 'thorax', k < 4 ? 'spine01' : k < 8 ? 'spine02' : 'spine03'),
  ).flat(),
];

const shoulder: AnatomyBone[] = [
  ...pair('Clavicula', 'clavicle', 'shoulder', 'clavicle*'),
  ...pair('Scapula', 'scapula', 'shoulder', 'shoulder01*'),
];

const CARPALS = [
  ['Os scaphoideum', 'scaphoid'],
  ['Os lunatum', 'lunate'],
  ['Os triquetrum', 'triquetrum'],
  ['Os pisiforme', 'pisiform'],
  ['Os trapezium', 'trapezium'],
  ['Os trapezoideum', 'trapezoid'],
  ['Os capitatum', 'capitate'],
  ['Os hamatum', 'hamate'],
];
const PHALANGES = [
  ['proximalis', 'proximal'],
  ['media', 'middle'],
  ['distalis', 'distal'],
];
// MakeHuman: the thumb's metacarpal is finger1-1, the other metacarpals metacarpal1–4
const arm: AnatomyBone[] = [
  ...pair('Humerus', 'humerus', 'arm', 'upperarm01*'),
  ...pair('Ulna', 'ulna', 'arm', 'lowerarm01*'),
  ...pair('Radius', 'radius', 'arm', 'lowerarm02*'),
];
const hand: AnatomyBone[] = [
  ...CARPALS.flatMap(([ta, english]) => pair(ta, `${english} bone`, 'hand', 'wrist*')),
  ...[1, 2, 3, 4, 5].flatMap((digit) =>
    pair(`Os metacarpi ${ROMAN[digit - 1]}`, `metacarpal ${digit}`, 'hand', digit === 1 ? 'finger1-1*' : `metacarpal${digit - 1}*`),
  ),
  ...pair('Phalanx proximalis pollicis', 'proximal phalanx of the thumb', 'hand', 'finger1-2*'),
  ...pair('Phalanx distalis pollicis', 'distal phalanx of the thumb', 'hand', 'finger1-3*'),
  ...[2, 3, 4, 5].flatMap((digit) =>
    PHALANGES.flatMap(([ta, english], k) =>
      pair(`Phalanx ${ta} digiti ${ROMAN[digit - 1]} manus`, `${english} phalanx of finger ${digit}`, 'hand', `finger${digit}-${k + 1}*`),
    ),
  ),
];

const pelvis: AnatomyBone[] = pair('Os coxae', 'hip bone', 'pelvis', 'pelvis*');

const TARSALS = [
  ['Talus', 'talus'],
  ['Calcaneus', 'calcaneus'],
  ['Os naviculare', 'navicular'],
  ['Os cuneiforme mediale', 'medial cuneiform'],
  ['Os cuneiforme intermedium', 'intermediate cuneiform'],
  ['Os cuneiforme laterale', 'lateral cuneiform'],
  ['Os cuboideum', 'cuboid'],
];
const leg: AnatomyBone[] = [
  ...pair('Femur', 'femur', 'leg', 'upperleg01*'),
  ...pair('Patella', 'patella', 'leg', 'lowerleg01*'),
  ...pair('Tibia', 'tibia', 'leg', 'lowerleg01*'),
  ...pair('Fibula', 'fibula', 'leg', 'lowerleg02*'),
];
// MakeHuman has no metatarsal bones: they move with the foot; the big toe has two phalanges, toe1-1 and toe1-2
const foot: AnatomyBone[] = [
  ...TARSALS.flatMap(([ta, english]) => pair(ta, english, 'foot', 'foot*')),
  ...[1, 2, 3, 4, 5].flatMap((digit) => pair(`Os metatarsi ${ROMAN[digit - 1]}`, `metatarsal ${digit}`, 'foot', 'foot*')),
  ...pair('Phalanx proximalis hallucis', 'proximal phalanx of the big toe', 'foot', 'toe1-1*'),
  ...pair('Phalanx distalis hallucis', 'distal phalanx of the big toe', 'foot', 'toe1-2*'),
  ...[2, 3, 4, 5].flatMap((digit) =>
    PHALANGES.flatMap(([ta, english], k) =>
      pair(`Phalanx ${ta} digiti ${ROMAN[digit - 1]} pedis`, `${english} phalanx of toe ${digit}`, 'foot', `toe${digit}-${k + 1}*`),
    ),
  ),
];

export const ANATOMY_BONES: AnatomyBone[] = [
  ...skull,
  ...ear,
  one('Os hyoideum', 'hyoid bone', 'hyoid', 'neck02'),
  ...spine,
  ...thorax,
  ...shoulder,
  ...arm,
  ...hand,
  ...pelvis,
  ...leg,
  ...foot,
];

// ---------------------------------------------------------------- joints

const joint = (ta: string, english: string, kind: JointKind, carrier?: string, limits?: AnatomyJoint['limits']): AnatomyJoint => ({
  ta,
  english,
  kind,
  ...(carrier ? { carrier } : {}),
  ...(limits ? { limits } : {}),
});
/** a joint on both sides; `limits` per side (the left one mirrored for the right: ry and rz turn round) */
const jointPair = (
  ta: string,
  english: string,
  kind: JointKind,
  carrier?: string,
  limits?: AnatomyJoint['limits'],
  axes?: Pick<AnatomyJoint, 'along' | 'hanging' | 'straight'>,
): AnatomyJoint[] =>
  SIDES.map((side) => {
    const mirrored =
      limits &&
      side === 'R' &&
      Object.fromEntries(Object.entries(limits).map(([axis, [low, high]]) => [axis, axis === 'rx' ? [low, high] : [-high, -low]]));
    return {
      ta: `${ta} ${LATIN_SIDE[side]}`,
      english: `${english}, ${ENGLISH_SIDE[side]}`,
      kind,
      side,
      ...(carrier ? { carrier: carrier.replace('*', `.${side}`) } : {}),
      ...(limits ? { limits: (mirrored || limits) as AnatomyJoint['limits'] } : {}),
      ...axes,
    };
  });

// signs in the body's axes: a bone pointing down turns forward (−y) with a negative rx, one pointing up with a positive
// rx; a left leg turns outward (+x) with a negative ry
const LOCKED: [number, number] = [0, 0];
export const ANATOMY_JOINTS: AnatomyJoint[] = [
  joint('Suturae cranii', 'sutures of the skull', 'fixed'),
  // both jaw joints move the one mandible: the range is on the pair
  joint('Articulationes temporomandibulares', 'jaw joints', 'condyloid', 'jaw', { rx: [0, 30], ry: [-8, 8], rz: LOCKED }),
  joint('Articulatio atlantooccipitalis', 'atlanto-occipital joint', 'condyloid', 'head', { rx: [-25, 20], ry: [-8, 8], rz: [-45, 45] }),
  joint('Articulatio atlantoaxialis mediana', 'median atlanto-axial joint', 'pivot', 'neck03', {
    rx: [-15, 15],
    ry: [-10, 10],
    rz: [-15, 15],
  }),
  joint('Articulationes zygapophysiales cervicales', 'cervical facet joints', 'plane', 'neck02', {
    rx: [-15, 15],
    ry: [-10, 10],
    rz: [-12, 12],
  }),
  joint('Symphysis intervertebralis cervicalis', 'cervical discs', 'cartilaginous', 'neck01', {
    rx: [-15, 15],
    ry: [-10, 10],
    rz: [-12, 12],
  }),
  ...['spine01', 'spine02', 'spine03'].map((carrier) =>
    joint('Articulationes zygapophysiales thoracicae', 'thoracic facet joints', 'plane', carrier, {
      rx: [-5, 10],
      ry: [-8, 8],
      rz: [-10, 10],
    }),
  ),
  ...['spine04', 'spine05'].map((carrier) =>
    joint('Articulationes zygapophysiales lumbales', 'lumbar facet joints', 'plane', carrier, { rx: [-10, 20], ry: [-8, 8], rz: [-3, 3] }),
  ),
  joint('Symphyses intervertebrales', 'intervertebral discs', 'cartilaginous'),
  joint('Articulatio lumbosacralis', 'lumbosacral joint', 'cartilaginous'),
  ...jointPair('Articulatio sacroiliaca', 'sacroiliac joint', 'plane'),
  joint('Symphysis pubica', 'pubic symphysis', 'cartilaginous'),
  joint('Articulatio sacrococcygea', 'sacrococcygeal joint', 'cartilaginous'),
  ...jointPair('Articulationes costovertebrales', 'costovertebral joints', 'plane'),
  ...jointPair('Articulationes sternocostales', 'sternocostal joints', 'plane'),
  ...jointPair('Articulatio sternoclavicularis', 'sternoclavicular joint', 'saddle', 'clavicle*'),
  ...jointPair('Articulatio acromioclavicularis', 'acromioclavicular joint', 'plane', 'shoulder01*'),
  // the arms hang slanted in MakeHuman's rest pose: their limits are about each bone's own axes (along)
  ...jointPair(
    'Articulatio humeri',
    'shoulder joint',
    'ball',
    'upperarm01*',
    { rx: [-170, 50], ry: [-80, 80], rz: [-180, 30] },
    { along: true, hanging: true },
  ),
  ...jointPair(
    'Articulatio humeroulnaris',
    'elbow joint (humero-ulnar)',
    'hinge',
    'lowerarm01*',
    { rx: [-150, 0], ry: LOCKED, rz: [-10, 10] },
    { along: true, straight: true },
  ),
  ...jointPair('Articulatio radioulnaris proximalis', 'proximal radio-ulnar joint', 'pivot', 'lowerarm02*'),
  ...jointPair(
    'Articulatio radioulnaris distalis',
    'distal radio-ulnar joint',
    'pivot',
    'lowerarm02*',
    { rx: LOCKED, ry: [-85, 85], rz: LOCKED },
    { along: true },
  ),
  // thumb forward: flexion bends the palm towards the thigh (rz), the hand tilts to the thumb with a negative rx
  ...jointPair(
    'Articulatio radiocarpalis',
    'wrist joint',
    'condyloid',
    'wrist*',
    { rx: [-20, 30], ry: LOCKED, rz: [-70, 80] },
    { along: true },
  ),
  ...jointPair('Articulationes intercarpales', 'intercarpal joints', 'plane'),
  ...jointPair('Articulatio carpometacarpalis pollicis', 'saddle joint of the thumb', 'saddle', 'finger1-1*'),
  ...jointPair('Articulationes carpometacarpales', 'carpometacarpal joints', 'plane'),
  ...jointPair('Articulationes metacarpophalangeae', 'knuckles', 'condyloid'),
  ...jointPair('Articulationes interphalangeae manus', 'finger joints', 'hinge'),
  ...jointPair('Articulatio coxae', 'hip joint', 'ball', 'upperleg01*', { rx: [-120, 20], ry: [-45, 30], rz: [-40, 45] }),
  ...jointPair('Articulatio genus', 'knee joint', 'hinge', 'lowerleg01*', { rx: [0, 140], ry: LOCKED, rz: [-10, 10] }),
  ...jointPair('Articulatio tibiofibularis', 'tibiofibular joint', 'plane', 'lowerleg02*'),
  ...jointPair('Articulatio talocruralis', 'ankle joint', 'hinge', 'foot*', { rx: [-20, 50], ry: [-20, 20], rz: [-10, 10] }),
  ...jointPair('Articulatio subtalaris', 'subtalar joint', 'plane'),
  ...jointPair('Articulationes intertarsales', 'intertarsal joints', 'plane'),
  ...jointPair('Articulationes tarsometatarsales', 'tarsometatarsal joints', 'plane'),
  ...jointPair('Articulatio metatarsophalangea hallucis', 'big toe joint', 'condyloid', 'toe1-1*', {
    rx: [-70, 35],
    ry: [-10, 10],
    rz: LOCKED,
  }),
  ...jointPair('Articulatio interphalangea hallucis', 'big toe tip joint', 'hinge', 'toe1-2*', { rx: [0, 80], ry: LOCKED, rz: LOCKED }),
  ...[2, 3, 4, 5].flatMap((digit) => [
    ...jointPair(`Articulatio metatarsophalangea digiti ${ROMAN[digit - 1]}`, `toe ${digit} base joint`, 'condyloid', `toe${digit}-1*`, {
      rx: [-40, 40],
      ry: [-10, 10],
      rz: LOCKED,
    }),
    ...[2, 3].flatMap((k) =>
      jointPair(`Articulatio interphalangea digiti ${ROMAN[digit - 1]} pedis`, `toe ${digit} joint`, 'hinge', `toe${digit}-${k}*`, {
        rx: [0, 60],
        ry: LOCKED,
        rz: LOCKED,
      }),
    ),
  ]),
];

// i18n-ignore-end

/** s3d.humanAnatomy – the 206 bones and the joints (of one region, if given), each with what it moves with */
export const humanAnatomy = (_api: unknown, region?: Region) => ({
  bones: ANATOMY_BONES.filter((bone) => !region || bone.region === region).map((bone) => ({ ...bone })),
  joints: ANATOMY_JOINTS.filter(
    (entry) => !region || (!!entry.carrier && ANATOMY_BONES.some((bone) => bone.region === region && bone.follows === entry.carrier)),
  ).map((entry) => ({ ...entry })),
});

/** the limits of the skeleton's bones from the joints that turn them, and whether they are about the bone's axes */
export const anatomyLimits = () => {
  const limits = new Map<string, Pick<AnatomyJoint, 'along' | 'hanging' | 'straight'> & { limits: NonNullable<AnatomyJoint['limits']> }>();
  for (const { carrier, limits: range, along, hanging, straight } of ANATOMY_JOINTS) {
    if (carrier && range) {
      limits.set(carrier, {
        limits: range,
        ...(along ? { along } : {}),
        ...(hanging ? { hanging } : {}),
        ...(straight ? { straight } : {}),
      });
    }
  }
  // MakeHuman's twist bones halfway along the upper arm, thigh and shin are no joints: they only turn about themselves
  // (so IK bends the limb at the elbow and knee, not there)
  for (const side of SIDES) {
    limits.set(`upperarm02.${side}`, { limits: { rx: LOCKED, ry: [-60, 60], rz: LOCKED }, along: true });
    limits.set(`upperleg02.${side}`, { limits: { rx: LOCKED, ry: LOCKED, rz: [-30, 30] } });
    limits.set(`lowerleg02.${side}`, { limits: { rx: LOCKED, ry: LOCKED, rz: [-30, 30] } });
  }
  return limits;
};

/**
 * a bone's own axes as the Animation plugin takes them (Euler XYZ, degrees, from the body's): y along the bone from
 * `head` to `tail`, x across it in the body's plane, z back – and its limits, counted from its rest; a `hanging` one's
 * ranges count from straight down, so its rest's slant comes off its sideways range, a `straight` one's from in line
 * with the bone above (`above`, its direction), so its rest's bend comes off its range
 */
export const boneAxes = (
  head: [number, number, number],
  tail: [number, number, number],
  range: ReturnType<typeof anatomyLimits> extends Map<string, infer T> ? T : never,
  above?: [number, number, number],
) => {
  const slant = (Math.atan2(head[0] - tail[0], head[2] - tail[2]) * 180) / Math.PI;
  const round = (value: number) => Math.round(value * 1e3) / 1e3;
  const rz = range.limits.rz;
  // y along the bone, z back (the body's y, made square to it), x = y × z – as Euler XYZ (R = Rx · Ry · Rz)
  const length = Math.hypot(tail[0] - head[0], tail[1] - head[1], tail[2] - head[2]) || 1;
  const y = [(tail[0] - head[0]) / length, (tail[1] - head[1]) / length, (tail[2] - head[2]) / length];
  const back = [-y[1] * y[0], 1 - y[1] * y[1], -y[1] * y[2]];
  const backLength = Math.hypot(...back) || 1;
  const z = back.map((value) => value / backLength);
  const x = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]];
  // the matrix's columns are x, y, z: m[i][j] is column j's part i
  const m = [x, y, z];
  const degrees = (radians: number) => (radians * 180) / Math.PI;
  const axes = [
    degrees(Math.atan2(-m[2][1], m[2][2])),
    degrees(Math.asin(Math.max(-1, Math.min(1, m[2][0])))),
    degrees(Math.atan2(-m[1][0], m[0][0])),
  ].map((angle) => round(angle) || 0) as [number, number, number];
  const limits = { ...range.limits };
  if (range.hanging && rz) {
    limits.rz = [round(rz[0] - slant), round(rz[1] - slant)];
  }
  const rx = range.limits.rx;
  const aboveLength = above ? Math.hypot(...above) : 0;
  if (range.straight && rx && above && aboveLength > 1e-9) {
    // the rest's bend about x, from in line with the bone above to where the bone points
    const a = above.map((value) => value / aboveLength);
    const across = [a[1] * y[2] - a[2] * y[1], a[2] * y[0] - a[0] * y[2], a[0] * y[1] - a[1] * y[0]];
    const bend = degrees(Math.atan2(across[0] * x[0] + across[1] * x[1] + across[2] * x[2], a[0] * y[0] + a[1] * y[1] + a[2] * y[2]));
    limits.rx = [round(rx[0] - bend), round(rx[1] - bend)];
  }
  return { axes, limits };
};
