// Analysis views for Shap3D.ai: draft against a pull direction, zebra stripes and the bend at each corner, laid over the
// faces – to check parts for moulding and 3D printing and how smoothly surfaces join. s3d.analysis() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dAnalysisPanel from './S3dAnalysisPanel.vue';
import { drawOverlay, rebuild, useAnalysisState, type AnalysisMode, type Axis } from './overlay';
import { MESSAGES, useRuntime } from './runtime';
import { injectStyles } from './styles';

// its icon – docs/icon.svg, also shown by the plugin catalog and portal
import PLUGIN_ICONSvg from '../docs/icon.svg?raw';

const PLUGIN_ICON = PLUGIN_ICONSvg;

const analysisPlugin: S3dPlugin = {
  id: 'analysis',
  name: 'analysis.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'analysis.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    // without a tile: the app adds the command "Analysis…" (menu Plugins, command palette)
    context.panels.register({ id: 'panel', label: 'analysis.plugin.name', component: S3dAnalysisPanel, icon: 'eye' });
    context.onDispose(context.render.pass(drawOverlay));
    // the view follows the model
    const follow = () => useAnalysisState().mode !== 'off' && rebuild(context.editor);
    context.onDispose(context.events.onUndoStep(follow));
    context.onDispose(context.events.onNewModel(follow));
    context.onDispose(() => {
      useAnalysisState().mode = 'off';
      rebuild(context.editor);
    });
    context.script.extend(
      'analysis',
      (_api, mode: AnalysisMode = 'draft', options: { least?: number; pull?: Axis; stripes?: number } = {}) => {
        const state = useAnalysisState();
        if (!['off', 'draft', 'zebra', 'bend'].includes(mode)) {
          throw new Error(`analysis: ${mode}?`); // i18n-ignore – names the wrong argument
        }
        Object.assign(state, { mode }, options);
        rebuild(context.editor);
        return mode;
      },
      {
        category: 'Plugins',
        signature: "s3d.analysis('draft' | 'zebra' | 'bend' | 'off', { least, pull, stripes })",
        description: 'analysis.script.analysis',
        example: "s3d.analysis('draft', { least: 2, pull: 'z' });",
      },
    );
  },
};

export default analysisPlugin;
