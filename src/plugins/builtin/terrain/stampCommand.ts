// Stamp a group (a building, a terrace) or a face into a terrain: its footprint flat at its bottom, a transition back to
// the terrain around it – a straight slope or eased (stamp.ts). Context menu with the terrain and the footprint
// selected, and s3d.terrainStamp() for scripts.
import * as THREE from 'three';
import { Entities, type Instance } from '../../../core/model';
import { parseLength } from '../../../core/units';
import type { Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi, Pt } from '../../../scripting/api';
import { t } from '../../../i18n';
import { convexHull, stampHeights, type StampMode } from './stamp';
import { settleScattered } from './scattered';
import { bakeTerrain, cellSize, setTerrain, terrainOf, type TerrainData } from './terrainData';

type Point2 = [number, number];
interface Footprint {
  /** outlines in the model's x/y */
  polygons: Point2[][];
  /** the bottom, in the model's z */
  bottom: number;
}

/** the footprint of what lies in `entities` (placed by `matrix`): its downward faces at the bottom, else its hull */
export const footprintOf = (entities: Entities, matrix: THREE.Matrix4): Footprint | null => {
  const faces: THREE.Vector3[][] = [];
  const walk = (ents: Entities, world: THREE.Matrix4) => {
    for (const face of ents.faces.values()) {
      faces.push(face.outer.map((vertex) => ents.positionOf(vertex).clone().applyMatrix4(world)));
    }
    for (const instance of ents.instances.values()) {
      if (!instance.hidden) {
        walk(instance.definition.entities, world.clone().multiply(instance.matrix));
      }
    }
  };
  walk(entities, matrix);
  const all = faces.flat();
  if (all.length < 3) {
    return null;
  }
  const bottom = Math.min(...all.map((point) => point.z));
  // the faces lying flat at the bottom are the outline; a body without one gets its hull
  const flat = faces.filter((loop) => loop.every((point) => Math.abs(point.z - bottom) < 0.01));
  const polygons = flat.length
    ? flat.map((loop) => loop.map((point): Point2 => [point.x, point.y]))
    : [convexHull(all.map((point): Point2 => [point.x, point.y]))];
  return { polygons, bottom };
};

/** the terrain's heights with the footprint stamped in – `world` takes the terrain's coordinates to the model's */
const stamped = (data: TerrainData, world: THREE.Matrix4, footprint: Footprint, offset: number, mode: StampMode) => {
  const toTerrain = world.clone().invert();
  const local = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(toTerrain);
  const polygons = footprint.polygons.map((polygon) =>
    polygon.map(([x, y]): Point2 => {
      const point = local(x, y, footprint.bottom);
      return [point.x, point.y];
    }),
  );
  const height = local(footprint.polygons[0][0][0], footprint.polygons[0][0][1], footprint.bottom).z;
  const { cx, cy } = cellSize(data);
  return stampHeights(data.heights, { columns: data.columns, rows: data.rows, cellX: cx, cellY: cy }, polygons, height, offset, mode);
};

/** the terrain built again with new heights – inside an undo step */
export const rebuild = (editor: Editor, instance: Instance, data: TerrainData, heights: number[]) => {
  const changed = { ...data, heights };
  const entities = new Entities();
  bakeTerrain(entities, changed, editor.model);
  instance.definition.entities = entities;
  setTerrain(instance.definition, changed);
  settleScattered(editor.entities, instance);
};

/** the selected terrain and the selected footprint (another group or a face) */
const stampSelection = (editor: Editor) => {
  const selected = editor.selected();
  const instances = selected.flatMap((entityRef) => (entityRef.kind === 'instance' ? [editor.entities.instances.get(entityRef.id)] : []));
  const terrain = instances.find((instance) => instance && terrainOf(instance.definition));
  if (!terrain) {
    return null;
  }
  const other = instances.find((instance) => instance && instance !== terrain);
  const faceRef = selected.find((entityRef) => entityRef.kind === 'face');
  const context = editor.contextMatrix;
  let footprint: Footprint | null = null;
  if (other) {
    footprint = footprintOf(other.definition.entities, context.clone().multiply(other.matrix));
  } else if (faceRef) {
    const face = editor.entities.faces.get(faceRef.id);
    if (face) {
      const loop = face.outer.map((vertex) => editor.entities.positionOf(vertex).clone().applyMatrix4(context));
      footprint = { polygons: [loop.map((point): Point2 => [point.x, point.y])], bottom: Math.min(...loop.map((point) => point.z)) };
    }
  }
  return footprint && selected.length === 2 ? { terrain, footprint } : null;
};

export const canStamp = (editor: Editor) => !!stampSelection(editor);

/** asks for the width of the transition and stamps – one undo step */
export const stampIntoTerrain = async (editor: Editor, mode: StampMode) => {
  const chosen = stampSelection(editor);
  if (!chosen) {
    editor.toast(t('terrain.stamp.select'));
    return;
  }
  const text = await editor.prompt(t('terrain.stamp.offsetPrompt'), editor.fmt(2));
  const offset = text == null ? null : parseLength(text, editor.model.settings.units);
  if (offset == null || offset < 0) {
    return;
  }
  const { terrain, footprint } = chosen;
  const data = terrainOf(terrain.definition)!;
  editor.commit('terrain.stamp.command', () => {
    rebuild(editor, terrain, data, stamped(data, editor.contextMatrix.multiply(terrain.matrix), footprint, offset, mode));
  });
};

/** s3d.terrainStamp – a group (or an outline of points) stamped into a terrain group; returns the terrain */
export const terrainStamp = (
  api: ScriptApi,
  terrain: GroupHandle,
  shape: GroupHandle | Pt[],
  opts: { offset?: number | string; mode?: StampMode; height?: number | string } = {},
) => {
  const data = terrain?.inst && terrainOf(terrain.inst.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  let footprint: Footprint | null;
  if (Array.isArray(shape)) {
    const points = shape.map((point) => (Array.isArray(point) ? point : [point.x, point.y, point.z]));
    footprint = { polygons: [points.map(([x, y]): Point2 => [x, y])], bottom: Math.min(...points.map((point) => point[2] ?? 0)) };
  } else {
    footprint = footprintOf(shape.inst.definition.entities, shape.inst.matrix);
  }
  if (!footprint) {
    throw new Error(t('terrain.stamp.select'));
  }
  if (opts.height != null) {
    footprint.bottom = api.length(opts.height);
  }
  const offset = opts.offset != null ? api.length(opts.offset) : 2;
  rebuild(api.editor, terrain.inst, data, stamped(data, terrain.inst.matrix, footprint, offset, opts.mode === 'blend' ? 'blend' : 'flare'));
  return terrain;
};
