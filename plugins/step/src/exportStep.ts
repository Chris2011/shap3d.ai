// The model (or one group) as a STEP file: every group or component with faces becomes a part, its faces in the
// model's coordinates, coloured by their material (or the group's). What is hidden – by itself or by its tag – stays out.
import type { Entities, Instance } from '../../../src/core/model';
import type { Editor } from '../../../src/engine/editor';
import type { GroupHandle, ScriptApi } from '../../../src/scripting/api';
import { THREE } from './runtime';
import { writeStep, type Point, type StepPart } from './writeStep';

const VERSION = '1.1.0';

/** the parts of `entities` and everything in it, `matrix` taking them to the model's coordinates */
const partsOf = (editor: Editor, entities: Entities, name: string, matrix: InstanceType<typeof THREE.Matrix4>, inherited?: string) => {
  const model = editor.model;
  const hiddenTags = model.hiddenTags();
  const colorOf = (material?: string) => {
    const found = material ? model.materials.find((each) => each.name === material) : undefined;
    return found?.color && /^#[0-9a-f]{6}$/i.test(found.color) ? found.color.toLowerCase() : null;
  };
  const parts: StepPart[] = [];
  const walk = (ents: Entities, partName: string, world: InstanceType<typeof THREE.Matrix4>, material?: string) => {
    const at = (vertex: number) => ents.positionOf(vertex).clone().applyMatrix4(world).toArray() as Point;
    // a mirrored group turns its faces inside out – their loops go the other way round
    const flip = world.determinant() < 0;
    const loop = (vertices: number[]) => (flip ? [...vertices].reverse() : vertices).map(at);
    const faces = [...ents.faces.values()]
      .filter((face) => !face.hidden && !(face.tag && hiddenTags.has(face.tag)))
      .map((face) => ({ outer: loop(face.outer), holes: face.holes.map(loop), color: colorOf(face.material ?? material) }));
    if (faces.length) {
      parts.push({ name: partName, faces });
    }
    for (const instance of ents.instances.values() as Iterable<Instance>) {
      // a procedure's inputs are hidden too – only its result goes out
      if (instance.hidden || (instance.tag && hiddenTags.has(instance.tag))) {
        continue;
      }
      walk(
        instance.definition.entities,
        instance.name || instance.definition.name,
        world.clone().multiply(instance.matrix),
        instance.material ?? material,
      );
    }
  };
  walk(entities, name, matrix, inherited);
  return parts;
};

const stepOf = (parts: StepPart[], name: string) =>
  writeStep(parts, { name, application: `Shap3D.ai STEP plugin ${VERSION}`, date: new Date().toISOString().slice(0, 19) });

/** the whole model as STEP text (the exporter) */
export const exportStep = (editor: Editor) => {
  const name = editor.model.name || 'model';
  return stepOf(partsOf(editor, editor.model.root, name, new THREE.Matrix4()), name).text;
};

/** s3d.stepText – the model's STEP text, or that of one group (in the model's coordinates) */
export const stepText = (api: ScriptApi, group?: GroupHandle) => {
  if (!group) {
    return exportStep(api.editor);
  }
  const { inst } = group;
  const name = inst.name || inst.definition.name;
  // shortcut: a group made inside another group of the same script is taken as lying in the open group – its parent's
  // place is left out then; upgrade when scripts need that (walk up from the handle's parent)
  const world = api.editor.contextMatrix.multiply(inst.matrix);
  return stepOf(partsOf(api.editor, inst.definition.entities, name, world, inst.material), name).text;
};
