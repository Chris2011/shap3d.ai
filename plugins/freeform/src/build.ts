// Freeform bodies in the model: a group whose geometry is its control cage smoothed – the cage and the level are kept
// with the group (plugin data), so the level can change and the body is built again. s3d.freeform(),
// s3d.freeformLevel(), s3d.freeformMove(), s3d.freeformExtrude(), s3d.freeformCrease() and s3d.freeformToMesh() run
// inside a script, so each change is one undo step.
import type { Entities, Instance } from '../../../src/core/model';
import type { GroupHandle, ScriptApi } from '../../../src/scripting/api';
import { pluginContext, t } from './runtime';
import {
  CAGE_KINDS,
  MAX_LEVEL,
  cageOf,
  extrudeFace,
  faceNormal,
  movePoints,
  setCreases,
  subdivide,
  triangles,
  type Cage,
  type CageKind,
  type CageSizes,
  type Point,
} from './subd';

/** what a freeform group keeps: its control cage (in the group's coordinates) and how often it is smoothed */
export interface FreeformData {
  cage: Cage;
  level: number;
}

/** smoothed edges flatter than this are drawn soft, so the body looks round; the bare cage keeps its edges */
const SOFT_ANGLE = 50;

export const freeformOf = (instance: Instance) => pluginContext().data.get<FreeformData>(instance.definition);

const levelOf = (level: number) => Math.max(0, Math.min(MAX_LEVEL, Math.round(Number(level) || 0)));

/** the smoothed cage as faces in `entities` */
const fill = (entities: Entities, data: FreeformData) =>
  pluginContext().meshes.build(entities, triangles(subdivide(data.cage, data.level)), { smooth: data.level ? SOFT_ANGLE : 0 });

/** an instance anywhere in the model by its id */
const findInstance = (root: Entities, id: number): Instance | null => {
  for (const instance of root.instances.values()) {
    if (instance.id === id) {
      return instance;
    }
    const found = findInstance(instance.definition.entities, id);
    if (found) {
      return found;
    }
  }
  return null;
};

/** a freeform group given as its handle or its instance's id */
const freeformTarget = (api: ScriptApi, target: GroupHandle | number) => {
  const instance = typeof target === 'number' ? findInstance(api.editor.model.root, target) : target?.inst;
  const data = instance && freeformOf(instance);
  if (!instance || !data) {
    throw new Error(t('freeform.errors.notFreeform'));
  }
  return { instance, data };
};

export type FreeformOptions = { at?: Point; level?: number; name?: string } & { [size in keyof CageSizes]?: number | string };

/** s3d.freeform – a box, cylinder or sphere as a freeform body standing on `at`, smoothed `level` times (default 2) */
export const freeform = (api: ScriptApi, kind: CageKind, options: FreeformOptions = {}): GroupHandle => {
  if (!CAGE_KINDS.includes(kind)) {
    throw new Error(t('freeform.errors.kind', { kind: String(kind), kinds: CAGE_KINDS.join(', ') }));
  }
  const { at = [0, 0, 0], level = 2, name, ...sizes } = options;
  const lengths: CageSizes = Object.fromEntries(
    Object.entries(sizes).map(([key, value]) => [key, key === 'segments' ? Number(value) : api.length(value as number | string)]),
  );
  const data: FreeformData = { cage: cageOf(kind, lengths), level: levelOf(level) };
  const group = api.group(name ?? t(`freeform.kinds.${kind}`), () => fill(api.ents, data));
  group.move(at);
  pluginContext().data.set(group.inst.definition, data);
  return group;
};

/** the group built again from `data` – in a fresh group whose faces are handed over, so every copy follows */
const rebuild = (api: ScriptApi, instance: Instance, data: FreeformData) => {
  const fresh = api.group(instance.definition.name, () => fill(api.ents, data));
  instance.definition.entities = fresh.inst.definition.entities;
  api.ents.instances.delete(fresh.inst.id);
  api.editor.model.definitions.delete(fresh.inst.definition.id);
  pluginContext().data.set(instance.definition, data);
};

/** s3d.freeformLevel – the freeform group smoothed `level` times (0–4), built again; returns the level */
export const freeformLevel = (api: ScriptApi, target: GroupHandle | number, level: number) => {
  const { instance, data } = freeformTarget(api, target);
  const changed: FreeformData = { ...data, level: levelOf(level) };
  rebuild(api, instance, changed);
  return changed.level;
};

/** s3d.freeformCage – a copy of the group's control cage: its points (group coordinates) and faces, to know the indices */
export const freeformCage = (api: ScriptApi, target: GroupHandle | number): Cage => structuredClone(freeformTarget(api, target).data.cage);

/** s3d.freeformMove – cage points (indices) shifted by `delta` (in the group's coordinates; lengths or texts with a unit) */
export const freeformMove = (api: ScriptApi, target: GroupHandle | number, points: number[], delta: (number | string)[]) => {
  const { instance, data } = freeformTarget(api, target);
  if (!Array.isArray(points) || !points.length || points.some((index) => !Number.isInteger(index) || !data.cage.points[index])) {
    throw new Error(t('freeform.errors.points', { last: data.cage.points.length - 1 }));
  }
  const shift = [0, 1, 2].map((axis) => api.length(delta?.[axis] ?? 0)) as Point;
  rebuild(api, instance, { ...data, cage: movePoints(data.cage, points, shift) });
};

/**
 * s3d.freeformExtrude – face `face` of the cage pulled out: by a length along its normal, or by a vector [dx, dy, dz]
 * (group coordinates); new sides join it to where it was. Returns the face's index (it keeps it).
 */
export const freeformExtrude = (api: ScriptApi, target: GroupHandle | number, face: number, by: number | string | (number | string)[]) => {
  const { instance, data } = freeformTarget(api, target);
  if (!Number.isInteger(face) || !data.cage.faces[face]) {
    throw new Error(t('freeform.errors.face', { last: data.cage.faces.length - 1 }));
  }
  const normal = faceNormal(data.cage, face);
  const delta = Array.isArray(by)
    ? ([0, 1, 2].map((axis) => api.length(by[axis] ?? 0)) as Point)
    : (normal.map((value: number) => value * api.length(by)) as Point);
  rebuild(api, instance, { ...data, cage: extrudeFace(data.cage, face, delta) });
  return face;
};

/**
 * s3d.freeformCrease – cage edges (pairs of point indices) kept sharp by the smoothing, or smooth again with
 * `sharp` false. A ring of them stays a curve in its plane; where three meet, a corner stays.
 */
export const freeformCrease = (api: ScriptApi, target: GroupHandle | number, edges: [number, number][], sharp = true) => {
  const { instance, data } = freeformTarget(api, target);
  const known = new Set(data.cage.faces.flatMap((face) => face.map((a, corner) => `${a}_${face[(corner + 1) % face.length]}`)));
  if (
    !Array.isArray(edges) ||
    !edges.length ||
    edges.some((edge) => !Array.isArray(edge) || (!known.has(`${edge[0]}_${edge[1]}`) && !known.has(`${edge[1]}_${edge[0]}`)))
  ) {
    throw new Error(t('freeform.errors.edges'));
  }
  rebuild(api, instance, { ...data, cage: setCreases(data.cage, edges, sharp !== false) });
};

/** s3d.freeformToMesh – the freeform group stays as it looks, a plain group of faces without its cage */
export const freeformToMesh = (api: ScriptApi, target: GroupHandle | number) => {
  const { instance } = freeformTarget(api, target);
  pluginContext().data.set(instance.definition, undefined);
};
