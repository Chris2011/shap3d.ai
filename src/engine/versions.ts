/**
 * Versions: named states of a model, kept in the browser (IndexedDB) with a small preview and a few numbers to compare
 * with. A version belongs to the model's project (`settings.projectId`); it can be brought back as one undo step or
 * opened as a copy of its own. Local only – no branches, no merging.
 */
import type { Editor } from './editor';
import { newId } from '../core/model';
import type { ModelStats } from '../core/versionStats';
import { viewThumbnail } from './scenes';

export interface VersionEntry {
  id: string;
  projectId: string;
  name: string;
  /** ms since 1970 */
  created: number;
  /** a small JPEG of the view (data URL) */
  thumbnail?: string;
  stats: ModelStats;
}

const DATABASE = 's3d-versions';
const ENTRIES = 'entries';
const MODELS = 'models';

const openDatabase = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(ENTRIES);
      request.result.createObjectStore(MODELS);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/** runs `work` on both stores in one transaction and resolves when it is written */
const withStores = async <T>(mode: IDBTransactionMode, work: (entries: IDBObjectStore, models: IDBObjectStore) => IDBRequest<T> | void) => {
  const database = await openDatabase();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const transaction = database.transaction([ENTRIES, MODELS], mode);
      const request = work(transaction.objectStore(ENTRIES), transaction.objectStore(MODELS));
      transaction.oncomplete = () => resolve(request ? request.result : undefined);
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
};

/** the model's numbers as they are now */
export const modelStats = (editor: Editor): ModelStats => {
  const { faces, edges } = editor.model.root.stats();
  return { faces, edges, groups: editor.model.definitions.size, materials: editor.model.materials.length };
};

/** the versions of the model shown, newest first */
export const listVersions = async (editor: Editor): Promise<VersionEntry[]> => {
  const projectId = editor.model.settings.projectId;
  if (!projectId) {
    return [];
  }
  const all = (await withStores<VersionEntry[]>('readonly', (entries) => entries.getAll())) ?? [];
  return all.filter((entry) => entry.projectId === projectId).sort((a, b) => b.created - a.created);
};

/** keeps the model as it is now as a version named `name` */
export const saveVersion = async (editor: Editor, name: string) => {
  const settings = editor.model.settings;
  settings.projectId ??= String(newId());
  const entry: VersionEntry = {
    id: String(newId()),
    projectId: settings.projectId,
    name,
    created: Date.now(),
    thumbnail: viewThumbnail(editor, 160),
    stats: modelStats(editor),
  };
  const json = JSON.stringify(editor.model.toJSON());
  await withStores('readwrite', (entries, models) => {
    entries.put(entry, entry.id);
    models.put(json, entry.id);
  });
  return entry;
};

const loadVersion = async (id: string) => {
  const json = await withStores<string>('readonly', (_, models) => models.get(id));
  if (!json) {
    throw new Error('missing');
  }
  return JSON.parse(json);
};

/** brings a version back into the model shown – one undo step, so it can be undone */
export const restoreVersion = async (editor: Editor, entry: VersionEntry) => {
  const json = await loadVersion(entry.id);
  editor.exitContext(true);
  editor.commit('versions.undo.restore', () => {
    editor.model.load({ ...json, settings: { ...json.settings, projectId: entry.projectId } });
  });
  editor.clearSelection();
};

/** opens a version as a model of its own (a new project) – what is shown now is replaced */
export const openVersionCopy = async (editor: Editor, entry: VersionEntry, name: string) => {
  const json = await loadVersion(entry.id);
  editor.loadJSON({ ...json, name, settings: { ...json.settings, projectId: String(newId()) } });
  editor.ui.saved = false;
};

export const removeVersion = (id: string) =>
  withStores('readwrite', (entries, models) => {
    entries.delete(id);
    models.delete(id);
  });
