// Working on a scan in the model: the selected group, its triangles in the open context's coordinates, turning it so
// its floor lies flat, and its floor plan at a height as a group of edges – each one undo step.
import type { Vector3 } from 'three';
import type { Entities, Instance } from '../../../src/core/model';
import type { PluginContext } from '../../../src/plugins/types';
import { cutLines, levelMatrix, type Vec } from './scanMath';
import { THREE, t } from './runtime';

/** the one selected group or component of the open context – the scan */
export const selectedScan = (context: PluginContext): Instance | undefined => {
  const selection = context.editor.selected();
  return selection.length === 1 && selection[0].kind === 'instance' ? context.editor.entities.instances.get(selection[0].id) : undefined;
};

/** every face of the group (and the groups in it) as triangles in its parent's coordinates, 9 numbers each */
export const trianglesOf = (group: Instance) => {
  const triangles: number[] = [];
  const walk = (entities: Entities, matrix: InstanceType<typeof THREE.Matrix4>) => {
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
  walk(group.definition.entities, group.matrix.clone());
  return triangles;
};

/** turns the scan so the floor through the three points (open context's coordinates) lies on the ground – false for points on a line */
export const levelScan = (context: PluginContext, scan: Instance, points: Vector3[]) => {
  const elements = levelMatrix(...(points.map((point) => point.toArray() as Vec) as [Vec, Vec, Vec]));
  if (!elements) {
    return false;
  }
  context.editor.commit('photogrammetry.undo.level', () => {
    scan.matrix.premultiply(new THREE.Matrix4().fromArray(elements));
  });
  return true;
};

/**
 * The scan's floor plan: where the height `z` cuts it, as edges in a new group beside it (at that height) – one undo
 * step. Returns how many lines it has (0: the height misses the scan, nothing is made).
 */
export const floorPlan = (context: PluginContext, scan: Instance, z: number) => {
  const lines = cutLines(trianglesOf(scan), z);
  if (!lines.length) {
    return 0;
  }
  const editor = context.editor;
  editor.commit('photogrammetry.undo.plan', () => {
    const name = editor.model.uniqueDefName(t('photogrammetry.plan.name', { height: editor.fmt(z) }));
    const definition = editor.model.newDefinition(name, false);
    for (const line of lines) {
      for (let index = 0; index + 1 < line.length; index++) {
        const [a, b] = [line[index], line[index + 1]];
        // edges only – a scan gives many short ones, finding faces in them would take long
        definition.entities.addLine(new THREE.Vector3(a[0], a[1], z), new THREE.Vector3(b[0], b[1], z), { detectFaces: false });
      }
    }
    const instance = editor.entities.addInstance(definition, new THREE.Matrix4(), name);
    editor.select([{ kind: 'instance', id: instance.id }]);
  });
  return lines.length;
};
