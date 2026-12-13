// The asset library: MakeHuman's community index searched online, assets downloaded on a click and kept in the
// browser (IndexedDB, through the plugin's file storage) – usable offline from then on –, and zips and folders loaded
// from the disk (an asset pack, a MakeHuman installation's data folder, own work). Nothing is fetched without a click.
import type { ScriptApi } from '../../../src/scripting/api';
import { unzip } from '../../../src/plugins/pluginSources';
import { reactive } from 'vue';
import { assetsFromFiles, entriesOf, isAssetFile, isMainFile, type AssetEntry, type AssetKind, type LocalFile } from './assets';
import { pluginContext, t } from './runtime';

const INDEX_URL = 'https://www.makehumancommunity.org/sites/default/files/assets.json';
const INDEX_FILE = 'index/assets.json';
const LIBRARY_KEY = 'library';
/** above this a load from the disk asks first – a MakeHuman installation with its skins is gigabytes */
const ASK_ABOVE = 200 * 1024 * 1024;

interface LibraryState {
  /** the community's assets, once the index has been read */
  index: AssetEntry[] | null;
  /** the assets kept in the library – their files are paths in the plugin's storage */
  stored: AssetEntry[];
  /** what is being done just now, for the panel */
  busy: string;
  error: string;
}
let state: LibraryState | null = null;
/** the library's state – made on first use, when the app's Vue is there */
export const libraryState = () =>
  (state ??= reactive<LibraryState>({
    index: null,
    stored: pluginContext().storage.get<AssetEntry[]>(LIBRARY_KEY, []),
    busy: '',
    error: '',
  }));

const save = () => pluginContext().storage.set(LIBRARY_KEY, libraryState().stored);
const keep = (entry: AssetEntry) => {
  const current = libraryState();
  current.stored = [...current.stored.filter((other) => other.id !== entry.id), entry];
  save();
};
export const isStored = (id: string) => libraryState().stored.some((entry) => entry.id === id);

/** runs a library job with its message in the panel; its error lands there too */
const job = async <T>(message: string, work: () => Promise<T>) => {
  const current = libraryState();
  current.busy = message;
  current.error = '';
  try {
    return await work();
  } catch (error) {
    current.error = (error as Error).message;
    return undefined;
  } finally {
    current.busy = '';
  }
};

/** the community index – the copy kept from the last time, or (on a click, or with `fresh`) read anew from the web */
export const loadIndex = (fresh = false) =>
  job(t('humans.library.loadingIndex'), async () => {
    const { storage, net } = pluginContext();
    let file = fresh ? undefined : await storage.files.get(INDEX_FILE);
    if (!file) {
      file = await (await net.fetch(INDEX_URL)).blob();
      await storage.files.put(INDEX_FILE, file);
    }
    libraryState().index = entriesOf(JSON.parse(await file.text()));
  });

const fileNameOf = (url: string) => decodeURIComponent(url.split('/').pop() ?? url).replace(/[^\w.-]+/g, '_');

/** a community asset's files – and its picture – downloaded into the library */
export const download = (entry: AssetEntry) =>
  job(t('humans.library.downloading', { title: entry.title }), async () => {
    const { storage, net } = pluginContext();
    const folder = `library/${entry.id}`;
    const files: Record<string, string> = {};
    const links = {
      ...entry.files,
      ...(entry.picture && !Object.values(entry.files).includes(entry.picture)
        ? { [`picture-${fileNameOf(entry.picture)}`]: entry.picture }
        : {}),
    };
    for (const [name, url] of Object.entries(links)) {
      const path = `${folder}/${fileNameOf(name)}`;
      await storage.files.put(path, await (await net.fetch(url)).blob());
      files[name] = path;
    }
    const picture = entry.picture && Object.entries(links).find(([, url]) => url === entry.picture)?.[0];
    keep({
      ...entry,
      files: Object.fromEntries(Object.entries(files).filter(([name]) => !name.startsWith('picture-'))),
      ...(picture ? { picture: files[picture] } : {}),
    });
  });

