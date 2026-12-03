// Dimension a face: the selected flat face becomes a sketch procedure – its lengths can be changed afterwards, its
// straight sides and square corners stay so (core/sketchProcedure.ts).
import type { Editor } from '../editor';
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
