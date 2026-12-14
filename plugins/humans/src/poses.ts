// Poses for a human's skeleton: BVH files from the library (MakeHuman's poses, motion capture) or given as text, stored
// as a pose of its rig – the Animation plugin applies, keys and mirrors it – and, from a frame on, keyed on its bones.
import type { Entities, Instance } from '../../../src/core/model';
import type { ScriptApi } from '../../../src/scripting/api';
import { parseBvh, poseOfFrame, type Bvh } from './bvh';
import { libraryState, storedText } from './library';
import { pluginContext, t } from './runtime';
import { ANIMATION_FORMAT, bonesIn, type BoneAnimation } from './skeleton';

type Turn = { rx: number; ry: number; rz: number };
type Track = { keys: { frame: number; value: number; interp: string }[] };

const ready = new Map<string, Bvh>();

/** library assets with a .bvh – poses and motions */
export const posesInLibrary = () =>
  libraryState().stored.filter((entry) => Object.keys(entry.files).some((name) => name.toLowerCase().endsWith('.bvh')));

/** reads a library pose, so a script finds it ready */
export const preparePose = async (id: string) => {
  if (ready.has(id)) {
    return;
  }
  const entry = libraryState().stored.find((other) => other.id === id);
  const path = entry && Object.entries(entry.files).find(([name]) => name.toLowerCase().endsWith('.bvh'))?.[1];
  const text = path && (await storedText(path));
  if (!entry || !text) {
    throw new Error(t('humans.errors.notInLibrary'));
  }
  ready.set(id, parseBvh(text));
};

/** a pose given to a script: BVH text as is, a library id read ahead – or a script waits for it (retryAfter) */
const bvhNow = (source: string): Bvh => {
  if (/^\s*HIERARCHY/i.test(source)) {
    return parseBvh(source);
  }
  const found = ready.get(source);
  if (found) {
    return found;
  }
  const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
  error.retryAfter = preparePose(source);
  throw error;
};

const read = (instance: Instance) => pluginContext().data.read<BoneAnimation>(ANIMATION_FORMAT, instance);

/** has any bone of the human a key – then the panel stores a pose without keying it */
export const hasBoneKeys = (entities: Entities) =>
  [...bonesIn(entities).values()].some((bone) =>
    Object.values(read(bone)?.tracks ?? {}).some((track) => (track as Track | undefined)?.keys?.length),
  );

const setKey = (tracks: Record<string, unknown>, channel: string, frame: number, value: number) => {
  const track = (tracks[channel] as Track | undefined) ?? { keys: [] };
  track.keys = [...track.keys.filter((key) => key.frame !== frame), { frame, value, interp: 'linear' }].sort((a, b) => a.frame - b.frame);
  tracks[channel] = track;
};

/** the bone groups of the human of instance `id` – an error when it has no skeleton */
export const skeletonOf = (api: ScriptApi, id: number) => {
  const instance = findInstance(api.editor.model.root, id);
  const bones = instance ? bonesIn(instance.definition.entities) : new Map<string, Instance>();
  if (!instance || !bones.size) {
    throw new Error(t('humans.errors.noRig'));
  }
  return { instance, bones };
};

/**
 * a pose onto a human's skeleton: stored as a pose of its rig by `name` (the bones in `frames[0]`), and with `frame`
 * keyed there – each further entry of `frames` one frame later. Bones a pose does not list are left as they are.
 */
export const putPose = (instance: Instance, bones: Map<string, Instance>, name: string, frames: Record<string, Turn>[], frame?: number) => {
  const context = pluginContext();
  // no name: only keyed, not stored as a pose of the rig
  if (name) {
    const root = read(instance) ?? { tracks: {} };
    const rig = (root.rig as { poses: { name: string }[] } | undefined) ?? { poses: [] };
    context.data.write(ANIMATION_FORMAT, instance, {
      ...root,
      tracks: root.tracks ?? {},
      rig: { ...rig, poses: [...rig.poses.filter((entry) => entry.name !== name), { name, bones: frames[0] }] },
    });
  }
  if (frame === undefined) {
    return;
  }
  for (const [bone, group] of bones) {
    const data = read(group);
    if (!data || !frames.some((turns) => turns[bone])) {
      continue;
    }
    const tracks = { ...data.tracks };
    frames.forEach((turns, k) => {
      const turn = turns[bone] ?? { rx: 0, ry: 0, rz: 0 };
      for (const channel of ['rx', 'ry', 'rz'] as const) {
        setKey(tracks, channel, Math.round(frame) + k, turn[channel]);
      }
    });
    context.data.write(ANIMATION_FORMAT, group, { ...data, tracks });
  }
};

/**
 * s3d.humanPose – a pose for the human of instance `id` with a skeleton: a library id or BVH text; stored as a pose of
 * its rig (`name`, by default the asset's title), with `frame` also keyed there – `all` keys every frame of a motion
 * from there on. Bones the file does not turn are at rest in it. Returns the pose's name.
 */
export const humanPose = (
  api: ScriptApi,
  id: number,
  source: string,
  options: { name?: string; frame?: number; all?: boolean; at?: number } = {},
): string => {
  const { instance, bones } = skeletonOf(api, id);
  const bvh = bvhNow(String(source ?? ''));
  if (!bvh.frames.length) {
    throw new Error(t('humans.errors.noFrames'));
  }
  const title = libraryState().stored.find((entry) => entry.id === source)?.title;
  const name = String(options.name ?? title ?? 'BVH');
  const first = Math.max(0, Math.min(bvh.frames.length - 1, Math.round(options.at ?? 0)));
  const poseAt = (frame: number) => {
    const turns = poseOfFrame(bvh, frame);
    return Object.fromEntries([...bones.keys()].map((bone): [string, Turn] => [bone, turns[bone] ?? { rx: 0, ry: 0, rz: 0 }]));
  };
  const frames = options.all ? bvh.frames.map((_, index) => index).filter((index) => index >= first) : [first];
  putPose(instance, bones, name, frames.map(poseAt), options.frame);
  return name;
};

/** an instance anywhere in the model by its id */
const findInstance = (root: Entities, id: number): Instance | null => {
  for (const instance of root.instances.values()) {
    if (instance.id === id) {
      return instance;
    }
    const found = findInstance(instance.definition.entities, id);
    if (found) {
      return found;
    }
  }
  return null;
};
