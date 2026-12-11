// The things scattered over a terrain: a group beside it holds them, each standing on the ground at its foot. The group
// knows its terrain and what is scattered (kept as the plugin's data on it), so it can be painted on later.
import * as THREE from 'three';
import { Entities, type Definition, type Instance } from '../../../core/model';
import type { Model } from '../../../core/document';
import { t } from '../../../i18n';
import { surfaceHeight } from './drape';
import { meshLines } from './formCommand';
import { meshTriangles } from './meshCommand';
import type { Point2 } from './stamp';
import { ensureMat, surfaceGrid, terrainOf, TERRAIN_PLUGIN } from './terrainData';

/** what is scattered: a definition, and how it is turned and sized before chance does its part */
export interface Source {
  definition: number;
  basis: number[];
}
interface GroupData {
  scatteredOn: number;
  sources: Source[];
}
const groupData = (instance: Instance) => {
  const data = instance.pluginData?.[TERRAIN_PLUGIN] as Partial<GroupData> | undefined;
  return typeof data?.scatteredOn === 'number' ? (data as GroupData) : null;
};
export const isScatter = (instance: Instance) => !!groupData(instance);

/** the group of what is scattered over a terrain, if any */
export const scatterOf = (entities: Entities, terrainId: number) =>
  [...entities.instances.values()].find((instance) => groupData(instance)?.scatteredOn === terrainId) ?? null;
export const sourcesOf = (scatter: Instance) => groupData(scatter)?.sources ?? [];

/** the point of a scattered thing that stands on the ground, in its definition's coordinates */
const footOf = (thing: Instance) => {
  const foot = (thing.pluginData?.[TERRAIN_PLUGIN] as { foot?: number[] } | undefined)?.foot;
  return new THREE.Vector3(...(Array.isArray(foot) && foot.length === 3 ? foot : [0, 0, 0]));
};
/** where the scattered things stand, in the terrain's coordinates */
export const standing = (terrain: Instance, scatter: Instance) => {
  const toTerrain = terrain.matrix.clone().invert().multiply(scatter.matrix);
  return [...scatter.definition.entities.instances.values()].map((thing) => ({
    thing,
    at: footOf(thing).applyMatrix4(thing.matrix).applyMatrix4(toTerrain),
  }));
};

/** puts the things scattered over a terrain back on its ground, after that has changed */
export const settleScattered = (entities: Entities, terrain: Instance) => {
  const scatter = scatterOf(entities, terrain.id);
  const data = terrainOf(terrain.definition);
  if (!scatter || !data) {
    return;
  }
  const grid = surfaceGrid(data);
  const toScatter = scatter.matrix.clone().invert().multiply(terrain.matrix);
  for (const { thing, at } of standing(terrain, scatter)) {
    if (at.x < 0 || at.y < 0 || at.x > data.width || at.y > data.depth) {
      continue;
    }
    const rise = new THREE.Vector3(0, 0, surfaceHeight(grid, at.x, at.y) - at.z);
    // a direction has no place: only how the groups are turned and sized counts
    rise.applyMatrix4(toScatter.clone().setPosition(0, 0, 0));
    thing.matrix = new THREE.Matrix4().makeTranslation(rise).multiply(thing.matrix);
  }
};

/** the middle of the underside of what a definition holds, turned and sized by `basis` – in its own coordinates */
const footFor = (definition: Definition, basis: THREE.Matrix4) => {
  const triangles = meshTriangles(definition.entities, basis);
  const box = new THREE.Box3();
  for (const point of (triangles.length ? triangles : meshLines(definition.entities, basis)).flat()) {
    box.expandByPoint(new THREE.Vector3(...point));
  }
  if (box.isEmpty()) {
    return new THREE.Vector3();
  }
  const { x, y } = box.getCenter(new THREE.Vector3());
  return new THREE.Vector3(x, y, box.min.z).applyMatrix4(basis.clone().invert());
};

