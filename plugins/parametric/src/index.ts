// Parametric components for Shap3D.ai (like dynamic components): a component that keeps its build function and its
// parameters – width, count, material … – and builds itself again when one changes, every copy with it.
// s3d.parametric() and s3d.parametricRebuild() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dParametricPanel from './S3dParametricPanel.vue';
import { parametric, parametricRebuild } from './build';
import { MESSAGES, useRuntime } from './runtime';
import { injectStyles } from './styles';

/** its icon: in the plugin manager, on its tiles */
const PLUGIN_ICON =
  '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2"/><circle cx="16" cy="12" r="2"/><circle cx="7" cy="18" r="2"/></g>';

const parametricPlugin: S3dPlugin = {
  id: 'parametric',
  name: 'parametric.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'parametric.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    // without a tile: the app adds the command "Parametric components…" (menu Plugins, command palette)
    context.panels.register({ id: 'panel', label: 'parametric.plugin.name', component: S3dParametricPanel, icon: 'component' });
    context.script.extend('parametric', parametric, {
      category: 'Plugins',
      signature: 's3d.parametric(name, [{ name, label, type: "length" | "count" | "material", default, min, max }], (p) => { … }, values)',
      description: 'parametric.script.parametric',
      example:
        "s3d.parametric('Plinth', [{ name: 'width', label: 'Width', type: 'length', default: 1, min: 0.2, max: 3 }], (p) => { s3d.box([0, 0, 0], p.width, 0.4, 0.1); });",
    });
    context.script.extend('parametricRebuild', parametricRebuild, {
      category: 'Plugins',
      signature: 's3d.parametricRebuild(instanceId, values, (p) => { … })',
      description: 'parametric.script.rebuild',
      example: 's3d.parametricRebuild(12, { width: 1.2 }, (p) => { s3d.box([0, 0, 0], p.width, 0.4, 0.1); });',
    });
  },
};

export default parametricPlugin;
