// Swinging hair in the app: the figure's motion as the Animation plugin works it out, the hair bones' turns from it
// (hairRig.ts), keyed on every frame of the scene – so it plays, scrubs and goes into .glb and .fbx like any motion.
import type { ScriptApi } from '../../../src/scripting/api';
import { capsulesOf, swing, times, type HairJoint } from './hairRig';
import { skeletonOf } from './poses';
import { pluginContext, t } from './runtime';
import { ANIMATION_FORMAT, type BoneAnimation } from './skeleton';

/** what the Animation plugin adds to the script functions (1.6.0 or newer says where the figure itself is) */
interface Sampling {
  animateSample?: (id: number) => { fps: number; start: number; frames: Record<string, number[]>[]; places?: number[][] };
}

const UNIT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const isHairBone = (name: string) => /^(ponytail|hairback|hairside|beard)\d/.test(name); // i18n-ignore – bone names

/** can the hair of this human swing – it has a skeleton with hair bones */
export const canSwing = (bones: Iterable<string>) => [...bones].some(isHairBone);

/**
 * s3d.humanHairSwing – lets ponytail, long hair and long beard of the human of instance `id` swing with its motion:
 * worked out over the scene's range and keyed on the hair bones, replacing what was there; `softness` 0 stiff … 1 soft.
 * null takes the keys off again. Returns the number of frames keyed
 */
export const humanHairSwing = (api: ScriptApi, id: number, options: { softness?: number } | null = {}): number => {
  const { bones } = skeletonOf(api, id);
  const context = pluginContext();
  const dataOf = (name: string) => context.data.read<BoneAnimation>(ANIMATION_FORMAT, bones.get(name)!)!;
  const hair = [...bones.keys()].filter(isHairBone);
  if (!hair.length) {
    throw new Error(t('humans.errors.noSwing'));
  }
  const key = (name: string, tracks: Record<string, unknown>) => {
    const data = dataOf(name);
    const { rx: _x, ry: _y, rz: _z, ...others } = data.tracks;
    context.data.write(ANIMATION_FORMAT, bones.get(name)!, { ...data, tracks: { ...others, ...tracks } });
  };
  if (options === null) {
    hair.forEach((name) => key(name, {}));
    return 0;
  }
  const sample = (api as ScriptApi & Sampling).animateSample;
  if (!sample) {
    throw new Error(t('humans.errors.noAnimation'));
  }
  const { fps, start, frames, places } = sample(id);
  const parents = new Map<string, string>();
  for (const [name, bone] of bones) {
    for (const child of bone.definition.entities.instances.values()) {
      const inner = context.data.read<BoneAnimation>(ANIMATION_FORMAT, child)?.bone?.name;
      if (inner) {
        parents.set(inner, name);
      }
    }
  }
  const ends = (name: string) => {
    const { pivot, bone } = dataOf(name);
    return { head: pivot!, tail: bone!.tail };
  };
  const joints = hair.map((name): HairJoint => ({ name, parent: parents.get(name)!, ...ends(name) }));
  // each bone's place in the model, worked out once per frame from the figure outwards
  const known = frames.map(() => new Map<string, number[]>());
  const moved = (frame: number, bone: string): number[] => {
    const found = known[frame].get(bone);
    if (found) {
      return found;
    }
    const parent = parents.get(bone);
    const place = times(parent ? moved(frame, parent) : (places?.[frame] ?? UNIT), frames[frame][bone] ?? UNIT);
    known[frame].set(bone, place);
    return place;
  };
  const softness = Math.min(1, Math.max(0, Number(options.softness ?? 0.5) || 0));
  const turns = swing(joints, moved, frames.length, fps, {
    softness,
    capsules: capsulesOf((name) => (bones.has(name) ? ends(name) : undefined)),
  });
  for (const name of hair) {
    const track = (channel: 'rx' | 'ry' | 'rz') => ({
      keys: turns.map((turn, k) => ({ frame: start + k, value: Math.round(turn[name][channel] * 100) / 100, interp: 'linear' })),
    });
    key(name, { rx: track('rx'), ry: track('ry'), rz: track('rz') });
  }
  return frames.length;
};
