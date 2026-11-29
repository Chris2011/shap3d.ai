// The 3D printing check of a selected group: its own faces where they lie in the model (so "down" is the model's down),
// and opening the group with the faces or edges of one finding selected.
import * as THREE from 'three';
import type { Editor } from '../editor';
import type { EntityRef, Instance } from '../../core/model';
import { printCheck, type CheckFace, type PrintCheck } from '../../core/printCheck';

/** checks the group's own faces (groups inside it are left out) – null when it has none */
export const checkForPrinting = (editor: Editor, group: Instance, overhang = 45): PrintCheck | null => {
  const entities = group.definition.entities;
  if (!entities.faces.size) {
    return null;
  }
  const world = editor.contextMatrix.clone().multiply(group.matrix);
  const normalMatrix = new THREE.Matrix3().getNormalMatrix(world);
  const positions = new Map<number, [number, number, number]>();
  const at = (id: number) => {
    let point = positions.get(id);
    if (!point) {
      point = entities.positionOf(id).clone().applyMatrix4(world).toArray() as [number, number, number];
      positions.set(id, point);
    }
    return point;
  };
  // a mirrored group turns its faces round – their loops keep walking the same way
  const mirrored = world.determinant() < 0;
  const faces: CheckFace[] = [...entities.faces.values()].map((face) => ({
    id: face.id,
    loops: [face.outer, ...face.holes].map((loop) => (mirrored ? [...loop].reverse() : loop)),
    normal: entities.faceNormal(face).applyMatrix3(normalMatrix).normalize().toArray() as [number, number, number],
    area: entities.faceArea(face) * Math.abs(world.determinant()) ** (2 / 3),
  }));
  return printCheck(faces, at, overhang);
};

/** opens the group and selects what one finding names: edges (vertex pairs) or faces */
export const showFinding = (editor: Editor, group: Instance, finding: { edges?: [number, number][]; faces?: number[] }) => {
  const entities = group.definition.entities;
  const refs: EntityRef[] = [
    ...(finding.edges ?? [])
      .map(([a, b]) => entities.edgeBetween(a, b))
      .filter((edge) => !!edge)
      .map((edge): EntityRef => ({ kind: 'edge', id: edge.id })),
    ...(finding.faces ?? []).map((id): EntityRef => ({ kind: 'face', id })),
  ];
  editor.enterInstance(group);
  editor.select(refs);
};

/** turns the faces of the group round, their front and back colours with them – one undo step */
export const turnFacesRound = (editor: Editor, group: Instance, faceIds: number[]) => {
  const entities = group.definition.entities;
  editor.commit('printCheck.undoTurn', () => {
    for (const id of faceIds) {
      const face = entities.faces.get(id);
      if (face) {
        entities.reverseFace(face);
        [face.material, face.backMaterial] = [face.backMaterial, face.material];
      }
    }
    entities.invalidateHash();
  });
};
