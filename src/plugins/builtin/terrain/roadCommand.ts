// Roads (road.ts): with a terrain and a path of edges selected, the ground is graded along the path – level across the
// road, sloping back to its own height beside it – and a roadway group lies on it. Right after, width and side typed
// into the measurements box ("6; 2") make it again, as one undo step. s3d.terrainRoad() for scripts.
import * as THREE from 'three';
import { Entities, type Instance } from '../../../core/model';
import { parseLengthList } from '../../../core/units';
import { Tool, type Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi, Pt } from '../../../scripting/api';
import { toVec } from '../../../scripting/points';
import { t } from '../../../i18n';
import type { Point3 } from './contours';
import { drapeLine, surfaceHeight } from './drape';
import { drapeSelection } from './drapeCommand';
import { LIFT, chainLines, densify, evenOut, gradeRoad, roadEdges, roundCorners } from './road';
import { rebuild } from './stampCommand';
import { ensureMat, surfaceGrid, terrainInstance, terrainOf, type TerrainData } from './terrainData';

export const ROAD_TOOL = 'terrain.road';
const LABEL = 'terrain.road.command';
/** the last width of the roadway and of the slope beside it */
const size = { width: 6, side: 2 };

/** the graded heights and the roadways' edges for paths in the terrain's x/y; null when none lies over it */
const plan = (data: TerrainData, paths: Point3[][], width: number, side: number) => {
  const grid = surfaceGrid(data);
  const cell = Math.max(grid.cellX, grid.cellY);
  let heights = data.heights;
  const driven: Point3[][] = [];
  for (const path of paths) {
    // a road crossing one made before takes its height from that one
    const ground = { ...grid, heights };
    const round = roundCorners(path, width).map(([x, y]): [number, number] => [x, y]);
    for (const piece of drapeLine(ground, round)) {
      const way = evenOut(densify(piece, cell / 2), Math.max(width, 2 * cell));
      // level one cell beyond the roadway: the triangles at its edge would rise through it
      heights = gradeRoad(heights, grid, way, width / 2 + cell, side);
      driven.push(way);
    }
  }
  if (!driven.length) {
    return null;
  }
  const ground = { ...grid, heights };
  return { heights, edges: driven.map((way) => roadEdges(way, width, (x, y) => surfaceHeight(ground, x, y))) };
};

/** the roadways as bodies: the top, its sides like a kerb, and a bottom in the ground */
const addRoadway = (entities: Entities, edges: ReturnType<typeof roadEdges>[], material: string) => {
  for (const { left, right } of edges) {
    const ids = (points: Point3[], down: number) => points.map(([x, y, z]) => entities.addVertex(new THREE.Vector3(x, y, z - down)));
    const [topLeft, topRight, lowLeft, lowRight] = [ids(left, 0), ids(right, 0), ids(left, 3 * LIFT), ids(right, 3 * LIFT)];
    const add = (...loop: number[]) => entities.createFaceRaw(loop, [], { material, backMaterial: material });
    const last = left.length - 1;
    for (let index = 0; index < last; index++) {
      const next = index + 1;
      add(topLeft[index], topRight[index], topRight[next]);
      add(topLeft[index], topRight[next], topLeft[next]);
      add(lowRight[index], lowLeft[index], lowRight[next]);
      add(lowRight[next], lowLeft[index], lowLeft[next]);
      // along a kerb the points run together in height: two triangles, each flat
      add(topRight[index], lowRight[index], lowRight[next]);
      add(topRight[index], lowRight[next], topRight[next]);
      add(lowLeft[index], topLeft[index], topLeft[next]);
      add(lowLeft[index], topLeft[next], lowLeft[next]);
    }
    add(topRight[0], topLeft[0], lowLeft[0], lowRight[0]);
    add(topLeft[last], topRight[last], lowRight[last], lowLeft[last]);
  }
  entities.mergeMeshFaces();
  for (const edge of entities.edges.values()) {
    const [one, other] = entities.facesOfEdge(edge.id);
    edge.soft = !!other && entities.faceNormal(one).dot(entities.faceNormal(other)) > 0.7;
  }
};

const toTerrain = (terrain: Instance, lines: Point3[][]) => {
  const matrix = terrain.matrix.clone().invert();
  return lines.map((line) => line.map((point) => new THREE.Vector3(...point).applyMatrix4(matrix).toArray() as Point3));
};

