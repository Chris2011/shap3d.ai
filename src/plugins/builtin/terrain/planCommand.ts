// Embed a site plan in a terrain (as Landshape's): the faces of a plan – lawn, paving, beds – become areas of the ground,
// each in its own material with a hard edge around it, and its loose edges lines on it. They are kept with the terrain,
// so sculpting keeps them. Right after, a length typed into the measurements box joins the plan's corners that lie
// closer together than that. s3d.terrainEmbed() for scripts.
import type * as THREE from 'three';
import type { Entities, Instance } from '../../../core/model';
import { parseLength } from '../../../core/units';
import { Tool, type Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi } from '../../../scripting/api';
import { t } from '../../../i18n';
import { changeTerrain, unchangedTerrain } from './groundCommands';
import { terrainAndOthers } from './maskCommand';
import { insideMask, polygonArea, simplifyLine, type Point2 } from './stamp';
import { rebuild } from './stampCommand';
import { planeTriangles, terrainInstance, terrainOf, type TerrainPlan } from './terrainData';

export const PLAN_TOOL = 'terrain.plan';
const LABEL = 'terrain.plan.command';
/** corners closer together than this are joined, unless a length is typed */
const JOIN = 0.05;

/** adds what a group holds to the plan – `matrix` takes its coordinates to the terrain's */
const addGroup = (plan: TerrainPlan, entities: Entities, matrix: THREE.Matrix4, material?: string) => {
  addParts(plan, entities, matrix, [...entities.faces.values()], [...entities.edges.values()], material);
  for (const instance of entities.instances.values()) {
    if (!instance.hidden) {
      addGroup(plan, instance.definition.entities, matrix.clone().multiply(instance.matrix), instance.material ?? material);
    }
  }
};
const addParts = (
  plan: TerrainPlan,
  entities: Entities,
  matrix: THREE.Matrix4,
  faces: { outer: number[]; holes: number[][]; material?: string; backMaterial?: string; hidden?: boolean }[],
  edges: { id: number; start: number; end: number; hidden?: boolean }[],
  material?: string,
) => {
  const at = (vertex: number): Point2 => {
    const { x, y } = entities.positionOf(vertex).clone().applyMatrix4(matrix);
    return [x, y];
  };
  for (const face of faces) {
    const loops = [face.outer, ...face.holes].map((loop) => loop.map(at));
    if (!face.hidden && Math.abs(polygonArea(loops[0])) > 1e-4) {
      plan.areas.push({ loops, material: face.material ?? face.backMaterial ?? material });
    }
  }
  for (const edge of edges) {
    if (!edge.hidden && !entities.facesOfEdge(edge.id).length) {
      plan.lines.push([at(edge.start), at(edge.end)]);
    }
  }
};

/** the plan ready to embed: corners closer together than `join` joined, areas under others left out; null when empty */
const prepared = (plan: TerrainPlan, join: number): TerrainPlan | null => {
  const simplify = simplifyLine(join);
  const areas: TerrainPlan['areas'] = [];
  const candidates = plan.areas
    .map(({ loops, material }) => {
      const [outer, ...holes] = loops.map((loop) => simplify(loop, true));
      return { loops: [outer, ...holes.filter((hole) => hole.length >= 3)], material };
    })
    .filter(({ loops }) => loops[0].length >= 3 && Math.abs(polygonArea(loops[0])) > 1e-4)
    .sort((a, b) => Math.abs(polygonArea(b.loops[0])) - Math.abs(polygonArea(a.loops[0])));
  for (const area of candidates) {
    // a body has a top and a bottom: one above the other they are one area
    const [first] = planeTriangles(area.loops);
    const middle = first && [0, 1].map((axis) => first.triangle.reduce((sum, point) => sum + point[axis] / 3, 0));
    if (middle && !areas.some(({ loops }) => insideMask(middle as Point2, loops))) {
      areas.push(area);
    }
  }
  const lines = plan.lines.map((line) => simplify(line, false)).filter((line) => line.length >= 2);
  return areas.length || lines.length ? { areas, lines } : null;
};

