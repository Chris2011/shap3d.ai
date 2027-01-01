// The 3D printing check of a selected group: its own faces where they lie in the model (so "down" is the model's down),
// and opening the group with the faces or edges of one finding selected.
import * as THREE from 'three';
import type { Editor } from '../editor';
import type { Entities, EntityRef, Instance } from '../../core/model';
import { printCheck, type CheckFace, type PrintCheck } from '../../core/printCheck';
import { wallThickness, type WallFace, type WallThickness } from '../../core/wallThickness';

/** checks the group's own faces (groups inside it are left out) – null when it has none */
export const checkForPrinting = (editor: Editor, group: Instance, overhang = 45): PrintCheck | null =>
  checkEntities(group.definition.entities, editor.contextMatrix.clone().multiply(group.matrix), overhang);

/** checks faces that lie at `world` in the model */
export const checkEntities = (entities: Entities, world: THREE.Matrix4, overhang = 45): PrintCheck | null => {
  if (!entities.faces.size) {
    return null;
  }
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

/** how thick the walls between these faces are, as they lie at `world`; `flipped`: the faces the check found turned round */
export const checkWalls = (entities: Entities, world: THREE.Matrix4, flipped: number[], limit: number): WallThickness => {
  const turned = new Set(flipped);
  const mirrored = world.determinant() < 0;
  const faces = [...entities.faces.values()].map((face): WallFace => {
    const corners = [...face.outer, ...face.holes.flat()].map((id) => entities.positionOf(id).clone().applyMatrix4(world));
    const order = turned.has(face.id) !== mirrored ? [0, 2, 1] : [0, 1, 2];
    const indices = entities.faceTriangles(face);
    const triangles: number[] = [];
    for (let at = 0; at < indices.length; at += 3) {
      order.forEach((corner) => triangles.push(...corners[indices[at + corner]].toArray()));
    }
    return { id: face.id, triangles };
  });
  return wallThickness(faces, limit);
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
