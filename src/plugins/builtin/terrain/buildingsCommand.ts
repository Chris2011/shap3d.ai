// The buildings of a placed terrain's square from OpenStreetMap (Overpass API, © OpenStreetMap contributors, ODbL) as
// simple blocks: each its outline pushed up to its height (tag, levels or 6 m), standing on the ground with its foot
// sunk in. One group of groups, one undo step. s3d.terrainBuildings() for scripts.
import * as THREE from 'three';
import { Entities, type Instance } from '../../../core/model';
import type { Editor } from '../../../engine/editor';
import { GroupHandle, type ScriptApi } from '../../../scripting/api';
import { t } from '../../../i18n';
import { surfaceHeight } from './drape';
import { buildingsFrom, buildingsQuery, squareOf, type OsmBuilding } from './geo';
import { canMap } from './mapCommand';
import { surfaceGrid, terrainInstance, terrainOf, type TerrainData } from './terrainData';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const CREDIT = '© OpenStreetMap contributors, ODbL'; // i18n-ignore – source name
const LABEL = 'terrain.buildings.command';
// i18n-ignore-next-line – material name (model content)
const MATERIAL = 'Putz';

/** the buildings on the terrain's square – an error when OpenStreetMap does not answer */
const fetchBuildings = async (data: TerrainData) => {
  const { bounds, toLocal } = squareOf(data.geo!.lat, data.geo!.lon, data.width);
  const response = await fetch(OVERPASS, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(buildingsQuery(bounds)),
  }).catch(() => null);
  if (!response?.ok) {
    throw new Error(
      t(response && (response.status === 429 || response.status === 504) ? 'terrain.buildings.busy' : 'terrain.place.offline'),
    );
  }
  return buildingsFrom(await response.json(), toLocal, data.width);
};

/** a block: the outline (counter-clockwise) from `bottom` up to `top` */
const addBlock = (entities: Entities, ring: [number, number][], bottom: number, top: number, material: string) => {
  const low = ring.map(([x, y]) => entities.addVertex(new THREE.Vector3(x, y, bottom)));
  const high = ring.map(([x, y]) => entities.addVertex(new THREE.Vector3(x, y, top)));
  entities.createFaceRaw([...low].reverse(), [], { material });
  entities.createFaceRaw(high, [], { material });
  ring.forEach((_, k) => {
    const next = (k + 1) % ring.length;
    entities.createFaceRaw([low[k], low[next], high[next], high[k]], [], { material });
  });
};

/** the buildings as one group of blocks on the terrain, in its place (inside an undo step) */
const build = (editor: Editor, parent: Entities, terrain: Instance, buildings: OsmBuilding[]) => {
  const { model } = editor;
  // a light plaster – not in the library, where it would come as plain grey
  if (!model.material(MATERIAL)) {
    model.materials.push({ name: MATERIAL, color: '#e4ded3', opacity: 1 });
  }
  const material = MATERIAL;
  const grid = surfaceGrid(terrainOf(terrain.definition)!);
  const outer = new Entities();
  for (const { ring, height, name } of buildings) {
    const ground = ring.map(([x, y]) => surfaceHeight(grid, x, y));
    const entities = new Entities();
    // the foot a little under the lowest ground, the eaves the height over the highest
    addBlock(entities, ring, Math.min(...ground) - 0.5, Math.max(...ground) + height, material);
    const label = name ?? t('terrain.buildings.one');
    outer.addInstance(model.newDefinition(model.uniqueDefName(label), false, entities), new THREE.Matrix4(), label);
  }
  const label = t('terrain.buildings.group');
  return parent.addInstance(model.newDefinition(model.uniqueDefName(label), false, outer), terrain.matrix.clone(), label);
};

let loading = false;
export const startBuildings = async (editor: Editor) => {
  const [only] = editor.selected();
  if (!canMap(editor) || loading) {
    return;
  }
  const id = only.id;
  loading = true;
  editor.toast(t('terrain.buildings.loading'));
  try {
    const buildings = await fetchBuildings(terrainOf(terrainInstance(editor.entities, id)!.definition)!);
    const terrain = terrainInstance(editor.entities, id);
    if (!buildings.length) {
      editor.toast(t('terrain.buildings.none'));
    } else if (terrain) {
      editor.commit(LABEL, () => {
        const group = build(editor, editor.entities, terrain, buildings);
        editor.select([{ kind: 'instance', id: group.id }]);
      });
      editor.toast(t('terrain.buildings.done', { count: buildings.length, credit: CREDIT }));
    }
  } catch (error) {
    editor.toast((error as Error).message);
  } finally {
    loading = false;
  }
};

/** buildings fetched for scripts – a script asks again once they are here (retryAfter), or why not */
const fetched = new Map<string, Promise<OsmBuilding[]>>();
const ready = new Map<string, OsmBuilding[] | Error>();

/** s3d.terrainBuildings – the OpenStreetMap buildings on a placed terrain as a group of blocks; returns it */
export const terrainBuildings = (api: ScriptApi, terrain: GroupHandle) => {
  const data = terrain?.inst && terrainOf(terrain.inst.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  if (!data.geo) {
    throw new Error(t('terrain.map.notPlaced'));
  }
  const key = `${data.geo.lat},${data.geo.lon},${data.width}`;
  const buildings = ready.get(key);
  if (buildings instanceof Error) {
    // the next run tries again
    ready.delete(key);
    fetched.delete(key);
    throw buildings;
  }
  if (!buildings) {
    let request = fetched.get(key);
    if (!request) {
      request = fetchBuildings(data);
      fetched.set(key, request);
      request.then(
        (done) => ready.set(key, done),
        (error: Error) => ready.set(key, error),
      );
    }
    const error = new Error(t('terrain.buildings.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = request;
    throw error;
  }
  if (!buildings.length) {
    throw new Error(t('terrain.buildings.none'));
  }
  return new GroupHandle(api, terrain.parent, build(api.editor, terrain.parent, terrain.inst, buildings));
};
