// Dimension a face: the selected flat face becomes a sketch procedure – its lengths can be changed afterwards, its
// straight sides and square corners stay so (core/sketchProcedure.ts). Edit the sketch: its group opened with the face
// flat, to draw lines into and take them away; left again, it is dimensioned anew, keeping what still fits.
import type { Editor } from '../editor';
import type { Instance } from '../../core/model';
import { rebuildProcedure } from '../../core/procedures';
import { sketchAgain, type Point2, type Sketch } from '../../core/sketch';
import { createSketchProcedure, sketchProblem } from '../../core/sketchProcedure';
import { t } from '../../i18n';

/** one face selected, in the open group or the model */
export const canDimensionFace = (editor: Editor) => {
  const selected = editor.selected();
  return selected.length === 1 && selected[0].kind === 'face';
};

export const dimensionFace = (editor: Editor) => {
  const selected = editor.selected();
  if (!canDimensionFace(editor)) {
    editor.toast(t('toast.sketchSelectFace'));
    return;
  }
  const problem = sketchProblem(editor.entities, selected[0].id);
  if (problem) {
    editor.toast(t(problem));
    return;
  }
  let message: string | null = null;
  editor.commit('commands.dimensionFace', () => {
    const made = createSketchProcedure(editor.model, editor.entities, selected[0].id, editor.model.uniqueDefName(t('names.sketch')));
    if (typeof made === 'string') {
      message = made;
      return;
    }
    editor.select([{ kind: 'instance', id: made.id }]);
  });
  if (message) {
    editor.toast(t(message));
  }
};

/** the one sketch selected */
const selectedSketch = (editor: Editor) => {
  const selected = editor.selected();
  const instance = selected.length === 1 && selected[0].kind === 'instance' ? editor.entities.instances.get(selected[0].id) : undefined;
  return instance?.definition.procedure?.kind === 'sketch' ? instance : null;
};

export const canEditSketch = (editor: Editor) => !!selectedSketch(editor);

/** the sketch's group opened, its face built flat */
export const editSketch = (editor: Editor) => {
  const instance = selectedSketch(editor);
  if (!instance) {
    return;
  }
  editor.commit('commands.editSketch', () => {
    instance.definition.procedure!.params.editing = true;
    rebuildProcedure(instance.definition, editor.model);
  });
  editor.enterInstance(instance);
};

/**
 * A sketch being edited, its group left: its one face dimensioned anew (core/sketch.ts sketchAgain) and pulled up again
 * – the sketch as it was when there is not one face.
 */
export const finishSketchEdit = (editor: Editor, instance: Instance) => {
  const procedure = instance.definition.procedure;
  if (procedure?.kind !== 'sketch' || !procedure.params.editing) {
    return;
  }
  const entities = instance.definition.entities;
  const faces = [...entities.faces.values()];
  editor.commit('commands.editSketch', () => {
    delete procedure.params.editing;
    if (faces.length === 1) {
      const inPlane = (loop: number[]) =>
        loop.map((vertex): Point2 => {
          const { x, y } = entities.positionOf(vertex);
          return [x, y];
        });
      const old = JSON.parse(String(procedure.params.sketch)) as Sketch;
      procedure.params.sketch = JSON.stringify(sketchAgain(old, inPlane(faces[0].outer), faces[0].holes.map(inPlane)));
    }
    const error = rebuildProcedure(instance.definition, editor.model);
    if (error) {
      editor.toast(t(error));
    }
  });
  if (faces.length !== 1) {
    editor.toast(t('toast.sketchOneFace'));
  }
};
