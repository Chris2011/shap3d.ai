// Drape lines onto a terrain (drape.ts): with a terrain and edges selected, the edges are laid onto its surface as new
// edges – cut at every triangle, so a path, a plot border or a road follows the ground. The selected edges stay.
// Context menu, and s3d.terrainDrape() for scripts.
import * as THREE from 'three';
import type { Entities, Instance } from '../../../core/model';
import type { Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi, Pt } from '../../../scripting/api';
import { t } from '../../../i18n';
import { drapeLine } from './drape';
import { cellSize, terrainOf } from './terrainData';

type Point3 = [number, number, number];

/** lines (in the coordinates the terrain instance sits in) laid onto the terrain – in those coordinates again */
const draped = (terrain: Instance, lines: Point3[][]): Point3[][] => {
  const data = terrainOf(terrain.definition)!;
  const { cx, cy } = cellSize(data);
  const grid = { columns: data.columns, rows: data.rows, cellX: cx, cellY: cy, heights: data.heights };
  const toTerrain = terrain.matrix.clone().invert();
  return lines.flatMap((line) =>
    drapeLine(
      grid,
      line.map((point) => {
        const local = new THREE.Vector3(...point).applyMatrix4(toTerrain);
        return [local.x, local.y];
      }),
    ).map((piece) => piece.map((point) => new THREE.Vector3(...point).applyMatrix4(terrain.matrix).toArray() as Point3)),
  );
};

const addLines = (entities: Entities, lines: Point3[][]) => {
  for (const line of lines) {
    for (let index = 0; index < line.length - 1; index++) {
      entities.addLine(new THREE.Vector3(...line[index]), new THREE.Vector3(...line[index + 1]), { detectFaces: false });
    }
  }
};

/** the selected terrain and the selected edges, each edge a line of two points */
const drapeSelection = (editor: Editor) => {
  const selected = editor.selected();
  const terrain = selected
    .flatMap((entityRef) => (entityRef.kind === 'instance' ? [editor.entities.instances.get(entityRef.id)] : []))
    .find((instance) => instance && terrainOf(instance.definition));
  const lines = selected
    .flatMap((entityRef) => (entityRef.kind === 'edge' ? [editor.entities.edges.get(entityRef.id)] : []))
    .filter((edge) => edge !== undefined)
    .map((edge) => [edge.start, edge.end].map((vertex) => editor.entities.positionOf(vertex).toArray() as Point3));
  return terrain && lines.length ? { terrain, lines } : null;
};

export const canDrape = (editor: Editor) => !!drapeSelection(editor);

/** lays the selected edges onto the selected terrain – one undo step */
export const drapeOntoTerrain = (editor: Editor) => {
  const chosen = drapeSelection(editor);
  if (!chosen) {
    editor.toast(t('terrain.drape.select'));
    return;
  }
  const lines = draped(chosen.terrain, chosen.lines);
  if (!lines.length) {
    editor.toast(t('terrain.drape.outside'));
    return;
  }
  editor.commit('terrain.drape.command', () => addLines(editor.entities, lines));
};

/** s3d.terrainDrape – lines of points laid onto a terrain group as edges; returns the draped lines */
export const terrainDrape = (api: ScriptApi, terrain: GroupHandle, lines: Pt[][]) => {
  if (!terrain?.inst || !terrainOf(terrain.inst.definition)) {
    throw new Error(t('terrain.drape.notTerrain'));
  }
  const points = (lines ?? []).map((line) =>
    (line ?? []).map((point): Point3 => (Array.isArray(point) ? [point[0], point[1], point[2] ?? 0] : [point.x, point.y, point.z])),
  );
  const result = draped(terrain.inst, points);
  addLines(api.ents, result);
  return result;
};
