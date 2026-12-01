import { reactive } from 'vue';
import type { Editor } from './editor';
import { t } from '../i18n';

/** A model that is not shown right now: its text, undo steps and view. */
export interface ParkedModel {
  text: string;
  history: ReturnType<Editor['takeHistory']>;
  camera: ReturnType<Editor['viewer']['rig']['getState']>;
  saved: boolean;
}
export interface ModelTab {
  id: number;
  name: string;
  /** missing on the tab shown */
  parked?: ParkedModel;
}

/**
 * Several models open at once. One editor shows one model; the others wait as text, with their own undo steps and view.
 */
export const modelTabs = reactive({ list: [] as ModelTab[], active: 0 });

let nextTabId = 1;

/** the tab shown, made on first use */
const shownTab = (editor: Editor) => {
  let tab = modelTabs.list.find((candidate) => candidate.id === modelTabs.active);
  if (!tab) {
    tab = { id: nextTabId++, name: editor.model.name };
    modelTabs.list.push(tab);
    modelTabs.active = tab.id;
  }
  return tab;
};

/** the tabs for keeping the session: the one shown without its model (that is kept on its own) */
export const tabsForSession = () => ({ active: modelTabs.active, list: modelTabs.list.map((tab) => ({ ...tab })) });

/** the tabs as the session kept them – the one shown takes the model already loaded */
export const restoreTabs = (stored: { active: number; list: ModelTab[] }) => {
  modelTabs.list.splice(0, modelTabs.list.length, ...stored.list);
  modelTabs.active = stored.active;
  nextTabId = Math.max(0, ...stored.list.map((tab) => tab.id)) + 1;
};

const park = (editor: Editor) => {
  const tab = shownTab(editor);
  tab.name = editor.model.name;
  tab.parked = {
    text: JSON.stringify(editor.model.toJSON()),
    history: editor.takeHistory(),
    camera: editor.viewer.rig.getState(),
    saved: editor.ui.saved,
  };
};

/** a new empty model in a tab of its own – `name` names it (e.g. after a file opened into it) */
export const openNewTab = (editor: Editor, name?: string) => {
  editor.setTool('select');
  park(editor);
  const tab: ModelTab = { id: nextTabId++, name: '' };
  modelTabs.list.push(tab);
  modelTabs.active = tab.id;
  editor.newModel();
  if (name) {
    editor.model.name = name;
  }
  tab.name = editor.model.name;
};

const unpark = (editor: Editor, tab: ModelTab) => {
  const { text, history, camera, saved } = tab.parked!;
  tab.parked = undefined;
  modelTabs.active = tab.id;
  editor.loadJSON(JSON.parse(text));
  editor.restoreHistory(history);
  editor.viewer.rig.applyState(camera, false);
  editor.ui.saved = saved;
};

export const switchTab = (editor: Editor, id: number) => {
  const tab = modelTabs.list.find((candidate) => candidate.id === id);
  if (tab?.parked) {
    editor.setTool('select');
    park(editor);
    unpark(editor, tab);
  }
};

export const closeTab = async (editor: Editor, id: number) => {
  const tab = modelTabs.list.find((candidate) => candidate.id === id);
  if (!tab || modelTabs.list.length < 2) {
    return;
  }
  const saved = tab.parked ? tab.parked.saved : editor.ui.saved;
  if (!saved && !(await editor.confirm(t('confirm.discardChanges')))) {
    return;
  }
  const index = modelTabs.list.indexOf(tab);
  modelTabs.list.splice(index, 1);
  if (!tab.parked) {
    editor.setTool('select');
    unpark(editor, modelTabs.list[Math.max(0, index - 1)]);
  }
};

/** has the user done something with the model shown – not a fresh start with nothing but the scale figure? */
export const modelHasWork = (editor: Editor) => editor.ui.canUndo || !editor.ui.saved;

/** the tab holding the model saved as `projectId` – the one shown included */
const tabWithProject = (editor: Editor, projectId: string) =>
  editor.model.settings.projectId === projectId
    ? shownTab(editor)
    : modelTabs.list.find((tab) => tab.parked && JSON.parse(tab.parked.text).settings?.projectId === projectId);

/**
 * Opens a saved model (its JSON): shows its tab when it is open already; otherwise, with work in the model shown,
 * asks whether it replaces that one or opens in a tab of its own. false: cancelled.
 */
export const openModel = async (editor: Editor, json: { name?: string; settings?: { projectId?: string } }, name?: string) => {
  const projectId = json.settings?.projectId;
  const open = projectId ? tabWithProject(editor, projectId) : undefined;
  if (open) {
    switchTab(editor, open.id);
    return true;
  }
  if (modelHasWork(editor)) {
    const choice = await editor.choose(t('openModel.where.title', { name: name ?? json.name ?? '' }), t('openModel.where.text'), [
      { id: 'here', label: t('openModel.where.here') },
      { id: 'new', label: t('openModel.where.new') },
    ]);
    if (!choice) {
      return false;
    }
    if (choice === 'new') {
      openNewTab(editor);
    } else if (!editor.ui.saved && !(await editor.confirm(t('confirm.discardChanges')))) {
      return false;
    }
  }
  editor.loadJSON(json);
  if (name) {
    editor.model.name = name;
  }
  shownTab(editor).name = editor.model.name;
  return true;
};
