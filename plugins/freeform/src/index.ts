// Freeform for Shap3D.ai: subdivision bodies – a box, cylinder or sphere as a control cage, smoothed by Catmull-Clark
// to the level chosen. The cage stays with the group, so the level can change later; "To mesh" lets it go.
// s3d.freeform(), s3d.freeformLevel() and s3d.freeformToMesh() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dFreeformPanel from './S3dFreeformPanel.vue';
import { freeform, freeformLevel, freeformToMesh } from './build';
import { MESSAGES, useRuntime } from './runtime';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const freeformPlugin: S3dPlugin = {
  id: 'freeform',
  name: 'freeform.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'freeform.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    context.icons.register('freeform', PLUGIN_ICON);
    context.panels.register({ id: 'panel', label: 'freeform.plugin.name', component: S3dFreeformPanel, icon: 'freeform', tile: 'last' });
    // also in the menu Plugins and the command palette
    context.commands.register({ id: 'open', label: 'freeform.panel.open', icon: 'freeform', run: () => context.panels.open('panel') });
    context.script.extend('freeform', freeform, {
      category: 'Plugins',
      signature: "s3d.freeform('box' | 'cylinder' | 'sphere', { at, width, depth, height, radius, segments, level, name })",
      description: 'freeform.script.freeform',
      example: "s3d.freeform('box', { at: [0, 0, 0], width: 0.4, height: 0.3, level: 3 });",
    });
    context.script.extend('freeformLevel', freeformLevel, {
      category: 'Plugins',
      signature: 's3d.freeformLevel(group | instanceId, level)',
      description: 'freeform.script.level',
      example: "const body = s3d.freeform('cylinder', { radius: 0.2, height: 0.5, level: 1 });\ns3d.freeformLevel(body, 3);",
    });
    context.script.extend('freeformToMesh', freeformToMesh, {
      category: 'Plugins',
      signature: 's3d.freeformToMesh(group | instanceId)',
      description: 'freeform.script.toMesh',
      example: "s3d.freeformToMesh(s3d.freeform('sphere', { radius: 0.25 }));",
    });
  },
};

export default freeformPlugin;
