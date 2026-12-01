// Photogrammetry for Shap3D.ai – models from photos and scans. This first part reads in scans (RealityScan, Polycam,
// Meshroom, COLMAP as OBJ, PLY or glTF): turn one so its floor lies flat, and take its floor plan at a height as edges.
// s3d.levelScan() and s3d.floorPlan() for scripts.
import type { Instance } from '../../../src/core/model';
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dPhotogrammetryPanel from './S3dPhotogrammetryPanel.vue';
import { createLevelTool } from './levelTool';
import { drawPhoto } from './matchPhoto';
import { createMatchTool } from './matchTool';
import { MESSAGES, t, useRuntime } from './runtime';
import { floorPlan, levelScan } from './scan';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

type Point = [number, number, number];

const photogrammetryPlugin: S3dPlugin = {
  id: 'photogrammetry',
  name: 'photogrammetry.plugin.name',
  version: '1.4.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'photogrammetry.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    context.tools.register({ id: 'level', name: 'photogrammetry.level.tool', icon: 'rotate', create: createLevelTool });
    context.tools.register({ id: 'match', name: 'photogrammetry.match.tool', icon: 'camera', create: createMatchTool });
    // the matched photo over the view, to trace over – until the camera moves
    context.onDispose(context.overlay.draw(drawPhoto));
    // without a tile: the app adds the command "Photogrammetry…" (menu Plugins, command palette)
    context.panels.register({ id: 'panel', label: 'photogrammetry.plugin.name', component: S3dPhotogrammetryPanel, icon: 'camera' });

    const scanOf = (group: { inst?: Instance } | undefined) => {
      if (!group?.inst) {
        throw new Error(t('photogrammetry.level.select'));
      }
      return group.inst;
    };
    context.script.extend(
      'levelScan',
      (_api, group: { inst?: Instance }, a: Point, b: Point, c: Point) => {
        const THREE = context.THREE;
        if (
          !levelScan(
            context,
            scanOf(group),
            [a, b, c].map((point) => new THREE.Vector3(...point)),
          )
        ) {
          throw new Error(t('photogrammetry.level.inLine'));
        }
        return group;
      },
      {
        category: 'Plugins',
        signature: 's3d.levelScan(group, a, b, c)',
        description: 'photogrammetry.script.levelScan',
        example: 's3d.levelScan(scan, [0.2, 0.1, 0.03], [3.1, 0.2, 0.15], [0.4, 2.8, 0.09]);',
      },
    );
    context.script.extend(
      'floorPlan',
      (_api, group: { inst?: Instance }, height = 1) => floorPlan(context, scanOf(group), Number(height)),
      {
        category: 'Plugins',
        signature: 's3d.floorPlan(group, height)',
        description: 'photogrammetry.script.floorPlan',
        example: 's3d.floorPlan(scan, 1.0);',
      },
    );
  },
};

export default photogrammetryPlugin;
