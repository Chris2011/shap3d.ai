// Add location: type an address (found with OpenStreetMap's Nominatim) or a latitude/longitude (as copied from a map)
// and the size of the square – the ground there comes in as a terrain from the open Terrain Tiles (Mapzen/AWS, from SRTM, Copernicus and national surveys), its centre at the
// origin, north along green; the model's latitude follows for the sun. One undo step. s3d.terrainAt() for scripts.
import { parseLength } from '../../../core/units';
import { Tool, type Editor } from '../../../engine/editor';
import type { ScriptApi } from '../../../scripting/api';
import { language, t } from '../../../i18n';
import { TILE, heightsOfSquare, squareAround, zoomFor, type Tiles } from './geo';
import { addTerrainGroup } from './meshCommand';
import { bakeTerrain, newTerrain, setTerrain, type TerrainData } from './terrainData';

export const PLACE_TOOL = 'terrain.place';
const LABEL = 'terrain.place.command';
const ADDRESS_URL = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=';
const TILE_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/';
/** where the heights come from – to be named with them */
const CREDIT = 'Terrain Tiles: Mapzen, AWS Open Data (SRTM, Copernicus DEM, …)'; // i18n-ignore – source name

/** latitude, longitude and size from "47.42, 10.98; 2 km" – null when it is not that */
export const parsePlace = (text: string, units: Parameters<typeof parseLength>[1] = 'm') => {
  const [where, size] = text.split(';');
  const numbers = where.trim().match(/^(-?\d+(?:\.\d+)?)°?\s*(?:,\s*|\s+)(-?\d+(?:\.\d+)?)°?$/);
  if (!numbers) {
    return null;
  }
  const [lat, lon] = [Number(numbers[1]), Number(numbers[2])];
  const metres = sizeOf(size, units);
  return Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && metres != null ? { lat, lon, size: metres } : null;
};

const sizeOf = (text: string | undefined, units: Parameters<typeof parseLength>[1]) => {
  const metres = text?.trim() ? parseLength(text, units) : 1000;
  return metres != null && metres >= 10 && metres <= 20000 ? metres : null;
};

/** an address and the size from "Marienplatz, München; 500m" – null when it is no words or the size is wrong */
export const parseAddress = (text: string, units: Parameters<typeof parseLength>[1] = 'm') => {
  const [query, size] = text.split(';');
  const metres = sizeOf(size, units);
  return query.trim().length >= 3 && /\p{L}/u.test(query) && metres != null ? { query: query.trim(), size: metres } : null;
};

/** where an address is (OpenStreetMap's Nominatim, one request – its rules allow one a second) – an error when nowhere */
export const findAddress = async (query: string) => {
  const response = await fetch(ADDRESS_URL + encodeURIComponent(query), { headers: { 'Accept-Language': language.value } }).catch(
    () => null,
  );
  if (!response?.ok) {
    throw new Error(t('terrain.place.offline'));
  }
  const [found] = ((await response.json()) ?? []) as { lat: string; lon: string; display_name: string }[];
  if (!found || Math.abs(Number(found.lat)) > 85) {
    throw new Error(t('terrain.place.notFound', { query }));
  }
  return { lat: Number(found.lat), lon: Number(found.lon), name: found.display_name };
};

/** a place typed or given: coordinates as they are, an address looked up first – the terrain and where it is */
type Place = { size: number } & ({ lat: number; lon: number } | { query: string });
const fetchPlace = async (place: Place) => {
  const where = 'query' in place ? await findAddress(place.query) : { ...place, name: `${place.lat}, ${place.lon}` };
  return { data: await terrainOfPlace(where.lat, where.lon, place.size), name: where.name };
};

/** a tile – asked up to three times with a pause, a tile server drops a request now and then; null when it does not come */
export const fetchTile = async (url: string) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) {
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
    const response = await fetch(url).catch(() => null);
    if (response?.ok) {
      return response;
    }
  }
  return null;
};

/** the tiles' pixels – an error when one does not come */
const fetchTiles = async (tiles: [number, number][], zoom: number): Promise<Tiles> => {
  const found: Tiles = new Map();
  const canvas = new OffscreenCanvas(TILE, TILE);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  await Promise.all(
    tiles.map(async ([x, y]) => {
      // round the date line
      const wrapped = ((x % 2 ** zoom) + 2 ** zoom) % 2 ** zoom;
      const response = await fetchTile(`${TILE_URL}${zoom}/${wrapped}/${y}.png`);
      if (!response) {
        throw new Error(t('terrain.place.offline'));
      }
      const bitmap = await createImageBitmap(await response.blob());
      context.clearRect(0, 0, TILE, TILE);
      context.drawImage(bitmap, 0, 0);
      found.set(`${x}/${y}`, context.getImageData(0, 0, TILE, TILE).data);
    }),
  );
  return found;
};

