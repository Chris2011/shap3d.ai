// Building parametric components: s3d.parametric() makes one from a build function and its parameters, and
// s3d.parametricRebuild() – the script the panel runs when a value changes – builds it again into the same component,
// so every copy follows. Both run inside a script, so a change is one undo step.
// The build function's source is kept with the model: whoever changes a value runs it, like any script. It runs only
// when someone changes a value, never on opening the model, and the panel shows that the component carries code.
import type { Entities, Instance } from '../../../src/core/model';
import type { GroupHandle, ScriptApi } from '../../../src/scripting/api';
import { isFunctionSource, valuesOf, type ParametricData, type ParamSpec, type ParamValues } from './params';
import { pluginContext, t } from './runtime';

type Build = (p: ParamValues) => void;

/** the parametric data of an instance's component, if it has any */
export const parametricOf = (instance: Instance) => pluginContext().data.get<ParametricData>(instance.definition);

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

/** builds into a fresh group and hands its geometry over – a group's own geometry, not a group around it */
const buildFresh = (api: ScriptApi, name: string, build: Build, values: ParamValues) => {
  const fresh: GroupHandle = api.group(name, () => build(values));
  return fresh;
};

/** s3d.parametric – a parametric component from a build function `(p) => { … }` and its parameters */
export const parametric = (api: ScriptApi, name: string, spec: ParamSpec[], build: Build, given: ParamValues = {}): GroupHandle => {
  const code = String(build);
  if (typeof build !== 'function' || !isFunctionSource(code)) {
    throw new Error(t('parametric.errors.notFunction'));
  }
  const values = valuesOf(spec, given);
  const group = buildFresh(api, name, build, values);
  group.inst.definition.isComponent = true;
  pluginContext().data.set(group.inst.definition, { code, spec, values } satisfies ParametricData);
  return group;
};

/** s3d.parametricRebuild – the component of instance `id` built again with `given` values; returns the values used */
export const parametricRebuild = (api: ScriptApi, id: number, given: ParamValues, build: Build): ParamValues => {
  const model = api.editor.model;
  const instance = findInstance(model.root, id);
  const data = instance && parametricOf(instance);
  if (!instance || !data) {
    throw new Error(t('parametric.errors.notParametric'));
  }
  const values = valuesOf(data.spec, given);
  const fresh = buildFresh(api, instance.definition.name, build, values);
  // the new geometry goes into the component itself: every copy follows, the copies keep their places
  instance.definition.entities = fresh.inst.definition.entities;
  api.ents.instances.delete(fresh.inst.id);
  model.definitions.delete(fresh.inst.definition.id);
  pluginContext().data.set(instance.definition, { ...data, values } satisfies ParametricData);
  return values;
};
