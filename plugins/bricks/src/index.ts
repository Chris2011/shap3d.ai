// Clamp brick designer for Shap3D.ai: pick a brick and a colour, click to place it on the stud grid.
// - a catalog of bricks the plugin makes itself (no network needed), in the measures of the 8 mm grid
// - more parts from the LDraw library, loaded in a worker and kept in the browser; searching by name with Rebrickable
//   needs the user's own key
// - placing with snapping to the studs, stacking on what is below, turning, moving, deleting
// - a parts list (CSV), with the credits the library's licence asks for
// - scripts: s3d.brick and s3d.brickWall with completion for parts and colours, and examples in the script editor
// Bricks are components of the model, their colour is the instance's material – the app's tools work on them.
import type { S3dPlugin } from '../../../src/plugins/types';
import { frameBricks } from './bricks';
import { importModelFile } from './importModel';
import { brickCsv } from './list';
import { MESSAGES, t, useRuntime } from './runtime';
import S3dBricks from './S3dBricks.vue';
import { useScripting } from './script';
import { useBrickState } from './state';
import { injectStyles } from './styles';
import { createBuildTool, TOOL_ID } from './tool';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const PANEL = 'designer';
const MODE = 'designer';

const plugin: S3dPlugin = {
  id: 'bricks',
  name: 'bricks.plugin.name',
  version: '1.1.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'bricks.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());

    context.icons.register('bricks', PLUGIN_ICON);

    context.panels.register({ id: PANEL, label: 'bricks.panel', icon: 'bricks', width: 320, component: S3dBricks, inMode: true });
    context.tools.register({
      id: 'build',
      name: 'bricks.tool.name',
      icon: 'bricks',
      key: 'B',
      create: (editor) => createBuildTool(editor),
    });
    context.modes.register({
      id: MODE,
      label: 'bricks.mode',
      icon: 'bricks',
      tools: [TOOL_ID, 'select', 'move', 'rotate', 'eraser', 'orbit', 'pan', 'tape'],
      panels: [`bricks.${PANEL}`, 'entityinfo', 'outliner', 'tags', 'scenes'],
      enter: () => {
        // lines along every edge would cover the colours; they belong to the model's view and come back with it
        context.display.edges(false);
        context.panels.open(PANEL);
        frameBricks();
      },
      leave: () => {
        context.display.edges(true);
        useBrickState().placing = null;
      },
    });

    context.commands.register({
      id: 'open',
      label: 'bricks.commands.open',
      icon: 'bricks',
      keywords: 'brick bricks clamp stud build toy klemmbaustein baustein stein noppen brique ladrillo', // i18n-ignore – search words
      run: () => context.modes.open(MODE),
    });

    useScripting(context);

    context.files.registerImporter({ extensions: ['mpd', 'ldr'], label: 'bricks.models.fileType', import: importModelFile });
    context.files.registerExporter({
      id: 'list',
      label: 'bricks.list.export',
      fileName: (editor) => `${editor.model.name || t('bricks.plugin.name')} – ${t('bricks.list.title')}.csv`,
      mimeType: 'text/csv',
      export: () => '﻿' + brickCsv(),
    });
  },
};

export default plugin;
