/**
 * The session: everything set on the page comes back after a reload – the model (saved or not), its undo steps, the
 * other model tabs with theirs, the view (camera), the open group, the selection, the panel shown, the polygon view
 * and a plugin's mode or workspace. Kept in the browser (IndexedDB – the undo steps do not fit into localStorage),
 * written a moment after each change and when the page is hidden. _File › Autosave (in the browser)_ off keeps nothing.
 */
import { watch } from 'vue';
import type { Editor } from './editor';
import type { HistoryEntry } from './editor/tool';
import type { PackedSnapshot } from './history';
import type { CameraState } from '../core/document';
import type { EntityRef } from '../core/model';
import { autosaveOn } from './defaults';
import { meshView } from './meshView';
import { modelTabs, restoreTabs, tabsForSession, type ModelTab } from './modelTabs';
import { openPanel, PANEL_INFO } from '../components/panelState';
import { MODES, WORKSPACES, modeState, switchView, workspaceState } from '../plugins/uiExtensions';

const DATABASE = 's3d-session';
const STORE = 'session';
/** the model and the view – small, written often */
const STATE_KEY = 'state';
/** the undo steps of all tabs – big, written only when they changed */
const HISTORY_KEY = 'history';
/** what the autosave of earlier versions left in localStorage – read once, then removed */
const OLD_AUTOSAVE = 's3d:autosave';

interface StoredEntry {
  label: string;
  path: number[];
  bytes: number;
  /** indices into the pool of texts – steps share most of their texts */
  rest: number;
  pictures: number;
  root: number;
  definitions: number[];
}
interface StoredHistory {
  undo: StoredEntry[];
  redo: StoredEntry[];
}
interface StoredHistories {
  pool: string[];
  /** the tab shown */
  shown: StoredHistory;
  /** the parked tabs by id */
  parked: Record<number, StoredHistory>;
}
type StoredTab = Omit<ModelTab, 'parked'> & { parked?: { text: string; camera: CameraState; saved: boolean } };
interface StoredState {
  version: 1;
  model: unknown;
  saved: boolean;
  camera: CameraState;
  /** ids of the groups opened, outermost first */
  path: number[];
  selection: EntityRef[];
  panel: string | null;
  meshView: typeof meshView;
  mode: string | null;
  workspace: string | null;
  tabs: { active: number; list: StoredTab[] };
}

// ------------------------------------------------------------ storage

const openDatabase = () =>
  new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const write = async (values: Record<string, unknown>) => {
  const database = await openDatabase();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, 'readwrite');
      for (const [key, value] of Object.entries(values)) {
        transaction.objectStore(STORE).put(value, key);
      }
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
    });
  } finally {
    database.close();
  }
};

const read = async <T>(key: string) => {
  const database = await openDatabase();
  try {
    return await new Promise<T | undefined>((resolve, reject) => {
      const request = database.transaction(STORE).objectStore(STORE).get(key);
      request.onsuccess = () => resolve(request.result as T | undefined);
      request.onerror = () => reject(request.error);
    });
  } finally {
    database.close();
  }
};

/** forgets the session – nothing comes back after the next reload */
export const clearSession = async () => {
  try {
    const database = await openDatabase();
    database.transaction(STORE, 'readwrite').objectStore(STORE).clear();
    database.close();
    localStorage.removeItem(OLD_AUTOSAVE);
  } catch {
    /* storage unavailable */
  }
};

// ------------------------------------------------------------ undo steps

/** the undo steps of every tab as one pool of texts and indices into it – a text shared by steps is kept once */
const packHistories = (
  shown: { undo: HistoryEntry[]; redo: HistoryEntry[] },
  parked: Map<number, { undo: HistoryEntry[]; redo: HistoryEntry[] }>,
) => {
  const pool: string[] = [];
  const index = new Map<string, number>();
  const textId = (text: string) => {
    let id = index.get(text);
    if (id === undefined) {
      id = pool.push(text) - 1;
      index.set(text, id);
    }
    return id;
  };
  const entry = ({ label, path, snap }: HistoryEntry): StoredEntry => ({
    label,
    path,
    bytes: snap.bytes,
    rest: textId(snap.rest),
    pictures: textId(snap.pictures),
    root: textId(snap.root),
    definitions: snap.definitions.map(textId),
  });
  const history = (stacks: { undo: HistoryEntry[]; redo: HistoryEntry[] }): StoredHistory => ({
    undo: stacks.undo.map(entry),
    redo: stacks.redo.map(entry),
  });
  const result: StoredHistories = { pool, shown: history(shown), parked: {} };
  for (const [id, stacks] of parked) {
    result.parked[id] = history(stacks);
  }
  return result;
};

const unpackHistory = (stored: StoredHistory | undefined, pool: string[]) => {
  const entry = ({ label, path, bytes, rest, pictures, root, definitions }: StoredEntry): HistoryEntry => ({
    label,
    path,
    snap: {
      bytes,
      rest: pool[rest],
      pictures: pool[pictures],
      root: pool[root],
      definitions: definitions.map((id) => pool[id]),
    } as PackedSnapshot,
  });
  return { undo: (stored?.undo ?? []).map(entry), redo: (stored?.redo ?? []).map(entry) };
};

