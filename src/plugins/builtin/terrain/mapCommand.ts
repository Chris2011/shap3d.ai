// The picture of a placed terrain's square (see placeCommand.ts) laid on it from above: a satellite picture (Sentinel-2
// cloudless 2016 by EOX, CC BY 4.0 – about 10 m a pixel) or the map (OpenStreetMap, ODbL). One undo step, like any
// picture on the ground (photoCommand.ts). s3d.terrainMap() for scripts.
import type { Instance } from '../../../core/model';
import type { Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi } from '../../../scripting/api';
import { t } from '../../../i18n';
import { TILE, pictureOfSquare } from './geo';
import { layOn } from './photoCommand';
import { fetchTile } from './placeCommand';
import { terrainInstance, terrainOf } from './terrainData';

export type MapKind = 'photo' | 'map';
const SOURCES: Record<MapKind, { url: (z: number, x: number, y: number) => string; maxZoom: number; credit: string; type: string }> = {
  photo: {
    url: (z, x, y) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${y}/${x}.jpg`,
    maxZoom: 15,
    credit: 'Sentinel-2 cloudless 2016 by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016), CC BY 4.0', // i18n-ignore – source name
    type: 'image/jpeg',
  },
  map: {
    url: (z, x, y) => `https://tile.openstreetmap.org/${z}/${x}/${y}.png`,
    maxZoom: 19,
    credit: '© OpenStreetMap contributors, ODbL', // i18n-ignore – source name
    // a photo of the map is a tenth of its PNG, and as sharp on the ground
    type: 'image/jpeg',
  },
};
const LABEL = 'terrain.map.command';

/** the picture of the terrain's square as a data URL – an error when a tile does not come */
const pictureOf = async (lat: number, lon: number, size: number, kind: MapKind) => {
  const source = SOURCES[kind];
  const { zoom, side, tiles } = pictureOfSquare(lat, lon, size, source.maxZoom);
  const canvas = new OffscreenCanvas(side, side);
  const context = canvas.getContext('2d')!;
  await Promise.all(
    tiles.map(async ({ x, y, left, top }) => {
      const response = await fetchTile(source.url(zoom, x, y));
      if (!response) {
        throw new Error(t('terrain.place.offline'));
      }
      context.drawImage(await createImageBitmap(await response.blob()), left, top, TILE, TILE);
    }),
  );
  const blob = await canvas.convertToBlob({ type: source.type, quality: 0.85 });
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
};

/** the picture on the ground, all over it */
const lay = (editor: Editor, terrain: Instance, kind: MapKind, image: string) => {
  const data = terrainOf(terrain.definition)!;
  layOn(editor, terrain, { name: t(`terrain.map.${kind}Name`), color: '#ffffff', opacity: 1, image }, [0, 0, data.width, data.depth]);
};

const placedTerrain = (editor: Editor) => {
  const [only, more] = editor.selected();
  const terrain = only?.kind === 'instance' && !more ? terrainInstance(editor.entities, only.id) : null;
  return terrain && terrainOf(terrain.definition)?.geo ? terrain : null;
};
export const canMap = (editor: Editor) => !!placedTerrain(editor);

let loading = false;
export const startMap = async (editor: Editor, kind: MapKind) => {
  const terrain = placedTerrain(editor);
  if (!terrain || loading) {
    return;
  }
  const { geo, width } = terrainOf(terrain.definition)!;
  const id = terrain.id;
  loading = true;
  editor.toast(t('terrain.map.loading'));
  try {
    const image = await pictureOf(geo!.lat, geo!.lon, width, kind);
    // the model may have changed meanwhile
    const now = terrainInstance(editor.entities, id);
    if (now) {
      editor.commit(LABEL, () => lay(editor, now, kind, image));
      editor.toast(t('terrain.map.done', { credit: SOURCES[kind].credit }));
    }
  } catch (error) {
    editor.toast((error as Error).message);
  } finally {
    loading = false;
  }
};

/** pictures fetched for scripts – a script asks again once they are here (retryAfter), or why not */
const fetched = new Map<string, Promise<string>>();
const ready = new Map<string, string | Error>();

/** s3d.terrainMap – the satellite picture ('photo', default) or the map ('map') of a placed terrain laid on it */
export const terrainMap = (api: ScriptApi, terrain: GroupHandle, kind: MapKind = 'photo') => {
  const data = terrain?.inst && terrainOf(terrain.inst.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  if (!data.geo || !SOURCES[kind]) {
    throw new Error(t('terrain.map.notPlaced'));
  }
  const key = `${data.geo.lat},${data.geo.lon},${data.width},${kind}`;
  const image = ready.get(key);
  if (image instanceof Error) {
    // the next run tries again
    ready.delete(key);
    fetched.delete(key);
    throw image;
  }
  if (!image) {
    let request = fetched.get(key);
    if (!request) {
      request = pictureOf(data.geo.lat, data.geo.lon, data.width, kind);
      fetched.set(key, request);
      request.then(
        (done) => ready.set(key, done),
        (error: Error) => ready.set(key, error),
      );
    }
    const error = new Error(t('terrain.map.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = request;
    throw error;
  }
  lay(api.editor, terrain.inst, kind, image);
  return terrain;
};