// ------------------------------------------------------------------ the command
/** the road that takes typed sizes: its terrain as it was, the paths on it, and the roadway made last */
let building: { id: number; data: TerrainData; paths: Point3[][]; made?: number } | null = null;

const build = (editor: Editor) => {
  const { id, data, paths, made } = building!;
  if (made != null && editor.entities.instances.has(made) && editor.ui.undoLabel === LABEL) {
    editor.undo();
  }
  building!.made = undefined;
  const terrain = terrainInstance(editor.entities, id);
  const next = terrain && plan(data, paths, size.width, size.side);
  if (!terrain || !next) {
    return false;
  }
  editor.commit(LABEL, () => {
    rebuild(editor, terrain, data, next.heights);
    const entities = new Entities();
    const name = t('terrain.road.name');
    addRoadway(entities, next.edges, ensureMat(editor.model, 'Asphalt')); // i18n-ignore – material name
    const definition = editor.model.newDefinition(editor.model.uniqueDefName(name), false, entities);
    building!.made = editor.entities.addInstance(definition, terrain.matrix.clone(), name).id;
  });
  return true;
};

const sizeText = (editor: Editor) => `${editor.fmt(size.width)}; ${editor.fmt(size.side)}`;

/** a road along the selected edges on the selected terrain */
export const startRoad = (editor: Editor) => {
  const chosen = drapeSelection(editor);
  // leaving the tool clears `building` – so it is left before
  editor.setTool('select');
  building = chosen && {
    id: chosen.terrain.id,
    data: terrainOf(chosen.terrain.definition)!,
    paths: toTerrain(chosen.terrain, chainLines(chosen.lines)),
  };
  if (!building || !build(editor)) {
    building = null;
    editor.toast(t('terrain.road.select'));
    return;
  }
  editor.setTool(ROAD_TOOL);
};

/** active while the road's sizes can be typed; a click ends it */
export class RoadTool extends Tool {
  id = 'road'; // registered as terrain.road
  name = LABEL;
  vcbLabel = 'terrain.road.sizes';

  status() {
    return t('terrain.road.status', { width: this.editor.fmt(size.width), side: this.editor.fmt(size.side) });
  }

  activate() {
    if (!building) {
      this.editor.toast(t('terrain.road.select'));
      this.editor.setTool('select');
      return;
    }
    this.editor.setVcb(sizeText(this.editor));
  }

  deactivate() {
    building = null;
  }

  onDown() {
    this.editor.setTool('select');
  }

  onVcb(text: string) {
    const [width, side, more] = parseLengthList(text, this.editor.model.settings.units);
    const next = { width: width ?? size.width, side: side ?? size.side };
    if (!building || more !== undefined || (width == null && side == null) || next.width <= 0 || next.side < 0) {
      return false;
    }
    Object.assign(size, next);
    const done = build(this.editor);
    this.editor.setVcb(sizeText(this.editor));
    this.editor.refreshStatus();
    return done;
  }
}

/** s3d.terrainRoad – a road along points on a terrain group, which is graded for it; returns the roadway's group */
export const terrainRoad = (
  api: ScriptApi,
  terrain: GroupHandle,
  points: Pt[],
  opts: { width?: number | string; side?: number | string; material?: string; name?: string } = {},
) => {
  const data = terrain?.inst && terrainOf(terrain.inst.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  const width = opts.width != null ? api.length(opts.width) : 6,
    side = opts.side != null ? api.length(opts.side) : 2;
  const path = (points ?? []).map((point) => toVec(point).toArray() as Point3);
  const next = width > 0 && side >= 0 ? plan(data, toTerrain(terrain.inst, [path]), width, side) : null;
  if (!next) {
    throw new Error(t('terrain.road.select'));
  }
  rebuild(api.editor, terrain.inst, data, next.heights);
  const group = api.group(opts.name ?? t('terrain.road.name'), (inner) => {
    addRoadway(inner.ents, next.edges, ensureMat(api.editor.model, opts.material ?? 'Asphalt')); // i18n-ignore – material name
  });
  group.inst.matrix.copy(terrain.inst.matrix);
  return group;
};