// ------------------------------------------------------------ keeping

let lastHistoryRev = -1;

/** writes the session now; the undo steps only when they changed since the last time */
export const saveSession = async (editor: Editor) => {
  if (!autosaveOn.value) {
    return;
  }
  const tabs = tabsForSession();
  const state: StoredState = {
    version: 1,
    model: editor.model.toJSON(),
    saved: editor.ui.saved,
    camera: editor.viewer.rig.getState(),
    path: editor.activePath.map((instance) => instance.id),
    selection: editor.selected(),
    panel: openPanel.value,
    meshView: { ...meshView },
    mode: modeState.active,
    workspace: workspaceState.active,
    tabs: {
      active: tabs.active,
      list: tabs.list.map(({ parked, ...tab }) => ({
        ...tab,
        parked: parked && { text: parked.text, camera: parked.camera, saved: parked.saved },
      })),
    },
  };
  const values: Record<string, unknown> = { [STATE_KEY]: JSON.parse(JSON.stringify(state)) };
  // switching tabs hands the undo steps over and back – that counts too
  const historyRev = editor.ui.historyRev;
  if (historyRev !== lastHistoryRev) {
    const parked = new Map(tabs.list.filter((tab) => tab.parked).map((tab) => [tab.id, tab.parked!.history]));
    values[HISTORY_KEY] = packHistories(editor.peekHistory(), parked);
  }
  try {
    await write(values);
    lastHistoryRev = historyRev;
    localStorage.removeItem(OLD_AUTOSAVE);
  } catch {
    /* storage full or unavailable – the next change tries again */
  }
};

/** runs `apply` once `ready` holds – a plugin's panel or mode may come a moment after the page */
const whenReady = (ready: () => boolean, apply: () => void) => {
  if (ready()) {
    apply();
    return;
  }
  const stop = watch(ready, (now) => {
    if (now) {
      stop();
      apply();
    }
  });
  // plugins load after the page – a slow start may take a while
  setTimeout(stop, 60000);
};

/** brings the last session back; false when there is none */
export const restoreSession = async (editor: Editor): Promise<boolean> => {
  let state: StoredState | undefined;
  let histories: StoredHistories | undefined;
  try {
    [state, histories] = await Promise.all([read<StoredState>(STATE_KEY), read<StoredHistories>(HISTORY_KEY)]);
  } catch {
    /* storage unavailable */
  }
  if (!state?.model) {
    // the autosave of earlier versions: the model only
    try {
      const old = JSON.parse(localStorage.getItem(OLD_AUTOSAVE) ?? 'null');
      if (old?._dirty) {
        editor.loadJSON(old);
        editor.ui.saved = false;
        return true;
      }
    } catch {
      /* broken autosave */
    }
    return false;
  }
  const pool = histories?.pool ?? [];
  editor.restoreModel(state.model, state.path);
  editor.restoreHistory(unpackHistory(histories?.shown, pool));
  editor.ui.saved = state.saved;
  editor.viewer.rig.applyState(state.camera, false);
  editor.select(state.selection);
  editor.pruneSelection();
  restoreTabs({
    active: state.tabs.active,
    list: state.tabs.list.map((tab) => ({
      ...tab,
      parked: tab.parked && { ...tab.parked, history: unpackHistory(histories?.parked[tab.id], pool) },
    })),
  });
  Object.assign(meshView, state.meshView);
  const mode = state.mode,
    workspace = state.workspace ?? mode;
  if (workspace) {
    whenReady(
      () => [...MODES, ...WORKSPACES].some((view) => view.id === workspace),
      () => switchView(editor, workspace),
    );
  }
  const panel = state.panel;
  if (panel) {
    whenReady(
      () => PANEL_INFO.some((info) => info.id === panel),
      () => (openPanel.value = panel),
    );
  }
  lastHistoryRev = editor.ui.historyRev;
  editor.invalidate();
  return true;
};

/** writes the session a moment after each change, and right away when the page is hidden or left */
export const keepSession = (editor: Editor) => {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const soon = () => {
    timer ??= setTimeout(() => {
      timer = null;
      void saveSession(editor);
    }, 800);
  };
  watch(
    () => [
      editor.ui.revision,
      editor.ui.selRev,
      editor.ui.historyRev,
      editor.ui.saved,
      editor.ui.contextName,
      openPanel.value,
      { ...meshView },
      modeState.active,
      workspaceState.active,
      modelTabs.active,
      modelTabs.list.length,
    ],
    soon,
  );
  // the camera moves without an event – looked at every two seconds
  let camera = JSON.stringify(editor.viewer.rig.getState());
  setInterval(() => {
    const now = JSON.stringify(editor.viewer.rig.getState());
    if (now !== camera) {
      camera = now;
      soon();
    }
  }, 2000);
  const now = () => void saveSession(editor);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && now());
  window.addEventListener('pagehide', now);
};
