// Flip the diagonal of a terrain cell (as SketchUp's Sandbox "Flip Edge"): each cell of the grid is two triangles, and
// which diagonal splits it decides whether a saddle becomes a ridge or a valley. "Flip edges" on a selected terrain
// shows the cell under the pointer – its diagonal now in red, the other one in green – and a click turns it; one undo
// step each, Esc ends. s3d.terrainFlip() for scripts.
import * as THREE from 'three';
import type { Instance } from '../../../core/model';
import type { Editor, PEvt } from '../../../engine/editor';
import type { Overlay } from '../../../engine/overlay';
import type { GroupHandle, ScriptApi, Pt } from '../../../scripting/api';
import { toVec } from '../../../scripting/points';
import { PointTool } from '../../../tools/base';
import { t } from '../../../i18n';
import { cellAround, mainDiagonal, toggleFlip } from './drape';
import { rebuild } from './stampCommand';
import { surfaceGrid, terrainInstance, terrainOf, type TerrainData } from './terrainData';

export const FLIP_TOOL = 'terrain.flip';
let chosenId: number | null = null;

/** the cell (i, j – in coarse ground the block of 2 × 2) under a point in the coordinates the terrain instance sits in – null beside the terrain */
const cellAt = (terrain: Instance, data: TerrainData, point: THREE.Vector3) => {
  const local = point.clone().applyMatrix4(terrain.matrix.clone().invert());
  const i = Math.floor(local.x / (data.width / data.columns)),
    j = Math.floor(local.y / (data.depth / data.rows));
  return i >= 0 && j >= 0 && i < data.columns && j < data.rows ? cellAround(surfaceGrid(data), i, j) : null;
};

/** the terrain with the cells under `points` turned – the same terrain when none lies on it */
const flippedAt = (terrain: Instance, points: THREE.Vector3[]) => {
  const data = terrainOf(terrain.definition)!;
  let flipped = data.flipped ?? [];
  for (const point of points) {
    const cell = cellAt(terrain, data, point);
    if (cell) {
      flipped = toggleFlip(flipped, cell.j * data.columns + cell.i);
    }
  }
  return { data: { ...data, flipped }, changed: flipped !== (data.flipped ?? []) };
};

const selectedTerrain = (editor: Editor) => {
  const selected = editor.selected();
  const instance = selected.length === 1 && selected[0].kind === 'instance' ? editor.entities.instances.get(selected[0].id) : undefined;
  return instance && terrainOf(instance.definition) ? instance : null;
};

export const canFlip = (editor: Editor) => !!selectedTerrain(editor);

/** starts clicking on the selected terrain's cells */
export const startFlip = (editor: Editor) => {
  chosenId = selectedTerrain(editor)?.id ?? null;
  if (chosenId == null) {
    editor.toast(t('terrain.flip.select'));
    return;
  }
  editor.setTool(FLIP_TOOL);
};

/** the tool: the cell under the pointer shows both diagonals, a click turns it */
export class FlipTool extends PointTool {
  id = 'flip'; // registered as terrain.flip
  name = 'terrain.flip.command';
  cursor = 'crosshair';

  status() {
    return t('terrain.flip.status');
  }

  activate() {
    if (!terrainInstance(this.editor.entities, chosenId)) {
      this.editor.toast(t('terrain.flip.select'));
      this.editor.setTool('select');
    }
  }

  onMove(event: PEvt) {
    this.pick(event, null);
    this.editor.redraw();
  }

  onDown(event: PEvt) {
    const terrain = terrainInstance(this.editor.entities, chosenId);
    if (event.button !== 0 || !terrain) {
      return;
    }
    const { data, changed } = flippedAt(terrain, [this.editor.toLocal(this.pick(event, null).point)]);
    if (changed) {
      this.editor.commit('terrain.flip.command', () => rebuild(this.editor, terrain, data, data.heights));
    }
  }

  draw(overlay: Overlay) {
    const chosen = terrainInstance(this.editor.entities, chosenId);
    const data = chosen && terrainOf(chosen.definition);
    if (!data || !this.inference) {
      return;
    }
    const cell = cellAt(chosen!, data, this.editor.toLocal(this.inference.point));
    if (!cell) {
      return;
    }
    const grid = surfaceGrid(data);
    const toWorld = this.editor.contextMatrix.multiply(chosen!.matrix);
    const corner = (di: number, dj: number) =>
      new THREE.Vector3(
        (cell.i + di * cell.size) * grid.cellX,
        (cell.j + dj * cell.size) * grid.cellY,
        grid.heights[(cell.j + dj * cell.size) * (data.columns + 1) + cell.i + di * cell.size] + 0.03,
      ).applyMatrix4(toWorld);
    const main = [corner(0, 0), corner(1, 1)],
      other = [corner(1, 0), corner(0, 1)];
    const now = mainDiagonal(grid, cell.i, cell.j);
    overlay.polyline([corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)], '#1f6fbf', 1, true);
    overlay.polyline(now ? main : other, '#c62828', 3, false);
    overlay.polyline(now ? other : main, '#2e9b4b', 2, false);
  }
}

/** s3d.terrainFlip – the diagonals of the cells under one or more points turned; returns the terrain */
export const terrainFlip = (api: ScriptApi, terrain: GroupHandle, points: Pt | Pt[]) => {
  if (!terrain?.inst || !terrainOf(terrain.inst.definition)) {
    throw new Error(t('terrain.flip.notTerrain'));
  }
  const list = Array.isArray(points) && (Array.isArray(points[0]) || typeof points[0] === 'object') ? (points as Pt[]) : [points as Pt];
  const { data, changed } = flippedAt(
    terrain.inst,
    list.map((point) => toVec(point)),
  );
  if (changed) {
    rebuild(api.editor, terrain.inst, data, data.heights);
  }
  return terrain;
};
