// Building humans: s3d.human() makes one from the macro values, s3d.humanRebuild() – the script the panel runs when a
// slider moves – shapes it again in the same group. Both run inside a script, so a change is one undo step. The values
// live on the group's definition (plugin data), like the terrain's grid.
import type { Entities, Instance } from '../../../src/core/model';
import type { GroupHandle, Pt, ScriptApi } from '../../../src/scripting/api';
import { readHumanData, shapeHuman, unpack, type HumanData } from './data';
import { ageOf, targetWeights, valuesOf, type HumanValues } from './macro';
import { pluginContext, t } from './runtime';

export interface HumanStore {
  values: HumanValues;
}

/** the human's values, if the instance is one */
export const humanOf = (instance: Instance) => pluginContext().data.get<HumanStore>(instance.definition);

// ---------------------------------------------------------------- the body data, read once
let data: HumanData | null = null;
let failed: Error | null = null;
let loading: Promise<HumanData> | null = null;
/** starts reading the body data (some MB, unpacked in the browser) – the same promise every time */
export const loadHumanData = () =>
  (loading ??= (async () => {
    const packed = pluginContext().assets.blob('makehuman.s3dh');
    if (!packed) {
      throw new Error(t('humans.errors.noData'));
    }
    return (data = readHumanData(await unpack(packed)));
  })().catch((error: Error) => {
    failed = error;
    throw error;
  }));
export const humanDataReady = () => !!data;

/** the data – or, while it is read, an error a script waits on (retryAfter) and runs again */
const dataNow = () => {
  if (data) {
    return data;
  }
  if (failed) {
    throw failed;
  }
  const error = new Error(t('humans.errors.loading')) as Error & { retryAfter?: Promise<unknown> };
  error.retryAfter = loadHumanData();
  throw error;
};

// ---------------------------------------------------------------- skin and mesh
const SKINS = { african: [0x5c, 0x3a, 0x2a], asian: [0xd8, 0xaa, 0x84], caucasian: [0xec, 0xc4, 0xab] } as const;
/** a skin colour from the origins – one plain colour until skins come (step 4) */
export const skinOf = (values: HumanValues) => {
  const channel = (k: number) =>
    Math.round(SKINS.african[k] * values.african + SKINS.asian[k] * values.asian + SKINS.caucasian[k] * values.caucasian);
  return '#' + [0, 1, 2].map((k) => channel(k).toString(16).padStart(2, '0')).join('');
};

/** the shaped body into `entities`, smooth, in its skin */
const buildBody = (entities: Entities, values: HumanValues) => {
  const body = dataNow();
  const positions = shapeHuman(body, targetWeights(values));
  const context = pluginContext();
  const colour = skinOf(values);
  const skin = context.materials.ensure(`${t('humans.skin')} ${colour}`, { color: colour });
  const vertices: [number, number, number][] = [];
  for (let k = 0; k < positions.length; k += 3) {
    vertices.push([positions[k], positions[k + 1], positions[k + 2]]);
  }
  const faces: number[][] = [];
  for (let k = 0; k < body.triangles.length; k += 3) {
    faces.push([body.triangles[k], body.triangles[k + 1], body.triangles[k + 2]]);
  }
  context.meshes.build(entities, { vertices, faces, faceMaterials: faces.map(() => skin) }, { smooth: 60 });
};

/** values given to a script: 0…1 each, or `years` for the age */
type GivenValues = Partial<Record<keyof HumanValues, number>> & { years?: number };
const fromScript = (given: GivenValues = {}) => valuesOf({ ...given, ...(given.years != null ? { age: ageOf(given.years) } : {}) });

/** s3d.human – a human group standing at `at` (default the origin), facing −y; returns it */
export const human = (api: ScriptApi, given: GivenValues = {}, opts: { at?: Pt; name?: string } = {}): GroupHandle => {
  const values = fromScript(given);
  dataNow();
  const group = api.group(opts.name ?? t('humans.name'), (inner) => buildBody(inner.ents, values));
  pluginContext().data.set(group.inst.definition, { values } satisfies HumanStore);
  return opts.at ? group.move(opts.at) : group;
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

/** s3d.humanRebuild – the human of instance `id` shaped again with `given` values (the rest kept); returns them */
export const humanRebuild = (api: ScriptApi, id: number, given: GivenValues = {}): HumanValues => {
  const instance = findInstance(api.editor.model.root, id);
  const store = instance && humanOf(instance);
  if (!instance || !store) {
    throw new Error(t('humans.errors.notHuman'));
  }
  const values = fromScript({ ...store.values, ...given });
  const fresh = api.group(instance.definition.name, (inner) => buildBody(inner.ents, values));
  // the new body goes into the human's own definition: it keeps its place, its name and its copies
  instance.definition.entities = fresh.inst.definition.entities;
  api.ents.instances.delete(fresh.inst.id);
  api.editor.model.definitions.delete(fresh.inst.definition.id);
  pluginContext().data.set(instance.definition, { values } satisfies HumanStore);
  return values;
};
