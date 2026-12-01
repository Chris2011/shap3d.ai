// Decals for Shap3D.ai: a picture – a label, a logo, a sign – put onto a surface, also a curved one, projected along
// the surface's facing and saved with the model. s3d.decal() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dDecalsPanel from './S3dDecalsPanel.vue';
import { bakeDecal, decalFromImage } from './bake';
import { createDecalTool, surfaceAt } from './decalTool';
import { MESSAGES, t, useRuntime } from './runtime';
import { injectStyles } from './styles';

type Point = [number, number, number];

// its icon – docs/icon.svg, also shown by the plugin catalog and portal
import PLUGIN_ICONSvg from '../docs/icon.svg?raw';

const PLUGIN_ICON = PLUGIN_ICONSvg;

const decalsPlugin: S3dPlugin = {
  id: 'decals',
  name: 'decals.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'decals.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    context.tools.register({ id: 'place', name: 'decals.tool', icon: 'paint', create: createDecalTool });
    // without a tile: the app adds the command "Decals…" (menu Plugins, command palette)
    context.panels.register({ id: 'panel', label: 'decals.plugin.name', component: S3dDecalsPanel, icon: 'paint' });
    // scripts have no document: the canvas to draw a decal on comes from here
    context.script.extend(
      'decalCanvas',
      (_api, width = 512, height = 512) => {
        const canvas = document.createElement('canvas');
        [canvas.width, canvas.height] = [Math.max(1, Math.min(2048, Number(width))), Math.max(1, Math.min(2048, Number(height)))];
        return canvas;
      },
      {
        category: 'Plugins',
        signature: 's3d.decalCanvas(width, height)',
        description: 'decals.script.decalCanvas',
        example: "const canvas = s3d.decalCanvas(600, 300); canvas.getContext('2d').fillRect(0, 0, 600, 300);",
      },
    );
    context.script.extend(
      'decal',
      (
        _api,
        image: HTMLCanvasElement | HTMLImageElement,
        at: Point,
        towards: Point,
        options: { width?: number; turn?: number; name?: string } = {},
      ) => {
        const THREE = context.THREE;
        const hit = surfaceAt(context.editor, new THREE.Vector3(...at), new THREE.Vector3(...towards));
        if (!hit) {
          throw new Error(t('decals.missed'));
        }
        // shortcut: pictures of the materials underneath are read only when the tool places a decal – a script's decal
        // over a picture material shows that material's colour around it; read them first when scripts need it
        return bakeDecal(
          context.editor,
          hit,
          decalFromImage(image, options.name ?? t('decals.name')),
          options.width ?? 0.2,
          options.turn ?? 0,
        );
      },
      {
        category: 'Plugins',
        signature: 's3d.decal(image, at, towards, { width, turn, name })',
        description: 'decals.script.decal',
        example: "s3d.decal(canvas, [0, -0.04, 0.12], [0, -1, 0], { width: 0.06, name: 'Label' });",
      },
    );
  },
};

export default decalsPlugin;
