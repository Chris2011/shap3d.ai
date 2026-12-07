// STEP files for Shap3D.ai – reads .step/.stp with OpenCascade as WebAssembly (occt-import-js), loaded only while a
// file is read: assemblies become nested groups, parts groups of faces, colours model materials. s3d.step() for scripts.
// All texts are message keys (i18n/<language>.json).
import type { S3dPlugin } from '../../../src/plugins/types';
import { importStep, step } from './importStep';
import { MESSAGES, useRuntime } from './runtime';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const plugin: S3dPlugin = {
  id: 'step',
  name: 'step.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai (OpenCascade through occt-import-js)',
  icon: PLUGIN_ICON,
  description: 'step.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.files.registerImporter({
      extensions: ['step', 'stp'],
      label: 'STEP', // i18n-ignore – format name
      import: importStep,
    });
    context.script.extend('step', step, {
      category: 'Plugins',
      signature: 's3d.step(stepText, { at, name })',
      description: 'step.script.step',
      example: "const text = 'ISO-10303-21; …'; // a STEP file's text\ns3d.step(text, { at: [0, 0, 0], name: 'Bracket' });",
    });
  },
};

export default plugin;
