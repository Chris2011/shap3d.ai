// Binds the body of every human with a skeleton to its bones (display.skin) – after it is built, opened or undone:
// the model's revision is watched, and a human is bound again only when its group holds other geometry than before.
import type { Entities, Instance } from '../../../src/core/model';
import { bodyPieces, humanOf, keepGarments } from './build';
import { pluginContext } from './runtime';
import type { LaidStrand } from './muscles';
import { muscleShapes, skinBinding } from './skeleton';

const bound = new Map<Instance, Entities>();
/** the muscles laid into a human's group – for the anatomy tool */
const laid = new WeakMap<Entities, LaidStrand[]>();
export const strandsIn = (entities: Entities) => laid.get(entities) ?? [];
let waiting = false;
/** humans whose muscles still have to be worked out, and the timer for it */
const unswollen = new Map<Instance, () => void>();
let timer: ReturnType<typeof setTimeout> | undefined;

/** every human with a skeleton in the model, also inside groups */
export const rigged = () => {
  const found: Instance[] = [];
  const walk = (entities: Entities) => {
    for (const instance of entities.instances.values()) {
      if (humanOf(instance)?.rig) {
        found.push(instance);
      } else {
        walk(instance.definition.entities);
      }
    }
  };
  walk(pluginContext().editor.model.root);
  return found;
};

export const bindSkins = () => {
  const context = pluginContext();
  const humans = rigged();
  for (const instance of [...bound.keys()]) {
    if (!humans.includes(instance)) {
      context.display.skin(instance, null);
      bound.delete(instance);
    }
  }
  for (const instance of humans) {
    if (bound.get(instance) === instance.definition.entities) {
      continue;
    }
    const store = humanOf(instance)!;
    try {
      const entities = instance.definition.entities;
      const { pieces, muscles } = bodyPieces(
        store.values,
        store.modifiers ?? {},
        store.look ?? {},
        keepGarments(store.clothes),
        store.proxy,
        store.muscles,
        store.hair,
      );
      const binding = skinBinding(entities, pieces);
      context.display.skin(instance, binding);
      bound.set(instance, entities);
      // the muscles take a moment: they follow once nothing has changed for a while, so sliders stay quick
      if (binding) {
        unswollen.set(instance, () => {
          if (bound.get(instance) === entities && instance.definition.entities === entities) {
            laid.set(entities, muscles().strands);
            const shapes = muscleShapes(entities, binding, strandsIn(entities), store.values.muscle);
            context.display.skin(instance, { ...binding, shapes });
          }
        });
      }
    } catch (error) {
      // data, clothes or the skeleton still being read: once they are, bind again
      const later = (error as { retryAfter?: Promise<unknown> }).retryAfter;
      if (later && !waiting) {
        waiting = true;
        later.then(
          () => {
            waiting = false;
            bindSkins();
          },
          () => (waiting = false),
        );
      }
    }
  }
  if (unswollen.size) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      const ready = [...unswollen.values()];
      unswollen.clear();
      ready.forEach((swell) => swell());
    }, 400);
  }
};

/** forgets what was bound – the app takes the plugin's skins back itself when it stops */
export const forgetSkins = () => {
  clearTimeout(timer);
  unswollen.clear();
  bound.clear();
};