/** the selected terrain and the plan selected with it, in the terrain's coordinates */
const planSelection = (editor: Editor) => {
  const chosen = terrainAndOthers(editor);
  if (!chosen?.others.length) {
    return null;
  }
  const { entities } = editor;
  const toTerrain = chosen.terrain.matrix.clone().invert();
  const plan: TerrainPlan = { areas: [], lines: [] };
  const ids = (kind: string) => chosen.others.filter((entityRef) => entityRef.kind === kind).map(({ id }) => id);
  const faces = ids('face').map((id) => entities.faces.get(id)!);
  addParts(
    plan,
    entities,
    toTerrain,
    faces,
    ids('edge').map((id) => entities.edges.get(id)!),
  );
  for (const instance of ids('instance').map((id) => entities.instances.get(id)!)) {
    addGroup(plan, instance.definition.entities, toTerrain.clone().multiply(instance.matrix), instance.material);
  }
  return { id: chosen.terrain.id, plan };
};

export const canUnplan = (editor: Editor) => {
  const chosen = terrainAndOthers(editor);
  return !!chosen && !chosen.others.length && !!terrainOf(chosen.terrain.definition)!.plan;
};

/** the selected terrain without its plan – one undo step */
export const removePlan = (editor: Editor) => {
  const chosen = terrainAndOthers(editor);
  if (chosen) {
    changeTerrain(editor, chosen.terrain.id, 'terrain.plan.removeEntry', undefined, (data) => ({ ...data, plan: undefined }));
  }
};

let embedding: { id: number; plan: TerrainPlan; join: number; made?: unknown } | null = null;

const embed = (editor: Editor) => {
  const plan = prepared(embedding!.plan, embedding!.join);
  if (!plan || !terrainInstance(editor.entities, embedding!.id)) {
    return false;
  }
  embedding!.made = changeTerrain(editor, embedding!.id, LABEL, embedding!.made, (data) => ({ ...data, plan }));
  editor.toast(t('terrain.plan.done', { areas: plan.areas.length, lines: plan.lines.length }));
  return true;
};

/** the selected plan embedded in the selected terrain */
export const startPlan = (editor: Editor) => {
  const chosen = planSelection(editor);
  // leaving the tool clears `embedding` – so it is left before
  editor.setTool('select');
  embedding = chosen && { ...chosen, join: JOIN };
  if (!embedding || !embed(editor)) {
    embedding = null;
    editor.toast(t('terrain.plan.select'));
    return;
  }
  editor.setTool(PLAN_TOOL);
};

/** active while a length can be typed; a click ends it */
export class PlanTool extends Tool {
  id = 'plan'; // registered as terrain.plan
  name = LABEL;
  vcbLabel = 'terrain.plan.join';

  status() {
    return t('terrain.plan.status');
  }

  activate() {
    if (!embedding) {
      this.editor.toast(t('terrain.plan.select'));
      this.editor.setTool('select');
      return;
    }
    this.editor.setVcb(this.editor.fmt(embedding.join));
  }

  deactivate() {
    embedding = null;
  }

  onDown() {
    this.editor.setTool('select');
  }

  onVcb(text: string) {
    const join = parseLength(text, this.editor.model.settings.units);
    if (!embedding || join == null || join < 0 || !unchangedTerrain(this.editor, embedding.id, LABEL, embedding.made)) {
      return false;
    }
    const before = embedding.join;
    embedding.join = join;
    const done = embed(this.editor);
    if (!done) {
      embedding.join = before;
    }
    this.editor.setVcb(this.editor.fmt(embedding.join));
    return done;
  }
}

/** s3d.terrainEmbed – a group's faces and loose edges embedded in a terrain as its plan; null takes it out again */
export const terrainEmbed = (api: ScriptApi, terrain: GroupHandle, group: GroupHandle | null, opts: { join?: number | string } = {}) => {
  const instance: Instance | undefined = terrain?.inst;
  const data = instance && terrainOf(instance.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  let plan: TerrainPlan | undefined;
  if (group) {
    const raw: TerrainPlan = { areas: [], lines: [] };
    const matrix = instance.matrix.clone().invert().multiply(group.inst.matrix);
    addGroup(raw, group.inst.definition.entities, matrix, group.inst.material);
    plan = prepared(raw, opts.join != null ? api.length(opts.join) : JOIN) ?? undefined;
    if (!plan) {
      throw new Error(t('terrain.plan.select'));
    }
  }
  rebuild(api.editor, instance, { ...data, plan }, data.heights);
  return terrain;
};
