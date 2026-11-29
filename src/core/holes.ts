// Drilled holes: what is typed for one (diameter or thread, depth, a countersink or counterbore), its profile and the
// closed body that is taken away from a solid – plain numbers and text only
// (scripts/checks/holes.check.mts); holeBody.ts makes the faces.

/** the tap drill of a metric coarse thread – the hole a thread is cut into */
export const THREAD_CORES: Record<string, number> = {
  M3: 0.0025,
  M4: 0.0033,
  M5: 0.0042,
  M6: 0.005,
  M8: 0.0068,
  M10: 0.0085,
  M12: 0.0102,
  M14: 0.012,
  M16: 0.014,
  M20: 0.0175,
};

export interface HoleSpec {
  /** the hole's diameter in metres (a thread: its tap drill) */
  diameter: number;
  /** how deep below the face; null: right through */
  depth: number | null;
  head: 'none' | 'countersink' | 'counterbore';
  /** the countersink's or counterbore's diameter */
  headDiameter: number;
  /** the counterbore's depth */
  headDepth: number;
  /** the thread it is the core of, e.g. 'M6' */
  thread?: string;
}

export const DEFAULT_HOLE: HoleSpec = { diameter: 0.008, depth: 0.02, head: 'none', headDiameter: 0, headDepth: 0 };

/**
 * Reads what is typed for a hole – parts split by ; or spaces, the rest kept from `current` (a new diameter or thread
 * starts without a countersink or counterbore):
 * a diameter (`8`, `8mm`) or a thread (`M6`), then a depth (`20`) or `through` / `durch` / `t`, then a countersink
 * `s12` (90°, Ø 12) or a counterbore `b11x6` (Ø 11, 6 deep). `length` reads a length (without a unit: the model's).
 * Null when it cannot be read.
 */
export const holeSpec = (text: string, current: HoleSpec, length: (text: string) => number | null): HoleSpec | null => {
  const parts = text
    .trim()
    .split(/[;\s]+/)
    .filter(Boolean);
  if (!parts.length) {
    return null;
  }
  // a new diameter or thread is a new hole: without a head unless one is typed with it
  const fresh = /^(m\d+|[\d.,]+[a-z"']*)$/i.test(parts[0]);
  const spec: HoleSpec = fresh ? { ...current, head: 'none' } : { ...current };
  for (const [index, part] of parts.entries()) {
    const lower = part.toLowerCase();
    const thread = /^m(\d+)$/i.exec(part);
    const sink = /^s(.+)$/i.exec(part);
    const bore = /^b(.+)x(.+)$/i.exec(part);
    if (thread) {
      const core = THREAD_CORES[`M${thread[1]}`];
      if (!core) {
        return null;
      }
      spec.diameter = core;
      spec.thread = `M${thread[1]}`;
    } else if (['through', 'durch', 't', 'thru'].includes(lower)) {
      spec.depth = null;
    } else if (sink && length(sink[1])) {
      spec.head = 'countersink';
      spec.headDiameter = length(sink[1])!;
    } else if (bore && length(bore[1]) && length(bore[2])) {
      spec.head = 'counterbore';
      spec.headDiameter = length(bore[1])!;
      spec.headDepth = length(bore[2])!;
    } else if (['none', 'ohne', '-'].includes(lower)) {
      spec.head = 'none';
    } else {
      const value = length(part);
      if (value == null || !(value > 0)) {
        return null;
      }
      // the first number is the diameter, the next the depth
      if (index === 0) {
        spec.diameter = value;
        spec.thread = undefined;
      } else {
        spec.depth = value;
      }
    }
  }
  if (spec.head !== 'none' && spec.headDiameter <= spec.diameter) {
    spec.head = 'none';
  }
  return spec;
};

/** how far the body reaches above the face, so the cut leaves no skin on it */
export const OVERSHOOT = 0.001;

/**
 * The hole's profile as (radius, height) from the top down – the face at height 0, the hole going down. `reach` is
 * how deep it goes (a through hole: the body's thickness there, a little more).
 */
export const holeProfile = (spec: HoleSpec, reach: number): [number, number][] => {
  const radius = spec.diameter / 2;
  const head = spec.headDiameter / 2;
  const top: [number, number][] =
    spec.head === 'countersink'
      ? // 90°: as deep as the radii differ
        [
          [head, OVERSHOOT],
          [head, 0],
          [radius, -Math.min(head - radius, reach)],
        ]
      : spec.head === 'counterbore'
        ? [
            [head, OVERSHOOT],
            [head, -Math.min(spec.headDepth, reach)],
            [radius, -Math.min(spec.headDepth, reach)],
          ]
        : [[radius, OVERSHOOT]];
  return [...top, [radius, -reach]];
};

/**
 * The hole as a closed mesh around the z axis, made of `segments` sides: the face at z = 0, the hole down along −z.
 * Faces between rings of the profile, a cap on top and at the bottom – facing out.
 */
export const holeMesh = (profile: [number, number][], segments = 24) => {
  const points: [number, number, number][] = profile.flatMap(([radius, z]) =>
    Array.from({ length: segments }, (_, index): [number, number, number] => {
      const angle = (2 * Math.PI * index) / segments;
      return [radius * Math.cos(angle), radius * Math.sin(angle), z];
    }),
  );
  const at = (level: number, index: number) => level * segments + (index % segments);
  const faces: number[][] = [];
  for (let level = 0; level + 1 < profile.length; level++) {
    for (let index = 0; index < segments; index++) {
      faces.push([at(level, index), at(level + 1, index), at(level + 1, index + 1), at(level, index + 1)]);
    }
  }
  faces.push(Array.from({ length: segments }, (_, index) => at(0, index)));
  faces.push(Array.from({ length: segments }, (_, index) => at(profile.length - 1, segments - 1 - index)));
  return { points, faces };
};
