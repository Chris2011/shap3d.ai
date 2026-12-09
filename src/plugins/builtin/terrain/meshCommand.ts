// Terrain from any mesh: faces are sampled from above onto a height grid – the top of the mesh becomes a terrain that
// can be sculpted, stamped and draped. formCommand.ts makes one from a selection; s3d.terrainFromMesh() for scripts.
import * as THREE from 'three';
import { Entities } from '../../../core/model';
import { triangulate } from '../../../core/geometry';
import type { Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi } from '../../../scripting/api';
import { t } from '../../../i18n';
import { boundsOf, heightsFromTriangles, type Point3 } from './contours';
import { bakeTerrain, newTerrain, setTerrain, type TerrainData } from './terrainData';

export type Triangle = [Point3, Point3, Point3];

/** the triangles of faces (outer loop and holes, in `world` placement) */
export const facesToTriangles = (entities: Entities, faces: Iterable<{ outer: number[]; holes: number[][] }>, world: THREE.Matrix4) =>
  [...faces].flatMap((face) => {
    const loops = [face.outer, ...face.holes].map((loop) => loop.map((vertex) => entities.positionOf(vertex).clone().applyMatrix4(world)));
    const all = loops.flat();
    const indices = triangulate(loops[0], loops.slice(1));
    const triangles: Triangle[] = [];
    for (let n = 0; n + 2 < indices.length; n += 3) {
      triangles.push([0, 1, 2].map((k) => all[indices[n + k]].toArray()) as Triangle);
    }
    return triangles;
  });

/**
 * A terrain grid over the box around `points` with the heights `sample` finds there. The group stands on the lowest
 * point, so a site high above sea level gets no block down to 0. Null for a box without width or depth.
 */
export const terrainOver = (
  points: Point3[],
  cell: number | undefined,
  sample: (data: TerrainData, corner: [number, number]) => number[],
) => {
  const { min, max } = boundsOf(points);
  const width = max[0] - min[0],
    depth = max[1] - min[1];
  if (points.length < 3 || !(width >= 0.05) || !(depth >= 0.05)) {
    return null;
  }
  const data = newTerrain(width, depth, cell);
  data.heights = sample(data, [min[0], min[1]]).map((height) => height - min[2]);
  // a site's heights are not a mountain's: no rock by height, earth on steep slopes only
  data.layers.rockHeight = max[2] - min[2] + 1;
  return { data, corner: min as Point3 };
};

/** every visible face in `entities` and the groups inside it, as triangles */
export const meshTriangles = (entities: Entities, world: THREE.Matrix4): Triangle[] => [
  ...facesToTriangles(
    entities,
    [...entities.faces.values()].filter((face) => !face.hidden),
    world,
  ),
  ...[...entities.instances.values()]
    .filter((instance) => !instance.hidden)
    .flatMap((instance) => meshTriangles(instance.definition.entities, world.clone().multiply(instance.matrix))),
];

/** a terrain grid from triangles seen from above; null with nothing to stand on */
export const terrainFromTriangles = (triangles: Triangle[], cell?: number) =>
  terrainOver(triangles.flat(), cell, (data, corner) =>
    heightsFromTriangles(triangles, corner, data.width, data.depth, data.columns, data.rows),
  );

/** a terrain group from `data` with its corner at `corner` (model coordinates), selected – inside an undo step */
export const addTerrainGroup = (editor: Editor, data: TerrainData, corner: Point3) => {
  const ents = new Entities();
  bakeTerrain(ents, data, editor.model);
  const definition = editor.model.newDefinition(editor.model.uniqueDefName(t('terrain.plugin.toolName')), false, ents);
  setTerrain(definition, data);
  const local = new THREE.Vector3(...corner).applyMatrix4(editor.contextInverse);
  const instance = editor.entities.addInstance(
    definition,
    new THREE.Matrix4().makeTranslation(local.x, local.y, local.z),
    t('terrain.plugin.toolName'),
  );
  editor.select([{ kind: 'instance', id: instance.id }]);
  return instance;
};

/** s3d.terrainFromMesh – a terrain group from the top of a group's faces; the group stays as it is */
export const terrainFromMesh = (
  api: ScriptApi,
  mesh: GroupHandle,
  opts: { cell?: number | string; skirt?: boolean; name?: string } = {},
) => {
  if (!mesh?.inst) {
    throw new Error(t('terrain.mesh.select'));
  }
  const made = terrainFromTriangles(
    meshTriangles(mesh.inst.definition.entities, mesh.inst.matrix),
    opts.cell != null ? api.length(opts.cell) : undefined,
  );
  if (!made) {
    throw new Error(t('terrain.mesh.select'));
  }
  if (opts.skirt === false) {
    made.data.skirt = false;
  }
  const group = api.group(
    opts.name ?? 'Gelände', // i18n-ignore – default name (s3d API)
    (inner) => {
      bakeTerrain(inner.ents, made.data, api.editor.model);
    },
  );
  setTerrain(group.inst.definition, made.data);
  return group.move(made.corner);
};
