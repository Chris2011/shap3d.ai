// SketchUp files for Shap3D.ai – reads and writes .skp in the browser with openskp, without SketchUp or its SDK.
// - opens .skp files (Import… / drag & drop) of SketchUp 4 to 2026: faces, edges, groups, components, materials, tags, dimensions
// - saves the model as .skp in SketchUp 2017 format (opens in SketchUp 2017 and later)
// All texts are message keys (i18n/<language>.json).
import type { S3dPlugin } from '../../../src/plugins/types';
import { exportSkp } from './exportSkp';
import { importSkp } from './importSkp';
import { MESSAGES, useRuntime } from './runtime';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const VERSION = '1.0.0';

const plugin: S3dPlugin = {
  id: 'sketchup',
  name: 'sketchup.plugin.name',
  version: VERSION,
  author: 'Shap3D.ai (openskp: Ahsan Mehmood)',
  icon: PLUGIN_ICON,
  description: 'sketchup.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);

    context.files.registerImporter({
      extensions: ['skp'],
      label: 'SketchUp (SKP)', // i18n-ignore – format name
      import: importSkp,
    });

    context.files.registerExporter({
      id: 'skp',
      label: 'SketchUp (SKP)', // i18n-ignore – format name
      fileName: (editor) => `${editor.model.name || 'model'}.skp`, // i18n-ignore – file name
      mimeType: 'application/vnd.sketchup.skp',
      export: exportSkp,
    });
  },
};

export default plugin;
