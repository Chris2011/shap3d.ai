// Terrain from anything: groups, faces, contour lines, the guide points or a point cloud become a sculptable terrain, and
// an old terrain gets another grid. Right after, a grid size typed into the measurements box makes it again – as one
// undo step. s3d.terrainFromPoints() for scripts.
import type * as THREE from 'three';
import type { Entities, EntityRef } from '../../../core/model';
import { parseLength } from '../../../core/units';
import { Tool, type Editor } from '../../../engine/editor';
import type { ScriptApi, Pt } from '../../../scripting/api';
import { toVec } from '../../../scripting/points';
import { t } from '../../../i18n';
import { boundsOf, contourPoints, heightsFromCloud, parsePoints, sampleHeights, type Point3 } from './contours';
import { surfaceHeight } from './drape';
import { addTerrainGroup, facesToTriangles, meshTriangles, terrainFromTriangles, terrainOver, type Triangle } from './meshCommand';
import { rebuild } from './stampCommand';
import { bakeTerrain, newTerrain, setTerrain, surfaceGrid, terrainInstance, terrainOf, type TerrainData } from './terrainData';

export const FORM_TOOL = 'terrain.form';
const LABEL = 'terrain.form.command';

/** a terrain grid from contour lines; null without at least a triangle's worth of them */
export const terrainFromLines = (lines: Point3[][], cell?: number) =>
  terrainOver(lines.flat(), cell, (data, corner) => {
    const spacing = Math.min(data.width / data.columns, data.depth / data.rows) / 2;
    return sampleHeights(contourPoints(lines, spacing), corner, data.width, data.depth, data.columns, data.rows);
  });

const terrainFromCloud = (points: Point3[], cell?: number) =>
  terrainOver(points, cell, (data, corner) => heightsFromCloud(points, corner, data.width, data.depth, data.columns, data.rows));

/** what a terrain is made from, in the model's coordinates – and what to hide once it stands */
interface Source {
  triangles: Triangle[];
  lines: Point3[][];
  points: Point3[];
  hide: EntityRef[];
}

const formFrom = ({ triangles, lines, points }: Source, cell?: number) =>
  triangles.length ? terrainFromTriangles(triangles, cell) : lines.length ? terrainFromLines(lines, cell) : terrainFromCloud(points, cell);

const edgeLine = (entities: Entities, edge: { start: number; end: number }, world: THREE.Matrix4) =>
  [edge.start, edge.end].map((vertex) => entities.positionOf(vertex).clone().applyMatrix4(world).toArray() as Point3);

/** every visible edge in `entities` and the groups inside it, as lines */
export const meshLines = (entities: Entities, world: THREE.Matrix4): Point3[][] => [
  ...[...entities.edges.values()].filter((edge) => !edge.hidden).map((edge) => edgeLine(entities, edge, world)),
  ...[...entities.instances.values()]
    .filter((instance) => !instance.hidden)
    .flatMap((instance) => meshLines(instance.definition.entities, world.clone().multiply(instance.matrix))),
];

const sourceOf = (editor: Editor): Source => {
  const selected = editor.selected();
  const { entities, contextMatrix: context } = editor;
  const source: Source = { triangles: [], lines: [], points: [], hide: selected.filter(({ kind }) => kind !== 'edge') };
  if (!selected.length) {
    source.points = editor.model.guides.filter((guide) => guide.kind === 'point').map((guide) => guide.point.toArray() as Point3);
    return source;
  }
  const instances = selected.flatMap(({ kind, id }) => (kind === 'instance' ? [entities.instances.get(id)!] : []));
  const faces = selected.flatMap(({ kind, id }) => (kind === 'face' ? [entities.faces.get(id)!] : []));
  source.triangles = [
    ...facesToTriangles(entities, faces, context),
    ...instances.flatMap((instance) => meshTriangles(instance.definition.entities, context.clone().multiply(instance.matrix))),
  ];
  if (!source.triangles.length) {
    source.lines = [
      ...selected.flatMap(({ kind, id }) => (kind === 'edge' ? [edgeLine(entities, entities.edges.get(id)!, context)] : [])),
      ...instances.flatMap((instance) => meshLines(instance.definition.entities, context.clone().multiply(instance.matrix))),
    ];
  }
  return source;
};

const selectedTerrainId = (editor: Editor) => {
  const [only, more] = editor.selected();
  return only?.kind === 'instance' && !more ? (terrainInstance(editor.entities, only.id)?.id ?? null) : null;
};

export const canResize = (editor: Editor) => selectedTerrainId(editor) != null;
/** asked whenever a menu opens – so without looking into the selected meshes */
export const canForm = (editor: Editor) => {
  const selected = editor.selected();
  return selected.length
    ? selected.some(({ kind }) => kind !== 'edge') || selected.length >= 2
    : editor.model.guides.filter((guide) => guide.kind === 'point').length >= 3;
};

