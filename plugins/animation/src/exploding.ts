// The exploded view in the 3D view: the parts of an assembly shown moved apart (display.place) – nothing in the model
// changes; after an edit they are shown apart from where they are now, an undo puts them back. Moving apart and
// together again is eased over a moment.
import { reactive } from 'vue';
import type { Entities, Instance } from '../../../src/core/model';
import type { PluginContext } from '../../../src/plugins/types';
import { forgetPlace, showFrame } from './apply';
import { objectAnimation, sceneAnimation, writeObject, writeScene } from './data';
import { ease, explodeOffsets, keyOffset, sceneExplode, type SceneExplode, type Vec } from './explode';
import { animationChanged } from './keying';
import { setFrame } from './player';
import { placementOf } from './pose';
import { THREE } from './runtime';
import { pivotOf } from './scene';
import { useAnimationState } from './state';

let state: { amount: number; parts: number } | null = null;
/** how far apart the parts are shown (0–1) and how many there are – made on first use */
export const useExplode = () => (state ??= reactive({ amount: 0, parts: 0 }));

/** the parts shown apart right now (taken when moving apart starts) */
let shown: Instance[] = [];
let frame = 0;

/** the parts of the selection: one group – the groups in it; several groups – those */
export const partsOf = (context: PluginContext) => {
  const editor = context.editor;
  const selected = editor
    .selected()
    .filter((ref) => ref.kind === 'instance')
    .map((ref) => editor.entities.instances.get(ref.id))
    .filter((instance): instance is Instance => !!instance);
  return selected.length === 1 ? [...selected[0].definition.entities.instances.values()] : selected;
};

/** a part's box in its parent's coordinates */
const boxOf = (part: Instance) => part.definition.entities.bounds().clone().applyMatrix4(part.matrix);

/** how far each of the parts is from its place at `amount`, in their parent's coordinates */
const offsetsOf = (parts: Instance[], amount: number) => {
  const boxes = parts.map(boxOf);
  const all = boxes.reduce((sum, box) => sum.union(box), new THREE.Box3());
  // a part right in the middle rises by half the assembly's size
  const lift = all.isEmpty() ? 0 : all.getSize(new THREE.Vector3()).length() / 2;
  return explodeOffsets(
    boxes.map((box) => box.getCenter(new THREE.Vector3()).toArray() as Vec),
    amount,
    lift,
  );
};

/** shows the parts `amount` apart (0: where they are – the view gives them back) */
export const showExplode = (context: PluginContext, amount: number) => {
  const explode = useExplode();
  if (!shown.length) {
    shown = partsOf(context);
  }
  const offsets = offsetsOf(shown, amount);
  shown.forEach((part, index) =>
    context.display.place(part, amount > 0 ? new THREE.Matrix4().makeTranslation(...offsets[index]).multiply(part.matrix) : null),
  );
  explode.amount = amount;
  explode.parts = shown.length;
  if (amount <= 0) {
    // parts with keys go back to where those say
    const keyed = shown.filter(forgetPlace);
    shown = [];
    if (keyed.length) {
      showFrame(useAnimationState().frame);
    }
  }
};

/** moves the parts to `amount` over 0.8 s */
export const animateExplode = (context: PluginContext, amount: number, parts = shown.length ? shown : partsOf(context)) => {
  cancelAnimationFrame(frame);
  const from = useExplode().amount;
  const start = performance.now();
  const step = (now: number) => {
    const time = (now - start) / 800;
    shown = parts;
    showExplode(context, from + (amount - from) * ease(time));
    if (time < 1) {
      frame = requestAnimationFrame(step);
    }
  };
  frame = requestAnimationFrame(step);
};

/** writes the parts' move from where they are at `start` to `amount` apart at `end` (inside an undo step) */
export const writeExplode = (parts: Instance[], amount: number, start: number, end: number) => {
  const offsets = offsetsOf(parts, amount);
  parts.forEach((part, index) => {
    const animation = structuredClone(objectAnimation(part)) ?? { tracks: {} };
    const { x, y, z } = placementOf(part.matrix, pivotOf(part, animation));
    keyOffset(animation.tracks, [x, y, z], offsets[index], start, end);
    writeObject(part, animation);
  });
  const scene = sceneAnimation();
  if (end > scene.end) {
    writeScene({ ...scene, end });
  }
};

/** keys the move to the amount shown: one second from the frame shown on, which then is the move's last */
export const keyExplode = (context: PluginContext, label: string) => {
  const { amount } = useExplode();
  const parts = shown.length ? [...shown] : partsOf(context);
  resetExplode(context);
  const start = Math.round(useAnimationState().frame);
  const end = start + Math.round(sceneAnimation().fps);
  context.editor.commit(label, () => writeExplode(parts, amount, start, end));
  animationChanged();
  setFrame(end);
};

/** puts every part back at once – when the plugin goes */
export const resetExplode = (context: PluginContext) => {
  cancelAnimationFrame(frame);
  if (shown.length) {
    showExplode(context, 0);
  }
};

/** the exploded view as a scene keeps it – undefined while nothing is apart */
export const captureExplode = (): SceneExplode | undefined =>
  shown.length ? { amount: useExplode().amount, parts: shown.map((part) => part.id) } : undefined;

/** every instance of the model, once per component */
const allInstances = (entities: Entities, seen = new Set<Entities>()): Instance[] => {
  if (seen.has(entities)) {
    return [];
  }
  seen.add(entities);
  return [...entities.instances.values()].flatMap((instance) => [instance, ...allInstances(instance.definition.entities, seen)]);
};

/** a scene was chosen: its parts move apart, any others go back; without an exploded view all go together */
export const applyExplode = (context: PluginContext, value: unknown) => {
  const wanted = sceneExplode(value);
  const ids = new Set(wanted?.parts);
  const parts = ids.size ? allInstances(context.editor.model.root).filter((instance) => ids.has(instance.id)) : [];
  if (!wanted || !parts.length) {
    if (shown.length) {
      animateExplode(context, 0);
    }
    return;
  }
  if (shown.length !== parts.length || shown.some((part) => !parts.includes(part))) {
    resetExplode(context);
  }
  animateExplode(context, wanted.amount, parts);
};

/** is the instance still somewhere in the model (an undo brings back copies, not the same objects) */
const inModel = (entities: Entities, instance: Instance): boolean =>
  [...entities.instances.values()].some((child) => child === instance || inModel(child.definition.entities, instance));

/** after a change: the parts shown apart again from where they are now – or, when they are gone, nothing apart */
export const refreshExplode = (context: PluginContext) => {
  if (!shown.length) {
    return;
  }
  if (shown.every((part) => inModel(context.editor.model.root, part))) {
    showExplode(context, useExplode().amount);
    return;
  }
  cancelAnimationFrame(frame);
  shown.forEach((part) => context.display.place(part, null));
  shown = [];
  useExplode().amount = 0;
};
