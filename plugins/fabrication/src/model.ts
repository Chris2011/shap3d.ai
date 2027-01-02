// What the sections are made from: the triangles of the selected groups in model coordinates, and the plates worked
// out from them with the settings kept in the model – once per change of the model or the selection.
import { reactive } from 'vue';
import type { Matrix4 } from 'three';
import type { Entities, Instance } from '../../../src/core/model';
import type { PluginContext } from '../../../src/plugins/types';
import { DEFAULT_SHEET, layoutPlates, type SheetSettings } from './sheets';
import { DEFAULT_SLICES } from './slicing';
import { waffle, type WaffleSettings } from './waffle';
import { THREE } from './runtime';

export interface FabricationSettings extends WaffleSettings, SheetSettings {}

export const DEFAULT_SETTINGS: FabricationSettings = { ...DEFAULT_SLICES, cross: '', thickness: 0.004, ...DEFAULT_SHEET };

/** the settings kept in the model, or the defaults */
export const settingsOf = (context: PluginContext): FabricationSettings => ({
  ...DEFAULT_SETTINGS,
  ...context.data.getModel<{ settings?: Partial<FabricationSettings> }>()?.settings,
});

/** settings belong to the model (saved with it) – one undo step */
export const saveSettings = (context: PluginContext, patch: Partial<FabricationSettings>) =>
  context.editor.commit('fabrication.undo.settings', () => {
    const stored = context.data.getModel<Record<string, unknown>>() ?? {};
    context.data.setModel({ ...stored, settings: { ...settingsOf(context), ...patch } });
  });

let ui: { preview: boolean } | null = null;
/** whether the cuts are drawn in the model (while the panel is open) – made on first use */
export const usePreview = () => (ui ??= reactive({ preview: false }));

/** the selected groups and components of the open context */
const selectedGroups = (context: PluginContext): Instance[] => {
  const editor = context.editor;
  return editor
    .selected()
    .filter((ref) => ref.kind === 'instance')
    .map((ref) => editor.entities.instances.get(ref.id))
    .filter((instance): instance is Instance => !!instance && !instance.hidden);
};

/** every face of the groups (and what is inside them) as triangles in model coordinates, 9 numbers each */
export const trianglesOf = (context: PluginContext, groups: Instance[]) => {
  const triangles: number[] = [];
  const walk = (entities: Entities, matrix: Matrix4) => {
    for (const face of entities.faces.values()) {
      const corners = [...face.outer, ...face.holes.flat()].map((id) => entities.positionOf(id).clone().applyMatrix4(matrix));
      for (const index of entities.faceTriangles(face)) {
        triangles.push(corners[index].x, corners[index].y, corners[index].z);
      }
    }
    for (const child of entities.instances.values()) {
      if (!child.hidden && !child.procedureRole) {
        walk(child.definition.entities, matrix.clone().multiply(child.matrix));
      }
    }
  };
  // the open context's coordinates are the model's when nothing is open; inside a group they follow it
  const context0 = new THREE.Matrix4();
  for (const instance of context.editor.activePath) {
    context0.multiply(instance.matrix);
  }
  groups.forEach((group) => walk(group.definition.entities, context0.clone().multiply(group.matrix)));
  return triangles;
};

let cache: { key: string; result: ReturnType<typeof compute> } | null = null;
const compute = (context: PluginContext, settings: FabricationSettings) => {
  const groups = selectedGroups(context);
  const plates = groups.length ? waffle(trianglesOf(context, groups), settings) : [];
  return { groups: groups.length, plates, layout: layoutPlates(plates, settings) };
};

/** the plates of the selection and how they lie on sheets – worked out again when the model, the selection or the settings change */
export const currentPlates = (context: PluginContext) => {
  const settings = settingsOf(context);
  const key = `${context.editor.ui.revision}|${context.editor.ui.selRev}|${JSON.stringify(settings)}`;
  if (cache?.key !== key) {
    cache = { key, result: compute(context, settings) };
  }
  return { settings, ...cache.result };
};
