// Sun study for Shap3D.ai: the shadows on the key days of the year, and the hours of sun every face gets on a day as
// colours – for gardens, terraces, solar panels and the neighbours. s3d.sunHours() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dSunStudyPanel from './S3dSunStudyPanel.vue';
import { MESSAGES, useRuntime } from './runtime';
import { drawResult, modelChanged, studyNow } from './study';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const sunStudyPlugin: S3dPlugin = {
  id: 'sunstudy',
  name: 'sunstudy.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'sunstudy.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    // without a tile: the app adds the command "Sun study…" (menu Plugins, command palette)
    context.panels.register({ id: 'panel', label: 'sunstudy.plugin.name', component: S3dSunStudyPanel, icon: 'sun' });
    context.onDispose(context.render.pass(drawResult));
    context.onDispose(context.events.onUndoStep(() => modelChanged(context.editor, false)));
    context.onDispose(context.events.onNewModel(() => modelChanged(context.editor, true)));
    context.script.extend(
      'sunHours',
      (_api, month?: number) => studyNow(context.editor, Number(month ?? context.editor.model.settings.shadowMonth)),
      {
        category: 'Plugins',
        signature: 's3d.sunHours(month)',
        description: 'sunstudy.script.sunHours',
        example: 'const { possible, most } = s3d.sunHours(6);',
      },
    );
  },
};

export default sunStudyPlugin;