/** the terrain with another cell size, the heights taken off its own surface */
const resized = (data: TerrainData, cell: number) => {
  const { columns, rows } = newTerrain(data.width, data.depth, cell);
  const grid = surfaceGrid(data);
  const heights = Array.from({ length: (columns + 1) * (rows + 1) }, (_, index) =>
    surfaceHeight(grid, ((index % (columns + 1)) * data.width) / columns, (Math.floor(index / (columns + 1)) * data.depth) / rows),
  );
  return { data: { ...data, columns, rows, flipped: undefined, detail: undefined }, heights };
};

/** the terrain that takes a typed grid size: what it is made from (or the old terrain), and what was made last */
let forming: { from: Source | { id: number; data: TerrainData }; made?: { id: number; columns: number; rows: number } } | null = null;

const cellOf = (editor: Editor) => {
  const id = forming?.made?.id ?? (forming && 'id' in forming.from ? forming.from.id : null);
  const terrain = terrainInstance(editor.entities, id);
  const data = terrain && terrainOf(terrain.definition);
  return data ? editor.fmt(data.width / data.columns) : '';
};

/** makes the terrain (again) with this grid size – the one made before goes first, so it stays one undo step */
const form = (editor: Editor, cell?: number) => {
  const { from, made } = forming!;
  const before = made && terrainInstance(editor.entities, made.id);
  const data = before && terrainOf(before.definition);
  if (data && data.columns === made.columns && data.rows === made.rows && editor.ui.undoLabel === LABEL) {
    editor.undo();
  }
  forming!.made = undefined;
  if ('id' in from) {
    const terrain = terrainInstance(editor.entities, from.id);
    if (!terrain || cell == null) {
      return !!terrain;
    }
    const next = resized(from.data, cell);
    editor.commit(LABEL, () => rebuild(editor, terrain, next.data, next.heights));
    forming!.made = { id: terrain.id, columns: next.data.columns, rows: next.data.rows };
  } else {
    const next = formFrom(from, cell);
    if (!next) {
      return false;
    }
    editor.commit(LABEL, () => {
      for (const { kind, id } of from.hide) {
        const entity = kind === 'instance' ? editor.entities.instances.get(id) : editor.entities.faces.get(id);
        if (entity) {
          entity.hidden = true;
        }
      }
      const { id } = addTerrainGroup(editor, next.data, next.corner);
      forming!.made = { id, columns: next.data.columns, rows: next.data.rows };
    });
  }
  const { columns, rows } = forming!.made!;
  editor.toast(t('terrain.form.done', { columns, rows }));
  return true;
};

export const startForm = (editor: Editor) => {
  const id = selectedTerrainId(editor);
  const from = id == null ? sourceOf(editor) : { id, data: terrainOf(editor.entities.instances.get(id)!.definition)! };
  // leaving the tool clears `forming` – so it is left before
  editor.setTool('select');
  forming = { from };
  if (!form(editor)) {
    forming = null;
    editor.toast(t('terrain.form.select'));
    return;
  }
  editor.setTool(FORM_TOOL);
};

/** active while a grid size can be typed; a click ends it */
export class FormTool extends Tool {
  id = 'form'; // registered as terrain.form
  name = LABEL;
  vcbLabel = 'terrain.form.cell';

  status() {
    return t('terrain.form.status', { cell: cellOf(this.editor) });
  }

  activate() {
    if (!forming) {
      this.editor.toast(t('terrain.form.select'));
      this.editor.setTool('select');
      return;
    }
    this.editor.setVcb(cellOf(this.editor));
  }

  deactivate() {
    forming = null;
  }

  onDown() {
    this.editor.setTool('select');
  }

  onVcb(text: string) {
    const cell = parseLength(text, this.editor.model.settings.units);
    if (!forming || cell == null || cell <= 0 || !form(this.editor, cell)) {
      return false;
    }
    this.editor.setVcb(cellOf(this.editor));
    this.editor.refreshStatus();
    return true;
  }
}

/** Import… of a point cloud (.xyz, .pts): a terrain at the origin – surveys stand millions of metres away from it */
export const importCloud = async (file: File, editor: Editor) => {
  const points = parsePoints(await file.text());
  const { min } = boundsOf(points);
  const source: Source = {
    triangles: [],
    lines: [],
    points: points.map((point) => point.map((value, axis) => value - min[axis]) as Point3),
    hide: [],
  };
  editor.setTool('select');
  forming = { from: source };
  if (!form(editor)) {
    forming = null;
    throw new Error(t('terrain.form.noPoints'));
  }
  editor.setTool(FORM_TOOL);
  editor.zoomExtents();
  const [x, y, z] = min.map((value) => Math.round(value * 100) / 100);
  editor.toast(t('terrain.form.cloudDone', { count: points.length, x, y, z }));
};

/** s3d.terrainFromPoints – a terrain group from points; returns it */
export const terrainFromPoints = (api: ScriptApi, points: Pt[], opts: { cell?: number | string; skirt?: boolean; name?: string } = {}) => {
  const made = terrainFromCloud(
    (points ?? []).map((point) => toVec(point).toArray() as Point3),
    opts.cell != null ? api.length(opts.cell) : undefined,
  );
  if (!made) {
    throw new Error(t('terrain.form.noPoints'));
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
