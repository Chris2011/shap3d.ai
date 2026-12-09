// Raise or lower a terrain by an exact amount (raise.ts): "Raise / lower exactly…" on a selected terrain asks for the
// radius, then every click on the terrain asks how far to move the ground there – one undo step each, Esc ends.
// s3d.terrainRaise() for scripts.
import * as THREE from 'three';
import { parseLength } from '../../../core/units';
import type { Instance } from '../../../core/model';
import type { Editor, PEvt } from '../../../engine/editor';
import type { Overlay } from '../../../engine/overlay';
import type { GroupHandle, ScriptApi, Pt } from '../../../scripting/api';
import { toVec } from '../../../scripting/points';
import { PointTool } from '../../../tools/base';
import { t } from '../../../i18n';
import { surfaceHeight } from './drape';
import { raiseHeights } from './raise';
import { rebuild } from './stampCommand';
import { cellSize, surfaceGrid, terrainInstance, terrainOf } from './terrainData';

export const RAISE_TOOL = 'terrain.raise';
let radius = 5;
let chosenId: number | null = null;

/** the terrain raised at `point` (in the coordinates the terrain instance sits in) */
const raised = (terrain: Instance, point: THREE.Vector3, size: number, amount: number) => {
  const data = terrainOf(terrain.definition)!;
  const local = point.clone().applyMatrix4(terrain.matrix.clone().invert());
  const { cx, cy } = cellSize(data);
  return {
    data,
    heights: raiseHeights(data.heights, { columns: data.columns, rows: data.rows, cellX: cx, cellY: cy }, local.x, local.y, size, amount),
  };
};

const selectedTerrain = (editor: Editor) =>
  editor
    .selected()
    .flatMap((entityRef) => (entityRef.kind === 'instance' ? [editor.entities.instances.get(entityRef.id)] : []))
    .find((instance) => instance && terrainOf(instance.definition)) ?? null;

export const canRaise = (editor: Editor) => editor.selected().length === 1 && !!selectedTerrain(editor);

/** asks for the radius and starts clicking on the terrain */
export const startRaise = async (editor: Editor) => {
  const terrain = selectedTerrain(editor);
  if (!terrain) {
    editor.toast(t('terrain.raise.select'));
    return;
  }
  const text = await editor.prompt(t('terrain.raise.radiusPrompt'), editor.fmt(radius));
  const size = text == null ? null : parseLength(text, editor.model.settings.units);
  if (size == null || size <= 0) {
    return;
  }
  radius = size;
  chosenId = terrain.id;
  editor.setTool(RAISE_TOOL);
};

/** the tool: a ring of the radius follows the pointer on the terrain; a click asks for the height */
export class RaiseTool extends PointTool {
  id = 'raise'; // registered as terrain.raise
  name = 'terrain.raise.command';
  cursor = 'crosshair';
  private asking = false;

  status() {
    return t('terrain.raise.status', { radius: this.editor.fmt(radius) });
  }

  activate() {
    if (!terrainInstance(this.editor.entities, chosenId)) {
      this.editor.toast(t('terrain.raise.select'));
      this.editor.setTool('select');
    }
  }

  onMove(event: PEvt) {
    this.pick(event, null);
    this.editor.redraw();
  }

  async onDown(event: PEvt) {
    if (event.button !== 0 || this.asking || !terrainInstance(this.editor.entities, chosenId)) {
      return;
    }
    const point = this.editor.toLocal(this.pick(event, null).point);
    this.asking = true;
    const text = await this.editor.prompt(t('terrain.raise.heightPrompt'), this.editor.fmt(1));
    this.asking = false;
    const amount = text == null ? null : parseLength(text, this.editor.model.settings.units);
    if (amount == null || amount === 0) {
      return;
    }
    const terrain = terrainInstance(this.editor.entities, chosenId);
    if (!terrain) {
      return;
    }
    const { data, heights } = raised(terrain, point, radius, amount);
    this.editor.commit('terrain.raise.command', () => rebuild(this.editor, terrain, data, heights));
  }

  draw(overlay: Overlay) {
    this.drawInference(overlay);
    const chosen = terrainInstance(this.editor.entities, chosenId);
    const data = chosen && terrainOf(chosen.definition);
    if (!data || !this.inference) {
      return;
    }
    // the radius as a ring on the ground
    const toTerrain = chosen!.matrix.clone().invert();
    const toWorld = this.editor.contextMatrix.multiply(chosen!.matrix);
    const center = this.editor.toLocal(this.inference.point).applyMatrix4(toTerrain);
    const grid = surfaceGrid(data);
    const ring = Array.from({ length: 48 }, (_, k) => {
      const x = center.x + Math.cos((k / 48) * Math.PI * 2) * radius,
        y = center.y + Math.sin((k / 48) * Math.PI * 2) * radius;
      return new THREE.Vector3(x, y, surfaceHeight(grid, x, y) + 0.02).applyMatrix4(toWorld);
    });
    overlay.polyline(ring, '#2e9b4b', 2, true);
  }
}

/** s3d.terrainRaise – the terrain raised (negative: lowered) at a point by an exact amount; returns the terrain */
export const terrainRaise = (
  api: ScriptApi,
  terrain: GroupHandle,
  point: Pt,
  amount: number | string,
  opts: { radius?: number | string } = {},
) => {
  if (!terrain?.inst || !terrainOf(terrain.inst.definition)) {
    throw new Error(t('terrain.raise.notTerrain'));
  }
  const { data, heights } = raised(terrain.inst, toVec(point), opts.radius != null ? api.length(opts.radius) : 5, api.length(amount));
  rebuild(api.editor, terrain.inst, data, heights);
  return terrain;
};
