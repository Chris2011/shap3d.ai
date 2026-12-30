import type { Editor } from '../../../src/engine/editor';
import { addBrick } from './bricks';
import { modelProblem, openModelFile } from './models';
import { t } from './runtime';
import { PITCH } from './shapes';

/** studs left free beside what the model holds already */
const GAP = 2;

/** a model file from the app's import or dropped on it: placed on the ground at once, beside what is there */
export const importModelFile = async (file: File, editor: Editor) => {
  const statusBefore = editor.ui.status;
  const showProgress = (files: number) => (editor.ui.status = t('bricks.models.loading', { title: file.name, files }));
  showProgress(0);
  try {
    const spec = await openModelFile(file, new AbortController().signal, ({ files }) => showProgress(files));
    if (!spec.placements.length) {
      throw new Error('noGeometry');
    }
    editor.commit('bricks.undo.place', () => {
      const around = editor.model.bounds();
      const x = around.isEmpty() ? 0 : Math.ceil(around.max.x / PITCH) + GAP + spec.w / 2;
      const { id } = addBrick(spec.id, { at: [x, 0], level: 0 });
      editor.select([{ kind: 'instance', id }]);
    });
    editor.zoomExtents();
    if (spec.missing) {
      editor.toast(t('bricks.models.missing', { count: spec.missing }));
    }
  } catch (error) {
    throw new Error(modelProblem(error));
  } finally {
    editor.ui.status = statusBefore;
  }
};
