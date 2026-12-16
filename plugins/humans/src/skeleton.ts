// The human's skeleton for the Animation plugin: MakeHuman's default rig as groups inside each other – one per bone,
// written in the Animation plugin's data format (animation.object), so the plugin poses, keys and solves IK on them
// without either plugin needing the other. The body bends with the bones through the app's display.skin, by
// MakeHuman's own skin weights: bound again whenever a human with a skeleton is built, opened or undone.
import type { Entities, Instance } from '../../../src/core/model';
import type { ScriptApi } from '../../../src/scripting/api';
import { unpack } from './data';
import { anatomyLimits, boneAxes } from './anatomy';
import { blendWeights, jointsOf, readRig, sideOf, weightsByVertex, type RigFile } from './rig';
import { bulgeOf, widening, type LaidStrand } from './muscles';
import { pluginContext, t } from './runtime';

type Vec3 = [number, number, number];

/** what the Animation plugin keeps on a bone (its format animation.object) – only the parts used here */
export interface BoneAnimation {
  tracks: Record<string, unknown>;
  pivot?: Vec3;
  bone?: { name: string; tail: Vec3; limits?: unknown; axes?: Vec3; side?: 'L' | 'R'; mirror?: string };
  rig?: { poses: unknown[]; ik?: unknown[] };
  [key: string]: unknown;
}

export const ANIMATION_FORMAT = 'animation.object';
const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
/** the format as the Animation plugin declares it – declared here too, so humans get bones while it is off */
export const animationFormat = {
  id: ANIMATION_FORMAT,
  key: 'animation',
  version: 1,
  label: 'humans.plugin.name',
  validate: (value: unknown) => isRecord(value) && isRecord(value.tracks),
};

let rig: RigFile | null = null;
let failed: Error | null = null;
let loading: Promise<RigFile> | null = null;
export const loadRig = () =>
  (loading ??= (async () => {
    const blob = pluginContext().assets.blob('rig.s3dh');
    if (!blob) {
      throw new Error(t('humans.errors.noData'));
    }
    return (rig = readRig(new TextDecoder().decode(await unpack(blob))));
  })().catch((error: Error) => {
    failed = error;
    throw error;
  }));

/** the skeleton must be read before the build – a script waits for it (retryAfter) and runs again */
export const rigNow = () => {
  if (failed) {
    throw failed;
  }
  if (!rig) {
    const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = loadRig();
    throw error;
  }
  return rig;
};

const read = (instance: Instance) => pluginContext().data.read<BoneAnimation>(ANIMATION_FORMAT, instance);

/** the bone groups inside a human, by bone name – walking its groups */
export const bonesIn = (entities: Entities) => {
  const found = new Map<string, Instance>();
  const walk = (inside: Entities) => {
    for (const instance of inside.instances.values()) {
      const name = read(instance)?.bone?.name;
      if (name) {
        found.set(name, instance);
        walk(instance.definition.entities);
      }
    }
  };
  walk(entities);
  return found;
};

/** what the bones of a human carry now (keys, limits) – kept when it is built again */
export const keptBones = (entities: Entities) => new Map([...bonesIn(entities)].map(([name, instance]) => [name, read(instance)!]));

/** the skeleton into the group being built (api's current entities): a group per bone inside its parent's */
export const buildBones = (api: ScriptApi, positionOf: (index: number) => Vec3 | undefined, keep: Map<string, BoneAnimation>) => {
  const joints = jointsOf(rigNow(), positionOf);
  const byName = new Map(joints.map((joint) => [joint.name, joint]));
  const children = new Map<string | null, typeof joints>();
  for (const joint of joints) {
    children.set(joint.parent, [...(children.get(joint.parent) ?? []), joint]);
  }
  const context = pluginContext();
  // the joints' ranges of motion, unless the bone was given its own
  const ranges = anatomyLimits();
  const build = (joint: (typeof joints)[number]) => {
    const group = api.group(joint.name, () => (children.get(joint.name) ?? []).forEach(build));
    const old = keep.get(joint.name);
    const round = (point: Vec3 | null) => (point ?? [0, 0, 0]).map((value) => Math.round(value * 1e5) / 1e5) as Vec3;
    const range = ranges.get(joint.name);
    // limits a bone has stay (by hand, or from an earlier build); the arms' own axes follow the body's shape
    const parent = joint.parent ? byName.get(joint.parent) : undefined;
    const above = parent?.head && joint.head ? (joint.head.map((value, k) => value - parent.head![k]) as Vec3) : undefined;
    const axes = range?.along ? boneAxes(round(joint.head), round(joint.tail), range, above) : null;
    const anatomical = !range
      ? {}
      : !old?.bone?.limits
        ? (axes ?? { limits: range.limits })
        : old.bone.axes && axes
          ? { axes: axes.axes }
          : {};
    context.data.write(ANIMATION_FORMAT, group.inst, {
      ...old,
      tracks: old?.tracks ?? {},
      pivot: round(joint.head),
      bone: {
        ...old?.bone,
        ...anatomical,
        name: joint.name,
        tail: round(joint.tail),
        ...sideOf(joint.name),
      },
    } satisfies BoneAnimation);
  };
  (children.get(null) ?? []).forEach(build);
};

