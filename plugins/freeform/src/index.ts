// Freeform for Shap3D.ai: subdivision bodies – a box, cylinder or sphere as a control cage, smoothed by Catmull-Clark
// to the level chosen. The cage stays with the group, so the level can change and its points, edges and faces can be
// moved, its faces pulled out and its edges made sharp (tool Edit cage); "To mesh" lets it go.
// s3d.freeform(), s3d.freeformLevel(), s3d.freeformCage(), s3d.freeformMove(), s3d.freeformExtrude(),
// s3d.freeformCrease() and s3d.freeformToMesh() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dFreeformPanel from './S3dFreeformPanel.vue';
import { freeform, freeformOf, freeformCage, freeformCrease, freeformExtrude, freeformLevel, freeformMove, freeformToMesh } from './build';
import { MESSAGES, useRuntime } from './runtime';
import { injectStyles } from './styles';
import { EDIT_TOOL, createEditTool } from './tool';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const freeformPlugin: S3dPlugin = {
  id: 'freeform',
  name: 'freeform.plugin.name',
  version: '1.4.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'freeform.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    context.icons.register('freeform', PLUGIN_ICON);
    context.tools.register({ id: 'edit', name: 'freeform.tool.name', icon: 'freeform', create: createEditTool });
    // a double-click on a freeform body edits its cage instead of opening its group of faces
    context.events.onOpenInstance((instance) => {
      if (!freeformOf(instance)) {
        return false;
      }
      context.editor.select([{ kind: 'instance', id: instance.id }]);
      context.editor.setTool(EDIT_TOOL);
      return true;
    });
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
    context.script.extend('freeformCage', freeformCage, {
      category: 'Plugins',
      signature: 's3d.freeformCage(group | instanceId)  →  { points, faces }',
      description: 'freeform.script.cage',
      example: "const body = s3d.freeform('box', { width: 0.4, height: 0.4 });\ns3d.log(s3d.freeformCage(body).faces);",
    });
    context.script.extend('freeformMove', freeformMove, {
      category: 'Plugins',
      signature: 's3d.freeformMove(group | instanceId, [pointIndex, …], [dx, dy, dz])',
      description: 'freeform.script.move',
      example:
        "const body = s3d.freeform('box', { width: 0.4, height: 0.4, level: 3 });\ns3d.freeformMove(body, [4, 5, 6, 7], [0, 0, '20cm']);",
    });
    context.script.extend('freeformExtrude', freeformExtrude, {
      category: 'Plugins',
      signature: 's3d.freeformExtrude(group | instanceId, faceIndex, length | [dx, dy, dz])',
      description: 'freeform.script.extrude',
      example: "const body = s3d.freeform('box', { width: 0.4, height: 0.4, level: 2 });\ns3d.freeformExtrude(body, 1, '30cm');",
    });
    context.script.extend('freeformCrease', freeformCrease, {
      category: 'Plugins',
      signature: 's3d.freeformCrease(group | instanceId, [[a, b], …], sharp = true)',
      description: 'freeform.script.crease',
      example:
        "const body = s3d.freeform('box', { width: 0.4, height: 0.4, level: 3 });\ns3d.freeformCrease(body, [[0, 1], [1, 2], [2, 3], [3, 0]]); // a flat bottom",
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
