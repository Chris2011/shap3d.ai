// Sun study for Shap3D.ai: the shadows on the key days of the year, and the hours of sun every face gets on a day as
// colours – for gardens, terraces, solar panels and the neighbours. s3d.sunHours() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dSunStudyPanel from './S3dSunStudyPanel.vue';
import { MESSAGES, useRuntime } from './runtime';
import { drawResult, modelChanged, studyNow } from './study';
import { injectStyles } from './styles';

/** its icon: in the plugin manager, on its tiles */
const PLUGIN_ICON =
  '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="9" r="3.2"/><path d="M9 2.5v1.6M9 13.9v1.6M2.5 9h1.6M13.9 9h1.6M4.4 4.4l1.1 1.1M12.5 12.5l1.1 1.1M4.4 13.6l1.1-1.1M12.5 5.5l1.1-1.1"/><path d="M12.5 20.5h8v-7z"/></g>';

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
