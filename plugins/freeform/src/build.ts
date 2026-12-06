// Freeform bodies in the model: a group whose geometry is its control cage smoothed – the cage and the level are kept
// with the group (plugin data), so the level can change and the body is built again. s3d.freeform(),
// s3d.freeformLevel() and s3d.freeformToMesh() run inside a script, so each change is one undo step.
import type { Entities, Instance } from '../../../src/core/model';
import type { GroupHandle, ScriptApi } from '../../../src/scripting/api';
import { pluginContext, t } from './runtime';
import { CAGE_KINDS, MAX_LEVEL, cageOf, subdivide, triangles, type Cage, type CageKind, type CageSizes, type Point } from './subd';

/** what a freeform group keeps: its control cage (in the group's coordinates) and how often it is smoothed */
export interface FreeformData {
  cage: Cage;
  level: number;
}

/** smoothed edges flatter than this are drawn soft, so the body looks round; the bare cage keeps its edges */
const SOFT_ANGLE = 50;

export const freeformOf = (instance: Instance) => pluginContext().data.get<FreeformData>(instance.definition);

const levelOf = (level: number) => Math.max(0, Math.min(MAX_LEVEL, Math.round(Number(level) || 0)));

/** the smoothed cage as faces in `entities` */
const fill = (entities: Entities, data: FreeformData) =>
  pluginContext().meshes.build(entities, triangles(subdivide(data.cage, data.level)), { smooth: data.level ? SOFT_ANGLE : 0 });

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

/** a freeform group given as its handle or its instance's id */
const freeformTarget = (api: ScriptApi, target: GroupHandle | number) => {
  const instance = typeof target === 'number' ? findInstance(api.editor.model.root, target) : target?.inst;
  const data = instance && freeformOf(instance);
  if (!instance || !data) {
    throw new Error(t('freeform.errors.notFreeform'));
  }
  return { instance, data };
};

export type FreeformOptions = { at?: Point; level?: number; name?: string } & { [size in keyof CageSizes]?: number | string };

/** s3d.freeform – a box, cylinder or sphere as a freeform body standing on `at`, smoothed `level` times (default 2) */
export const freeform = (api: ScriptApi, kind: CageKind, options: FreeformOptions = {}): GroupHandle => {
  if (!CAGE_KINDS.includes(kind)) {
    throw new Error(t('freeform.errors.kind', { kind: String(kind), kinds: CAGE_KINDS.join(', ') }));
  }
  const { at = [0, 0, 0], level = 2, name, ...sizes } = options;
  const lengths: CageSizes = Object.fromEntries(
    Object.entries(sizes).map(([key, value]) => [key, key === 'segments' ? Number(value) : api.length(value as number | string)]),
  );
  const data: FreeformData = { cage: cageOf(kind, lengths), level: levelOf(level) };
  const group = api.group(name ?? t(`freeform.kinds.${kind}`), () => fill(api.ents, data));
  group.move(at);
  pluginContext().data.set(group.inst.definition, data);
  return group;
};

/** s3d.freeformLevel – the freeform group smoothed `level` times (0–4), built again; returns the level */
export const freeformLevel = (api: ScriptApi, target: GroupHandle | number, level: number) => {
  const { instance, data } = freeformTarget(api, target);
  const changed: FreeformData = { ...data, level: levelOf(level) };
  // built in a fresh group, its faces handed over – every copy of a component follows
  const fresh = api.group(instance.definition.name, () => fill(api.ents, changed));
  instance.definition.entities = fresh.inst.definition.entities;
  api.ents.instances.delete(fresh.inst.id);
  api.editor.model.definitions.delete(fresh.inst.definition.id);
  pluginContext().data.set(instance.definition, changed);
  return changed.level;
};

/** s3d.freeformToMesh – the freeform group stays as it looks, a plain group of faces without its cage */
export const freeformToMesh = (api: ScriptApi, target: GroupHandle | number) => {
  const { instance } = freeformTarget(api, target);
  pluginContext().data.set(instance.definition, undefined);
};
