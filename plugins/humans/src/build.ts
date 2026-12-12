// Building humans: s3d.human() makes one from the macro values and the detail sliders, s3d.humanRebuild() – the script
// the panel runs when a slider moves – shapes it again in the same group. Both run inside a script, so a change is one
// undo step. The values live on the group's definition (plugin data), like the terrain's grid. s3d.humanMhm() and
// s3d.humanToMhm() read and write MakeHuman's .mhm files.
import type { Entities, Instance } from '../../../src/core/model';
import type { GroupHandle, Pt, ScriptApi } from '../../../src/scripting/api';
import { readHumanData, shapeHuman, unpack, type HumanData } from './data';
import { detailWeights, fromMhm, keepModifiers, toMhm, type Modifiers } from './details';
import { ageOf, targetWeights, valuesOf, type HumanValues } from './macro';
import SLIDERS from './sliders.json';
import { pluginContext, t } from './runtime';

export interface HumanStore {
  values: HumanValues;
  /** the detail sliders that are not at their default */
  modifiers?: Modifiers;
}

/** every detail slider by tab and group, as MakeHuman lists them (src/sliders.json, made by tools/convert.mjs) */
export const TABS = SLIDERS as { tab: string; groups: { group: string; sliders: { mod: string; label: string }[] }[] }[];
export const KNOWN = new Set(TABS.flatMap(({ groups }) => groups.flatMap(({ sliders }) => sliders.map(({ mod }) => mod))));

/** the human's values, if the instance is one */
export const humanOf = (instance: Instance) => pluginContext().data.get<HumanStore>(instance.definition);

// ---------------------------------------------------------------- the body data, read once
let data: HumanData | null = null;
let failed: Error | null = null;
let loading: Promise<HumanData> | null = null;
/** starts reading the body data (some MB, unpacked in the browser) – the same promise every time */
export const loadHumanData = () =>
  (loading ??= (async () => {
    const [body, details] = ['makehuman.s3dh', 'details.s3dh'].map((file) => pluginContext().assets.blob(file));
    if (!body || !details) {
      throw new Error(t('humans.errors.noData'));
    }
    const read = readHumanData(await unpack(body));
    // the detail file carries targets only
    for (const [name, target] of readHumanData(await unpack(details)).targets) {
      read.targets.set(name, target);
    }
    return (data = read);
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
const buildBody = (entities: Entities, values: HumanValues, modifiers: Modifiers) => {
  const body = dataNow();
  const positions = shapeHuman(body, { ...targetWeights(values), ...detailWeights(modifiers, values) });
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

/** values given to a script: 0…1 each, or `years` for the age; `modifiers` the detail sliders by name */
type GivenValues = Partial<Record<keyof HumanValues, number>> & { years?: number; modifiers?: Record<string, number> };
const fromScript = (given: GivenValues = {}) => valuesOf({ ...given, ...(given.years != null ? { age: ageOf(given.years) } : {}) });

/** s3d.human – a human group standing at `at` (default the origin), facing −y; returns it */
export const human = (api: ScriptApi, given: GivenValues = {}, opts: { at?: Pt; name?: string } = {}): GroupHandle => {
  const values = fromScript(given);
  const modifiers = keepModifiers(given.modifiers, KNOWN);
  dataNow();
  const group = api.group(opts.name ?? t('humans.name'), (inner) => buildBody(inner.ents, values, modifiers));
  pluginContext().data.set(group.inst.definition, { values, modifiers } satisfies HumanStore);
  return opts.at ? group.move(opts.at) : group;
};

/** s3d.humanMhm – a human from the text of a MakeHuman .mhm file (its body; clothes, skin … come later); returns it */
export const humanMhm = (api: ScriptApi, text: string, opts: { at?: Pt; name?: string } = {}): GroupHandle => {
  const read = fromMhm(String(text ?? ''));
  return human(api, { ...read.values, modifiers: read.modifiers }, { name: read.name || undefined, ...opts });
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
  const modifiers = keepModifiers({ ...store.modifiers, ...given.modifiers }, KNOWN);
  const fresh = api.group(instance.definition.name, (inner) => buildBody(inner.ents, values, modifiers));
  // the new body goes into the human's own definition: it keeps its place, its name and its copies
  instance.definition.entities = fresh.inst.definition.entities;
  api.ents.instances.delete(fresh.inst.id);
  api.editor.model.definitions.delete(fresh.inst.definition.id);
  pluginContext().data.set(instance.definition, { values, modifiers } satisfies HumanStore);
  return values;
};

/** s3d.humanToMhm – the human of instance `id` as the text of an .mhm file */
export const humanToMhm = (api: ScriptApi, id: number): string => {
  const instance = findInstance(api.editor.model.root, id);
  const store = instance && humanOf(instance);
  if (!instance || !store) {
    throw new Error(t('humans.errors.notHuman'));
  }
  return toMhm(instance.name || instance.definition.name, store.values, store.modifiers ?? {});
};
