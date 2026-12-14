// IK ready to use: for a human with a skeleton, a ball at each hand and foot that the limb reaches for and a small
// marker each elbow and knee bends towards – IK chains of the Animation plugin's format on the human's rig (its data
// `rig.ik`), so moving or keying a ball poses the limb. The balls stand in the model beside the human, named after it.
import type { Entities, Instance } from '../../../src/core/model';
import type { ScriptApi } from '../../../src/scripting/api';
import { skeletonOf } from './poses';
import { ANIMATION_FORMAT, type BoneAnimation } from './skeleton';
import { pluginContext } from './runtime';

type Vec3 = [number, number, number];

/** the limbs: the tip bone (its tail is the wrist or ankle), how many bones up, and where the pole stands */
// i18n-ignore-start – bone and chain names
export const LIMBS = [
  { chain: 'hand.L', tip: 'lowerarm02.L', length: 4, joint: 'lowerarm01.L', pole: [0, 0.3, -0.4] },
  { chain: 'hand.R', tip: 'lowerarm02.R', length: 4, joint: 'lowerarm01.R', pole: [0, 0.3, -0.4] },
  { chain: 'foot.L', tip: 'lowerleg02.L', length: 4, joint: 'lowerleg01.L', pole: [0, -0.6, 0] },
  { chain: 'foot.R', tip: 'lowerleg02.R', length: 4, joint: 'lowerleg01.R', pole: [0, -0.6, 0] },
] as const;
// i18n-ignore-end

interface Chain {
  name: string;
  tip: string;
  length: number;
  target: string;
  pole?: string;
  weight?: number;
}

const read = (instance: Instance) => pluginContext().data.read<BoneAnimation>(ANIMATION_FORMAT, instance);

/** the instances from the model's top down to the one of `id` */
const pathTo = (entities: Entities, id: number): Instance[] | null => {
  for (const instance of entities.instances.values()) {
    if (instance.id === id) {
      return [instance];
    }
    const below = pathTo(instance.definition.entities, id);
    if (below) {
      return [instance, ...below];
    }
  }
  return null;
};

/** the names of a human's balls and markers – with its id, so two humans do not share them */
export const ikNames = (id: number, chain: string) => ({ target: `IK ${chain} ${id}`, pole: `IK ${chain} ${id} pole` }); // i18n-ignore

/** removes the groups of these names from the model's top */
const removeNamed = (api: ScriptApi, names: Set<string>) => {
  for (const instance of [...api.editor.model.root.instances.values()]) {
    if (names.has(instance.name)) {
      api.editor.model.root.instances.delete(instance.id);
    }
  }
};

/**
 * s3d.humanIk – IK for the human of instance `id` with a skeleton: a ball at each hand and foot (named "IK hand.L <id>"
 * …) the arm or leg reaches for, the elbows bending back and down and the knees forward towards a marker; `false` takes the
 * chains and balls away again. Move or key a ball to pose the limb (its keys x, y, z are where it is); `s3d.animateIk`
 * sets a chain's weight. Returns each ball's name and where it is – hand.L, hand.R, foot.L, foot.R.
 */
export const humanIk = (api: ScriptApi, id: number, on = true): { name: string; at: Vec3 }[] => {
  const { instance, bones } = skeletonOf(api, id);
  const root = read(instance) ?? { tracks: {} };
  const rig = (root.rig as { poses: unknown[]; ik?: Chain[] } | undefined) ?? { poses: [] };
  const ours = new Set<string>(LIMBS.map((limb) => limb.chain));
  const names = new Set(LIMBS.flatMap((limb) => Object.values(ikNames(id, limb.chain))));
  removeNamed(api, names);
  const chains: Chain[] = (rig.ik ?? []).filter((chain) => !ours.has(chain.name));
  const tracks = Object.fromEntries(Object.entries(root.tracks ?? {}).filter(([channel]) => !ours.has(channel.replace(/^ik\./, ''))));
  if (!on) {
    pluginContext().data.write(ANIMATION_FORMAT, instance, { ...root, tracks, rig: { ...rig, ik: chains } });
    return [];
  }
  const world = (pathTo(api.editor.model.root, id) ?? [instance]).reduce(
    (matrix, step) => matrix.multiply(step.matrix),
    instance.matrix.clone().identity(),
  );
  const e = world.elements;
  const inModel = ([x, y, z]: Vec3): Vec3 => [
    e[0] * x + e[4] * y + e[8] * z + e[12],
    e[1] * x + e[5] * y + e[9] * z + e[13],
    e[2] * x + e[6] * y + e[10] * z + e[14],
  ];
  const pivotOf = (bone: string) => (read(bones.get(bone)!)?.pivot ?? [0, 0, 0]) as Vec3;
  api.material('IK', '#e8590c'); // i18n-ignore – a material's name
  api.material('IK pole', '#495057'); // i18n-ignore – a material's name
  const added: { name: string; at: Vec3 }[] = [];
  for (const limb of LIMBS) {
    const tip = bones.get(limb.tip);
    if (!tip || !bones.has(limb.joint)) {
      continue;
    }
    const { target, pole } = ikNames(id, limb.chain);
    const tail = read(tip)?.bone?.tail ?? pivotOf(limb.tip);
    const joint = pivotOf(limb.joint);
    const at = inModel(tail).map((value) => Math.round(value * 1e4) / 1e4) as Vec3;
    api.sphere(at, 0.045, { name: target, material: 'IK', segments: 12 });
    api.sphere(inModel([joint[0] + limb.pole[0], joint[1] + limb.pole[1], joint[2] + limb.pole[2]]), 0.025, {
      name: pole,
      material: 'IK pole',
      segments: 8,
    });
    chains.push({ name: limb.chain, tip: limb.tip, length: limb.length, target, pole, weight: 1 });
    added.push({ name: target, at });
  }
  pluginContext().data.write(ANIMATION_FORMAT, instance, { ...root, tracks, rig: { ...rig, ik: chains } });
  return added;
};