/** a simple tree to scatter when nothing else is chosen, 4 m high */
const treeDefinition = (model: Model) => {
  const name = t('terrain.scatter.tree');
  const there = [...model.definitions.values()].find((definition) => definition.isComponent && definition.name === name);
  if (there) {
    return there;
  }
  const entities = new Entities();
  // i18n-ignore-next-line – material names (model content)
  const [bark, leaves] = [ensureMat(model, 'Rinde'), ensureMat(model, 'Laub')];
  const ring = (radius: number, z: number, sides: number) =>
    Array.from({ length: sides }, (_, n) => {
      const angle = (n / sides) * Math.PI * 2;
      return entities.addVertex(new THREE.Vector3(Math.cos(angle) * radius, Math.sin(angle) * radius, z));
    });
  const [low, high] = [ring(0.16, 0, 6), ring(0.12, 1.1, 6)];
  low.forEach((vertex, n) => {
    const next = (n + 1) % low.length;
    entities.createFaceRaw([vertex, low[next], high[next], high[n]], [], { material: bark });
  });
  entities.createFaceRaw([...low].reverse(), [], { material: bark });
  const crown = ring(1.2, 1, 8);
  const top = entities.addVertex(new THREE.Vector3(0, 0, 4));
  crown.forEach((vertex, n) => entities.createFaceRaw([vertex, crown[(n + 1) % crown.length], top], [], { material: leaves }));
  entities.createFaceRaw([...crown].reverse(), [], { material: leaves });
  // round, as far as six and eight sides can be
  for (const edge of entities.edges.values()) {
    const [one, other] = entities.facesOfEdge(edge.id);
    edge.soft = !!other && entities.faceNormal(one).dot(entities.faceNormal(other)) > 0.3;
  }
  return model.newDefinition(name, true, entities);
};

/**
 * Adds things at places (the terrain's x/y) and takes others away, in the terrain's scatter group – made when there is
 * none yet, gone when it is left empty. Each stands on the ground, turned and sized a little at random. Inside an undo
 * step; gives the group.
 */
export const changeScatter = (
  model: Model,
  entities: Entities,
  terrain: Instance,
  change: { sources: Source[]; add: Point2[]; remove: ReadonlySet<number> },
  random: () => number,
) => {
  let scatter = scatterOf(entities, terrain.id);
  const known = (sources: Source[]) => sources.filter(({ definition }) => model.definitions.has(definition));
  let sources = known(change.sources.length || !scatter ? change.sources : sourcesOf(scatter));
  if (!sources.length) {
    sources = [{ definition: treeDefinition(model).id, basis: new THREE.Matrix4().toArray() }];
  }
  if (!scatter) {
    if (!change.add.length) {
      return null;
    }
    const name = t('terrain.scatter.group');
    scatter = entities.addInstance(model.newDefinition(model.uniqueDefName(name), false), terrain.matrix.clone(), name);
  }
  scatter.pluginData = { ...scatter.pluginData, [TERRAIN_PLUGIN]: { scatteredOn: terrain.id, sources } satisfies GroupData };
  const things = scatter.definition.entities;
  change.remove.forEach((id) => things.instances.delete(id));
  const grid = surfaceGrid(terrainOf(terrain.definition)!);
  const toScatter = scatter.matrix.clone().invert().multiply(terrain.matrix);
  const kinds = sources.map(({ definition, basis }) => {
    const turned = new THREE.Matrix4().fromArray(basis);
    const kind = model.definitions.get(definition)!;
    return { kind, turned, foot: footFor(kind, turned) };
  });
  for (const [x, y] of change.add) {
    const { kind, turned, foot } = kinds[Math.floor(random() * kinds.length)];
    const scale = 0.8 + random() * 0.4;
    const matrix = toScatter
      .clone()
      .multiply(new THREE.Matrix4().makeTranslation(x, y, surfaceHeight(grid, x, y)))
      .multiply(new THREE.Matrix4().makeRotationZ(random() * Math.PI * 2))
      .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
      .multiply(turned)
      .multiply(new THREE.Matrix4().makeTranslation(foot.clone().negate()));
    things.addInstance(kind, matrix, kind.name).pluginData = { [TERRAIN_PLUGIN]: { foot: foot.toArray() } };
  }
  if (!things.instances.size) {
    entities.instances.delete(scatter.id);
    return null;
  }
  return scatter;
};

/** a chosen instance as something to scatter: as it is turned and sized */
export const sourceFrom = (instance: Instance): Source => ({
  definition: instance.definition.id,
  basis: instance.matrix.clone().setPosition(0, 0, 0).toArray(),
});

/** may something stand at x, y of this terrain? Inside its boundary and above its water. */
export const groundFor = (terrain: Instance) => {
  const data = terrainOf(terrain.definition)!;
  const grid = surfaceGrid(data);
  return (x: number, y: number) =>
    x >= 0 &&
    y >= 0 &&
    x <= data.width &&
    y <= data.depth &&
    (!grid.mask || grid.mask.inside([x, y])) &&
    (data.water == null || surfaceHeight(grid, x, y) > data.water);
};
