// Terrain from any mesh: the faces of a selected group (an imported site, a scan, a TIN from a DXF) or of selected
// faces are sampled from above onto a height grid – the top of the mesh becomes a terrain that can be sculpted,
// stamped and draped. The mesh is hidden in the same undo step, so the two don't flicker into each other.
// s3d.terrainFromMesh() for scripts.
import * as THREE from 'three';
import { Entities } from '../../../core/model';
import { triangulate } from '../../../core/geometry';
import type { Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi } from '../../../scripting/api';
import { t } from '../../../i18n';
import { heightsFromTriangles, type Point3 } from './contours';
import { bakeTerrain, newTerrain, setTerrain, terrainOf, type TerrainData } from './terrainData';

type Triangle = [Point3, Point3, Point3];

/** the triangles of faces (outer loop and holes, in `world` placement) */
const facesToTriangles = (entities: Entities, faces: Iterable<{ outer: number[]; holes: number[][] }>, world: THREE.Matrix4) =>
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

/** every visible face in `entities` and the groups inside it, as triangles */
const meshTriangles = (entities: Entities, world: THREE.Matrix4): Triangle[] => [
  ...facesToTriangles(
    entities,
    [...entities.faces.values()].filter((face) => !face.hidden),
    world,
  ),
  ...[...entities.instances.values()]
    .filter((instance) => !instance.hidden)
    .flatMap((instance) => meshTriangles(instance.definition.entities, world.clone().multiply(instance.matrix))),
];

/** a terrain grid over the triangles' outline, from above; null without anything to stand on */
export const terrainFromTriangles = (triangles: Triangle[], cell?: number) => {
  const all = triangles.flat();
  if (!all.length) {
    return null;
  }
  const [minX, minY, minZ] = [0, 1, 2].map((axis) => Math.min(...all.map((point) => point[axis])));
  const [maxX, maxY, maxZ] = [0, 1, 2].map((axis) => Math.max(...all.map((point) => point[axis])));
  const width = maxX - minX,
    depth = maxY - minY;
  if (width < 0.05 || depth < 0.05) {
    return null;
  }
  const data = newTerrain(width, depth, cell);
  data.heights = heightsFromTriangles(triangles, [minX, minY], width, depth, data.columns, data.rows);
  // a site's heights are not a mountain's: no rock by height, earth on steep slopes only
  data.layers.rockHeight = maxZ + 1;
  return { data, corner: [minX, minY, 0] as Point3, low: minZ };
};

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
};

/** the selected mesh: one group that is no terrain, or faces – with what to hide once the terrain stands */
const meshSelection = (editor: Editor) => {
  const selected = editor.selected();
  const context = editor.contextMatrix;
  if (selected.length === 1 && selected[0].kind === 'instance') {
    const instance = editor.entities.instances.get(selected[0].id);
    if (!instance || terrainOf(instance.definition)) {
      return null;
    }
    return {
      triangles: meshTriangles(instance.definition.entities, context.clone().multiply(instance.matrix)),
      hide: () => {
        instance.hidden = true;
      },
    };
  }
  const faces = selected
    .flatMap((entityRef) => (entityRef.kind === 'face' ? [editor.entities.faces.get(entityRef.id)] : []))
    .filter((face) => face !== undefined);
  if (!faces.length || faces.length !== selected.filter((entityRef) => entityRef.kind !== 'edge').length) {
    return null;
  }
  return {
    triangles: facesToTriangles(editor.entities, faces, context),
    hide: () => {
      for (const face of faces) {
        face.hidden = true;
      }
    },
  };
};

export const canMakeFromMesh = (editor: Editor) => !!meshSelection(editor);

/** a terrain from the selected mesh, the mesh hidden – one undo step */
export const fromMesh = (editor: Editor) => {
  const chosen = meshSelection(editor);
  const made = chosen && terrainFromTriangles(chosen.triangles);
  if (!chosen || !made) {
    editor.toast(t('terrain.mesh.select'));
    return;
  }
  editor.commit('terrain.mesh.command', () => {
    chosen.hide();
    addTerrainGroup(editor, made.data, made.corner);
  });
  editor.toast(t('terrain.mesh.done', { columns: made.data.columns, rows: made.data.rows }));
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
