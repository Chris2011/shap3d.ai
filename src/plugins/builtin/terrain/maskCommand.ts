// Bound a terrain by an outline (as Landshape's mask): with a terrain and a closed loop of edges, faces or a group selected,
// the terrain ends at their outline seen from above; loops inside it become holes. The grid keeps all its heights, so
// the boundary can be changed or taken off again. s3d.terrainMask() for scripts.
import * as THREE from 'three';
import type { Entities, Instance } from '../../../core/model';
import type { Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi, Pt } from '../../../scripting/api';
import { toVec } from '../../../scripting/points';
import { t } from '../../../i18n';
import type { Point3 } from './contours';
import { meshLines } from './formCommand';
import { insideMask, loopsOf, type Point2 } from './stamp';
import { footprintOf, rebuild } from './stampCommand';
import { terrainOf, type TerrainData } from './terrainData';

/** the sides of closed outlines, as lines */
const sides = (loops: Point3[][]) => loops.flatMap((loop) => loop.map((point, index) => [point, loop[(index + 1) % loop.length]]));

/** the outline of what a group holds, as lines: its faces lying flat at the bottom, or its edges when it has no faces */
const groupLines = (entities: Entities, matrix: THREE.Matrix4): Point3[][] => {
  const footprint = footprintOf(entities, matrix);
  return footprint
    ? sides(footprint.polygons.map((polygon) => polygon.map(([x, y]): Point3 => [x, y, footprint.bottom])))
    : meshLines(entities, matrix);
};

/** the closed outlines that lines make, in the terrain's own x/y – null when none lies over it */
const maskFrom = (terrain: Instance, data: TerrainData, lines: Point3[][]) => {
  const toTerrain = terrain.matrix.clone().invert();
  const mask = loopsOf(
    lines.map((line) =>
      line.map((point): Point2 => {
        const { x, y } = new THREE.Vector3(...point).applyMatrix4(toTerrain);
        return [Math.round(x * 1e5) / 1e5, Math.round(y * 1e5) / 1e5];
      }),
    ),
  );
  const over =
    mask.flat().some(([x, y]) => x >= 0 && y >= 0 && x <= data.width && y <= data.depth) ||
    data.heights.some((_, index) =>
      insideMask(
        [((index % (data.columns + 1)) * data.width) / data.columns, (Math.floor(index / (data.columns + 1)) * data.depth) / data.rows],
        mask,
      ),
    );
  return over ? mask : null;
};

/** the one selected terrain and the ids of what else is selected */
export const terrainAndOthers = (editor: Editor) => {
  const selected = editor.selected();
  const isTerrain = ({ kind, id }: (typeof selected)[number]) => {
    const instance = kind === 'instance' && editor.entities.instances.get(id);
    return !!instance && !!terrainOf(instance.definition);
  };
  const terrains = selected.filter(isTerrain);
  return terrains.length === 1
    ? { terrain: editor.entities.instances.get(terrains[0].id)!, others: selected.filter((entityRef) => !isTerrain(entityRef)) }
    : null;
};

export const canMask = (editor: Editor) => !!terrainAndOthers(editor)?.others.length;
export const canUnmask = (editor: Editor) => {
  const chosen = terrainAndOthers(editor);
  return !!chosen && !chosen.others.length && !!terrainOf(chosen.terrain.definition)!.mask;
};

/** the selected terrain ends at the selected outline – one undo step */
export const maskTerrain = (editor: Editor) => {
  const chosen = terrainAndOthers(editor);
  if (!chosen?.others.length) {
    editor.toast(t('terrain.mask.select'));
    return;
  }
  const { terrain, others } = chosen;
  const { entities } = editor;
  const at = (vertex: number) => entities.positionOf(vertex).toArray() as Point3;
  const faces = others.flatMap(({ kind, id }) => (kind === 'face' ? [entities.faces.get(id)!] : []));
  const edges = others.flatMap(({ kind, id }) => (kind === 'edge' ? [entities.edges.get(id)!] : []));
  const groups = others.flatMap(({ kind, id }) => (kind === 'instance' ? [entities.instances.get(id)!] : []));
  const lines = [
    // a face is usually selected together with its edges – then they say the same twice
    ...(faces.length
      ? sides(faces.flatMap((face) => [face.outer, ...face.holes].map((loop) => loop.map(at))))
      : edges.map((edge) => [at(edge.start), at(edge.end)])),
    ...groups.flatMap((group) => groupLines(group.definition.entities, group.matrix)),
  ];
  const data = terrainOf(terrain.definition)!;
  const mask = maskFrom(terrain, data, lines);
  if (!mask) {
    editor.toast(t('terrain.mask.select'));
    return;
  }
  editor.commit('terrain.mask.command', () => rebuild(editor, terrain, { ...data, mask }, data.heights));
};

/** the selected terrain is whole again – one undo step */
export const unmaskTerrain = (editor: Editor) => {
  const terrain = terrainAndOthers(editor)?.terrain;
  const data = terrain && terrainOf(terrain.definition);
  if (data) {
    editor.commit('terrain.mask.removeEntry', () => rebuild(editor, terrain, { ...data, mask: undefined }, data.heights));
  }
};

/** s3d.terrainMask – a terrain bounded by an outline, several of them (inner ones are holes) or a group; null: whole again */
export const terrainMask = (api: ScriptApi, terrain: GroupHandle, outline: Pt[] | Pt[][] | GroupHandle | null) => {
  const data = terrain?.inst && terrainOf(terrain.inst.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  let mask: Point2[][] | null | undefined;
  if (outline) {
    let lines: Point3[][];
    if (Array.isArray(outline)) {
      // [p1, p2, …] or [[p1, p2, …], …] – a point is an array too, of numbers
      const first = outline[0];
      const loops = (Array.isArray(first) && typeof first[0] !== 'number' ? outline : [outline]) as Pt[][];
      lines = sides(loops.map((loop) => loop.map((point) => toVec(point).toArray() as Point3)));
    } else {
      lines = groupLines(outline.inst.definition.entities, outline.inst.matrix);
    }
    mask = maskFrom(terrain.inst, data, lines);
    if (!mask) {
      throw new Error(t('terrain.mask.select'));
    }
  }
  rebuild(api.editor, terrain.inst, { ...data, mask: mask ?? undefined }, data.heights);
  return terrain;
};
