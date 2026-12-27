// The commands of the File menu.
import { autosaveOn } from '../defaults';
import { clearSession } from '../session';
import { openNewTab } from '../modelTabs';
import { t } from '../../i18n';
import type { CommandDefinition } from './types';
import { pickFile, pickFiles, purgeReminder, saveModel, exportAs } from './files';
import { COMPANION_EXTS, importFile, importFiles, IMPORT_EXTS } from './importFile';
import { IMAGE_EXTS } from './importImage';
import { pluginImporters } from '../../plugins/fileFormats';
import { rememberProject } from '../projects';
import { listVersions, saveVersion } from '../versions';
import { openProjects } from '../../components/projectsState';

/** The commands of the File menu – in menu order */
export const FILE_COMMANDS: CommandDefinition[] = [
  {
    id: 'new',
    shortcut: 'Ctrl+N',
    group: 'file',
    run: async (editor) => {
      if (editor.ui.saved || (await editor.confirm(t('confirm.discardChanges')))) {
        editor.newModel();
      }
    },
  },
  { id: 'newTab', group: 'file', run: (editor) => openNewTab(editor) },
  {
    id: 'open',
    shortcut: 'Ctrl+O',
    group: 'file',
    run: async (editor) => {
      const file = await pickFile('.json,.shap3d.json,application/json');
      if (file) {
        await importFile(editor, file).catch((error) => editor.toast(String(error.message ?? error)));
      }
    },
  },
  { id: 'projects', group: 'file', run: () => openProjects() },
  { id: 'save', shortcut: 'Ctrl+S', group: 'file', run: (editor) => saveModel(editor) },
  {
    id: 'saveVersion',
    group: 'file',
    run: async (editor) => {
      const name = await editor.prompt(t('versions.name'), t('versions.suggested', { number: (await listVersions(editor)).length + 1 }));
      if (name?.trim()) {
        const saved = await saveVersion(editor, name.trim());
        editor.toast(t('versions.saved', { name: saved.name }));
      }
    },
  },
  {
    id: 'toggleAutosave',
    group: 'file',
    run: () => {
      autosaveOn.value = !autosaveOn.value;
      if (!autosaveOn.value) {
        // off means nothing comes back after a reload either
        void clearSession();
      }
    },
    checked: () => autosaveOn.value,
  },
  {
    id: 'togglePurgeReminder',
    group: 'file',
    run: () => {
      purgeReminder.value = !purgeReminder.value;
    },
    checked: () => purgeReminder.value,
  },
  {
    id: 'saveLocal',
    group: 'file',
    run: (editor) => {
      try {
        localStorage.setItem('s3d:saved', JSON.stringify(editor.model.toJSON()));
        editor.ui.saved = true;
        void rememberProject(editor);
        editor.toast(t('toast.savedInBrowser'));
      } catch {
        editor.toast(t('toast.saveFailed'));
      }
    },
  },
  {
    id: 'loadLocal',
    group: 'file',
    run: (editor) => {
      try {
        const saved = localStorage.getItem('s3d:saved');
        if (saved) {
          editor.loadJSON(JSON.parse(saved));
        } else {
          editor.toast(t('toast.noSavedModel'));
        }
      } catch {
        editor.toast(t('toast.loadFailed'));
      }
    },
  },
  {
    id: 'import',
    group: 'file',
    run: async (editor) => {
      // with the 3D file its .mtl, .bin and pictures may be picked too
      const files = await pickFiles(
        [...IMPORT_EXTS, ...IMAGE_EXTS, ...pluginImporters.keys(), ...COMPANION_EXTS].map((ext) => '.' + ext).join(','),
      );
      if (files.length) {
        await importFiles(editor, files, { ask: true }).catch((error) => editor.toast(String(error.message ?? error)));
      }
    },
  },
  { id: 'export-glb', group: 'file', run: (editor) => exportAs(editor, 'glb') },
  { id: 'export-gltf', group: 'file', run: (editor) => exportAs(editor, 'gltf') },
  { id: 'export-stl', group: 'file', run: (editor) => exportAs(editor, 'stl') },
  { id: 'export-obj', group: 'file', run: (editor) => exportAs(editor, 'obj') },
  { id: 'export-png', group: 'file', run: (editor) => exportAs(editor, 'png') },
  {
    id: 'print',
    group: 'file',
    run: (editor) => {
      const url = editor.viewer.snapshot();
      const printWindow = window.open('');
      if (printWindow) {
        printWindow.document.write(`<img src="${url}" style="max-width:100%">`);
        printWindow.document.close();
        printWindow.onload = () => printWindow.print();
        setTimeout(() => printWindow.print(), 300);
      }
    },
  },
];
