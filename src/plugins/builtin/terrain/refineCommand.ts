// Add detail to a terrain (refineGrid in drape.ts): twice the cells on each side, the shape unchanged – for finer
// sculpting, stamping and draping. Context menu of a selected terrain, and s3d.terrainRefine() for scripts.
import type { Instance } from '../../../core/model';
import type { Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi, Pt } from '../../../scripting/api';
import { toVec } from '../../../scripting/points';
import { t } from '../../../i18n';
import { isCoarse, refineAround, refineGrid, surfaceHeight } from './drape';
import { rebuild } from './stampCommand';
import { surfaceGrid, terrainOf } from './terrainData';

/** the terrain with twice the cells, as data to rebuild it with – null at the limit */
const refined = (terrain: Instance) => {
  const data = terrainOf(terrain.definition)!;
  if (data.detail) {
    // coarse ground becomes fine, with the heights it shows
    const { columns, rows } = data;
    const grid = surfaceGrid(data);
    const heights = data.heights.map((_, index) =>
      surfaceHeight(grid, (index % (columns + 1)) * grid.cellX, Math.floor(index / (columns + 1)) * grid.cellY),
    );
    const flipped = data.flipped?.filter((cell) => !isCoarse(grid, cell % columns, Math.floor(cell / columns)));
    return { data: { ...data, columns, rows, flipped, detail: undefined }, heights };
  }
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

/** s3d.terrainRefine – twice the cells on a terrain group, everywhere or only around a point; returns the terrain */
export const terrainRefine = (api: ScriptApi, terrain: GroupHandle, opts: { at?: Pt; radius?: number | string } = {}) => {
  const data = terrain?.inst && terrainOf(terrain.inst.definition);
  if (!data) {
    throw new Error(t('terrain.refine.notTerrain'));
  }
  if (opts.at) {
    const { x, y } = toVec(opts.at).applyMatrix4(terrain.inst.matrix.clone().invert());
    const finer = refineAround(surfaceGrid(data), x, y, opts.radius != null ? api.length(opts.radius) : 5);
    if (!finer) {
      throw new Error(t('terrain.refine.brushLimit'));
    }
    const { columns, rows, heights, flipped, detail } = finer;
    rebuild(api.editor, terrain.inst, { ...data, columns, rows, flipped, detail }, heights);
    return terrain;
  }
  const fine = refined(terrain.inst);
  if (!fine) {
    throw new Error(t('terrain.refine.limit'));
  }
  rebuild(api.editor, terrain.inst, fine.data, fine.heights);
  return terrain;
};