/** the terrain of the square around the place: heights over its lowest point, which is `base` m above the sea */
export const terrainOfPlace = async (lat: number, lon: number, size: number) => {
  const data = newTerrain(size, size);
  const zoom = zoomFor(lat, size, size / data.columns);
  const { tiles, pixelAt } = squareAround(lat, lon, size, data.columns, zoom);
  const heights = heightsOfSquare(await fetchTiles(tiles, zoom), pixelAt, data.columns);
  let base = Infinity;
  for (const height of heights) {
    base = Math.min(base, height);
  }
  if (!Number.isFinite(base)) {
    throw new Error(t('terrain.place.offline'));
  }
  const terrain: TerrainData = { ...data, heights: heights.map((height) => height - base), geo: { lat, lon, base } };
  return terrain;
};

/** the model's latitude for the sun, north along green */
const placeModel = (editor: Editor, lat: number) => {
  editor.model.settings.latitude = Math.round(lat * 100) / 100;
  editor.model.settings.north = 0;
};

/** typing the place in the measurements box; the ground comes in when it has been fetched */
export class PlaceTool extends Tool {
  id = 'place'; // registered as terrain.place
  name = LABEL;
  vcbLabel = 'terrain.place.vcb';
  private loading = false;

  status() {
    return t(this.loading ? 'terrain.place.loading' : 'terrain.place.status');
  }

  busy() {
    return this.loading;
  }

  onVcb(text: string) {
    const { units } = this.editor.model.settings;
    const place: Place | null = parsePlace(text, units) ?? parseAddress(text, units);
    if (!place || this.loading) {
      return false;
    }
    this.loading = true;
    this.editor.refreshStatus();
    fetchPlace(place)
      .then(({ data, name }) => {
        this.editor.commit(LABEL, () => {
          addTerrainGroup(this.editor, data, [-place.size / 2, -place.size / 2, 0]);
          placeModel(this.editor, data.geo!.lat);
        });
        this.editor.setTool('select');
        this.editor.zoomExtents();
        this.editor.toast(t('terrain.place.done', { name, base: Math.round(data.geo!.base), credit: CREDIT }));
      })
      .catch((error: Error) => this.editor.toast(error.message))
      .finally(() => {
        this.loading = false;
        this.editor.refreshStatus();
      });
    return true;
  }
}

/** places fetched for scripts – a script asks again once they are here (retryAfter) and finds them, or why not */
const fetched = new Map<string, Promise<{ data: TerrainData }>>();
const ready = new Map<string, { data: TerrainData } | Error>();

type AtOptions = { size?: number | string; name?: string };
/**
 * s3d.terrainAt – the ground around a latitude/longitude, or around an address, as a terrain group centred on the
 * origin; returns it
 */
export const terrainAt = (api: ScriptApi, lat: number | string, lon?: number | AtOptions, more: AtOptions = {}) => {
  const opts = typeof lat === 'string' ? ((lon as AtOptions | undefined) ?? {}) : more;
  const size = opts.size != null ? api.length(opts.size) : 1000;
  const place: Place | null = typeof lat === 'string' ? parseAddress(`${lat}; ${size}`) : parsePlace(`${lat}, ${lon}; ${size}`);
  if (!place) {
    throw new Error(t('terrain.place.bad'));
  }
  const key = 'query' in place ? `${place.query};${place.size}` : `${place.lat},${place.lon},${place.size}`;
  const found = ready.get(key);
  const data = found instanceof Error ? found : found?.data;
  if (data instanceof Error) {
    // the next run tries again
    ready.delete(key);
    fetched.delete(key);
    throw data;
  }
  if (!data) {
    let loading = fetched.get(key);
    if (!loading) {
      loading = fetchPlace(place);
      fetched.set(key, loading);
      loading.then(
        (done) => ready.set(key, done),
        (error: Error) => ready.set(key, error),
      );
    }
    const error = new Error(t('terrain.place.loading')) as Error & { retryAfter?: Promise<unknown> };
    error.retryAfter = loading;
    throw error;
  }
  const group = api.group(
    opts.name ?? 'Gelände', // i18n-ignore – default name (s3d API)
    (inner) => {
      bakeTerrain(inner.ents, data, api.editor.model);
    },
  );
  setTerrain(group.inst.definition, data);
  placeModel(api.editor, data.geo!.lat);
  return group.move([-place.size / 2, -place.size / 2, 0]);
};
