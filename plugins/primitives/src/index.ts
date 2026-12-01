// Basic shapes for Shap3D.ai: a catalog of cylinder, sphere, half sphere, cone, pyramid, wedge, torus, tube, barrel
// roof and gear with their sizes – placed with a click, each one built by an s3d script (one undo step), which the
// script editor can also open. s3d.shape() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import type { ScriptApi } from '../../../src/scripting/api';
import S3dPrimitivesPanel from './S3dPrimitivesPanel.vue';
import { MESSAGES, t, useRuntime } from './runtime';
import { SHAPE_KINDS, defaultsOf, shapeCode, type Point, type ShapeKind } from './shapes';
import { injectStyles } from './styles';
import { createPlaceTool } from './tool';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const primitivesPlugin: S3dPlugin = {
  id: 'primitives',
  name: 'primitives.plugin.name',
  version: '1.0.1',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'primitives.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    context.tools.register({ id: 'place', name: 'primitives.tool.name', icon: 'component', create: createPlaceTool });
    context.panels.register({
      id: 'panel',
      label: 'primitives.plugin.name',
      component: S3dPrimitivesPanel,
      icon: 'component',
      tile: 'last',
    });
    // also in the menu Plugins and the command palette
    context.commands.register({ id: 'open', label: 'primitives.panel.open', icon: 'component', run: () => context.panels.open('panel') });

    /** a shape from a script: the catalog's kind with its default sizes, changed by `sizes`, standing on `at` */
    const scriptShape = (api: ScriptApi, kind: ShapeKind, sizes: Record<string, number> & { at?: Point } = {}) => {
      if (!SHAPE_KINDS.includes(kind)) {
        throw new Error(t('primitives.script.unknown', { kind: String(kind), kinds: SHAPE_KINDS.join(', ') }));
      }
      const { at = [0, 0, 0], ...values } = sizes;
      // the same calls the catalog would run, but in the running script (its group, its undo step)
      // oxlint-disable-next-line no-new-func – the code is made by shapeCode from numbers and a name, never typed in
      new Function('s3d', shapeCode(kind, { ...defaultsOf(kind), ...values }, at, t(`primitives.kinds.${kind}`)))(api);
    };
    context.script.extend('shape', scriptShape, {
      category: 'Plugins',
      signature:
        "s3d.shape('cylinder' | 'sphere' | 'dome' | 'cone' | 'pyramid' | 'wedge' | 'torus' | 'tube' | 'barrel' | 'gear', { at, …sizes })",
      description: 'primitives.script.shape',
      example: "s3d.shape('gear', { at: [0, 0, 0], teeth: 24, module: 0.004, thickness: 0.015, bore: 0.012 });",
    });
  },
};

export default primitivesPlugin;
