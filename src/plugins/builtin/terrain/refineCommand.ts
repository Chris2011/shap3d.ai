// Add detail to a terrain (refineGrid in drape.ts): twice the cells on each side, the shape unchanged – for finer
// sculpting, stamping and draping. Context menu of a selected terrain, and s3d.terrainRefine() for scripts.
import type { Instance } from '../../../core/model';
import type { Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi } from '../../../scripting/api';
import { t } from '../../../i18n';
import { refineGrid } from './drape';
import { rebuild } from './stampCommand';
import { surfaceGrid, terrainOf } from './terrainData';

/** the terrain with twice the cells, as data to rebuild it with – null at the limit */
const refined = (terrain: Instance) => {
  const data = terrainOf(terrain.definition)!;
  const fine = refineGrid(surfaceGrid(data));
  // flips do not carry over: on the fine grid the default diagonals already lie on the same planes
  return fine && { data: { ...data, columns: fine.columns, rows: fine.rows, flipped: undefined }, heights: fine.heights };
};

const selectedTerrain = (editor: Editor) => {
  const selected = editor.selected();
  const instance = selected.length === 1 && selected[0].kind === 'instance' ? editor.entities.instances.get(selected[0].id) : undefined;
  return instance && terrainOf(instance.definition) ? instance : null;
};

export const canRefine = (editor: Editor) => !!selectedTerrain(editor);

/** twice the cells on the selected terrain – one undo step */
export const refineTerrain = (editor: Editor) => {
  const terrain = selectedTerrain(editor);
  if (!terrain) {
    editor.toast(t('terrain.refine.select'));
    return;
  }
  const fine = refined(terrain);
  if (!fine) {
    editor.toast(t('terrain.refine.limit'));
    return;
  }
  editor.commit('terrain.refine.command', () => rebuild(editor, terrain, fine.data, fine.heights));
  editor.toast(t('terrain.refine.done', { columns: fine.data.columns, rows: fine.data.rows }));
};

/** s3d.terrainRefine – twice the cells on a terrain group; returns the terrain */
export const terrainRefine = (api: ScriptApi, terrain: GroupHandle) => {
  if (!terrain?.inst || !terrainOf(terrain.inst.definition)) {
    throw new Error(t('terrain.refine.notTerrain'));
  }
  const fine = refined(terrain.inst);
  if (!fine) {
    throw new Error(t('terrain.refine.limit'));
  }
  rebuild(api.editor, terrain.inst, fine.data, fine.heights);
  return terrain;
};