/** the human group as the rig: its stored poses and IK chains kept, or the rig taken off (its keys kept) */
export const markRig = (instance: Instance, on: boolean) => {
  const old = read(instance);
  const { rig: had, ...rest } = old ?? { tracks: {} };
  const next: BoneAnimation = on
    ? { ...rest, tracks: rest.tracks ?? {}, rig: had ?? { poses: [] } }
    : { ...rest, tracks: rest.tracks ?? {} };
  const empty = !on && !Object.keys(next.tracks).length && Object.keys(next).length === 1;
  pluginContext().data.write(ANIMATION_FORMAT, instance, empty ? undefined : next);
};

// ---------------------------------------------------------------- the skin

/** points of the built model found by where they are – a grid of 1 mm cells, the nearest within the cells around */
const nearestFinder = (points: Vec3[]) => {
  const cell = 1e-3;
  const grid = new Map<string, number[]>();
  const keyOf = (x: number, y: number, z: number) => `${x},${y},${z}`;
  points.forEach((point, index) => {
    const key = keyOf(Math.floor(point[0] / cell), Math.floor(point[1] / cell), Math.floor(point[2] / cell));
    (grid.get(key) ?? grid.set(key, []).get(key)!).push(index);
  });
  return (x: number, y: number, z: number) => {
    const [cx, cy, cz] = [Math.floor(x / cell), Math.floor(y / cell), Math.floor(z / cell)];
    let best = -1,
      bestDistance = cell * cell;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dz = -1; dz <= 1; dz++) {
          for (const index of grid.get(keyOf(cx + dx, cy + dy, cz + dz)) ?? []) {
            const [px, py, pz] = points[index];
            const distance = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
            if (distance < bestDistance) {
              best = index;
              bestDistance = distance;
            }
          }
        }
      }
    }
    return best;
  };
};

/**
 * The skin of a built human: each vertex of its group gets the weights of the piece vertex at its place – a body
 * vertex MakeHuman's own, a fitted one (eyes, clothes, a proxy) those of the base vertices it hangs on, mixed
 */
export const skinBinding = (
  entities: Entities,
  pieces: { vertices: Vec3[]; refs: (index: number) => [number, number][]; bones?: (index: number) => [string, number][] }[],
): { names: string[]; bones: Instance[]; weights: Map<number, [number, number][]> } | null => {
  const bones = bonesIn(entities);
  if (!bones.size) {
    return null;
  }
  const names = [...bones.keys()];
  const byVertex = weightsByVertex(rigNow(), names);
  const points = pieces.flatMap((piece) => piece.vertices);
  const indexOf = new Map(names.map((name, index) => [name, index]));
  const weightsOf = pieces.flatMap((piece) =>
    piece.vertices.map(
      (_, index) => (): [number, number][] =>
        piece.bones
          ? piece.bones(index).flatMap(([name, weight]): [number, number][] => (indexOf.has(name) ? [[indexOf.get(name)!, weight]] : []))
          : blendWeights(piece.refs(index), byVertex),
    ),
  );
  const nearest = nearestFinder(points);
  const weights = new Map<number, [number, number][]>();
  for (const [id, vertex] of entities.vertices) {
    const found = nearest(vertex.position.x, vertex.position.y, vertex.position.z);
    const blended = found >= 0 ? weightsOf[found]() : [];
    if (blended.length) {
      weights.set(id, blended);
    }
  }
  return { names, bones: names.map((name) => bones.get(name)!), weights };
};

/** the swelling of a human's muscles as shapes of its skin: each strand pushes out what lies over it as it shortens */
export const muscleShapes = (
  entities: Entities,
  { names, weights }: NonNullable<ReturnType<typeof skinBinding>>,
  strands: LaidStrand[],
  strength: number,
) => {
  const points = [...weights].map(([id, list]) => {
    const { x, y, z } = entities.vertices.get(id)!.position;
    return { id, at: [x, y, z] as Vec3, weights: list.map(([bone, weight]): [string, number] => [names[bone], weight]) };
  });
  const indexOf = new Map(names.map((name, index) => [name, index]));
  return strands.map((strand) => ({
    offsets: bulgeOf(strand, points, strength),
    amount: (moved: { elements: ArrayLike<number> }[]) => widening(strand, (bone) => moved[indexOf.get(bone) ?? -1]?.elements),
  }));
};
