// Woodshop for Shap3D.ai – woodworking: groups and components become boards (grain, edge banding); the cut list counts
// equal boards and goes out as CSV, nesting lays them out on sheets, the drill makes holes and rows of holes. s3d.board() and s3d.drill() for scripts.
import type { Instance } from '../../../src/core/model';
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dWoodshopPanel from './S3dWoodshopPanel.vue';
import { DEFAULT_BOARD, type BoardData } from './boards';
import { setBoards } from './collect';
import { cutListFile, cutListFileName } from './cutListFile';
import { MESSAGES, useRuntime } from './runtime';
import { injectStyles } from './styles';
import { boardAt, drillHoles, useDrillSettings } from './drill';
import { createDrillTool } from './drillTool';
import type { DrillSettings } from './drilling';
import type { ScriptApi } from '../../../src/scripting/api';

const woodshopPlugin: S3dPlugin = {
  id: 'woodshop',
  name: 'woodshop.plugin.name',
  version: '1.2.0',
  author: 'Shap3D.ai',
  description: 'woodshop.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    // without a tile: the app adds the command "Woodshop…" (menu Plugins, command palette)
    context.panels.register({ id: 'panel', label: 'woodshop.plugin.name', component: S3dWoodshopPanel, icon: 'component' });
    context.tools.register({ id: 'drill', name: 'woodshop.drill.tool', icon: 'component', create: createDrillTool });
    context.files.registerExporter({
      id: 'cut-list',
      label: 'woodshop.cutList.export',
      mimeType: 'text/csv;charset=utf-8',
      fileName: () => cutListFileName(context),
      export: () => cutListFile(context),
    });
    context.script.extend(
      'board',
      (_api, group: { inst?: Instance }, options: Partial<BoardData> = {}) => {
        if (!group?.inst) {
          throw new Error(context.i18n.t('woodshop.script.noGroup'));
        }
        setBoards(context, [group.inst], { ...DEFAULT_BOARD, ...options }, 'woodshop.undo.mark');
        return group;
      },
      {
        category: 'Plugins',
        signature: "s3d.board(group, { grain: 'length' | 'width', bandLong: 0–2, bandShort: 0–2 })",
        description: 'woodshop.script.board',
        example: 'const side = s3d.box([0, 0, 0], 0.018, 0.4, 1.8);\ns3d.board(side, { bandLong: 1 });',
      },
    );
    /** holes from a script: into the face of the board `board` that the point `at` (model coordinates) lies on */
    const scriptDrill = (
      _api: ScriptApi,
      board: { inst?: Instance },
      call: Partial<DrillSettings> & { at?: [number, number, number] } = {},
    ) => {
      if (!board?.inst || !boardAt(context, [board.inst])) {
        throw new Error(context.i18n.t('woodshop.drill.noBoard'));
      }
      const entities = board.inst.definition.entities;
      const at = new context.THREE.Vector3(...(call.at ?? [0, 0, 0])).applyMatrix4(board.inst.matrix.clone().invert());
      const face = [...entities.faces.values()].find((candidate) => entities.pointInFace(candidate, at, false));
      if (!face) {
        throw new Error(context.i18n.t('woodshop.drill.noFace'));
      }
      const problem = drillHoles(context, entities, face.id, at, { ...useDrillSettings(), ...call });
      if (problem) {
        throw new Error(problem);
      }
      return board;
    };
    context.script.extend('drill', scriptDrill, {
      category: 'Plugins',
      signature: 's3d.drill(board, { at: [x, y, z], diameter, depth, count, spacing, along })',
      description: 'woodshop.script.drill',
      example:
        "const side = s3d.box([0, 0, 0], 0.4, 0.019, 1.8);\ns3d.board(side);\ns3d.drill(side, { at: [0.037, 0, 0.1], diameter: 0.005, count: 10, along: 'length' });",
    });
  },
};

export default woodshopPlugin;