/** an asset out of the library, its files with it */
export const removeStored = (id: string) =>
  job(t('humans.library.removing'), async () => {
    const { storage } = pluginContext();
    const pathsOf = (entry?: AssetEntry) => [...Object.values(entry?.files ?? {}), ...(entry?.picture ? [entry.picture] : [])];
    const entry = libraryState().stored.find((other) => other.id === id);
    // a file another asset uses too (a mesh, a texture of a pack) stays
    const stillUsed = new Set(
      libraryState()
        .stored.filter((other) => other.id !== id)
        .flatMap(pathsOf),
    );
    for (const path of pathsOf(entry).filter((own) => !stillUsed.has(own))) {
      await storage.files.remove(path);
    }
    libraryState().stored = libraryState().stored.filter((other) => other.id !== id);
    save();
  });

/** files from the disk – a folder's, or a zip's unpacked – kept as assets; returns how many came in */
export const importFiles = (files: File[]) =>
  job(t('humans.library.importing'), async () => {
    const unpacked: File[] = [];
    for (const file of files) {
      unpacked.push(...(/\.zip$/i.test(file.name) ? await unzip(file) : [file]));
    }
    // the path within the folder or zip, without the folder picked or the zip's own top folder
    const pathOf = (file: File) => (file.webkitRelativePath || file.name).replace(/\\/g, '/').replace(/^package\//, '');
    const wanted = unpacked.filter((file) => isAssetFile(pathOf(file)));
    const size = wanted.reduce((sum, file) => sum + file.size, 0);
    if (
      size > ASK_ABOVE &&
      !(await pluginContext().ui.confirm(t('humans.library.askLarge', { count: wanted.length, megabytes: Math.round(size / 1e6) })))
    ) {
      return 0;
    }
    const local: LocalFile[] = [];
    for (const file of wanted) {
      local.push({ path: pathOf(file), ...(isMainFile(file.name) ? { text: await file.text() } : {}) });
    }
    const entries = assetsFromFiles(local);
    const used = new Set(entries.flatMap((entry) => [...Object.values(entry.files), ...(entry.picture ? [entry.picture] : [])]));
    const { storage } = pluginContext();
    for (const file of wanted) {
      const path = pathOf(file);
      if (used.has(path)) {
        await storage.files.put(`library/local/${path}`, file);
      }
    }
    for (const entry of entries) {
      keep({
        ...entry,
        files: Object.fromEntries(Object.entries(entry.files).map(([name, path]) => [name, `library/local/${path}`])),
        ...(entry.picture ? { picture: `library/local/${entry.picture}` } : {}),
      });
    }
    return entries.length;
  });

/**
 * The path of a kept asset's colour picture when its material names one the download does not have – the community's
 * site renames uploaded pictures (frenchbobblonde.png comes as frenchbob1.png): its picture that is neither the
 * preview nor a normal, bump or specular map
 */
export const colourPicturePath = (entry: AssetEntry) =>
  Object.entries(entry.files).find(
    ([name, path]) =>
      /\.(png|jpe?g)$/i.test(name) &&
      path !== entry.picture &&
      !/normal|bump|spec|disp|rough|metal|alpha|_ao\b|thumb|render|mhgui/i.test(name),
  )?.[1];

/** a kept file's text (an .mhm, an .mhclo …) */
export const storedText = async (path: string) => (await pluginContext().storage.files.get(path))?.text();

/** pictures of kept assets as object URLs – made once each */
const pictures = new Map<string, Promise<string>>();
export const pictureOf = (entry: AssetEntry) => {
  if (!entry.picture) {
    return Promise.resolve('');
  }
  if (/^https?:/.test(entry.picture)) {
    return Promise.resolve(entry.picture);
  }
  let url = pictures.get(entry.picture);
  if (!url) {
    url = pluginContext()
      .storage.files.get(entry.picture)
      .then((blob) => (blob ? URL.createObjectURL(blob) : ''));
    pictures.set(entry.picture, url);
  }
  return url;
};

/** s3d.humanLibrary – the assets kept in the library (of a kind, if given): id, title, kind, author, licence, files */
export const humanLibrary = (_api: ScriptApi, kind?: AssetKind) =>
  libraryState()
    .stored.filter((entry) => !kind || entry.kind === kind)
    .map(({ id, title, kind: entryKind, category, author, license, files }) => ({
      id,
      title,
      kind: entryKind,
      category,
      author,
      license,
      files: Object.keys(files),
    }));
