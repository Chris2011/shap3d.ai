// The exploded view in the 3D view: the parts of an assembly shown moved apart (display.place) – nothing in the model
// changes; after an edit they are shown apart from where they are now, an undo puts them back. Moving apart and
// together again is eased over a moment.
import { reactive } from 'vue';
import type { Entities, Instance } from '../../../src/core/model';
import type { PluginContext } from '../../../src/plugins/types';
import { ease, explodeOffsets, type Vec } from './explode';
import { THREE } from './runtime';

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

/** shows the parts `amount` apart (0: where they are – the view gives them back) */
export const showExplode = (context: PluginContext, amount: number) => {
  const explode = useExplode();
  if (!shown.length) {
    shown = partsOf(context);
  }
  const boxes = shown.map(boxOf);
  const all = boxes.reduce((sum, box) => sum.union(box), new THREE.Box3());
  // a part right in the middle rises by half the assembly's size
  const lift = all.isEmpty() ? 0 : all.getSize(new THREE.Vector3()).length() / 2;
  const offsets = explodeOffsets(
    boxes.map((box) => box.getCenter(new THREE.Vector3()).toArray() as Vec),
    amount,
    lift,
  );
  shown.forEach((part, index) =>
    context.display.place(part, amount > 0 ? new THREE.Matrix4().makeTranslation(...offsets[index]).multiply(part.matrix) : null),
  );
  explode.amount = amount;
  explode.parts = shown.length;
  if (amount <= 0) {
    shown = [];
  }
};

/** moves the parts to `amount` over 0.8 s */
export const animateExplode = (context: PluginContext, amount: number) => {
  cancelAnimationFrame(frame);
  const from = useExplode().amount;
  const start = performance.now();
  const step = (now: number) => {
    const time = (now - start) / 800;
    showExplode(context, from + (amount - from) * ease(time));
    if (time < 1) {
      frame = requestAnimationFrame(step);
    }
  };
  frame = requestAnimationFrame(step);
};

/** puts every part back at once – when the plugin goes */
export const resetExplode = (context: PluginContext) => {
  cancelAnimationFrame(frame);
  if (shown.length) {
    showExplode(context, 0);
  }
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
