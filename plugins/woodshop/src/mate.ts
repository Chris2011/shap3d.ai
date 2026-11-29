// The mating board of a joint: the board whose face lies against the face just cut, from the other side – a tenon's
// mortise is cut into it in the same step (joint.ts).
import type { Matrix4, Vector3 } from 'three';
import type { Entities } from '../../../src/core/model';
import type { PluginContext } from '../../../src/plugins/types';
import { placedBoards } from './collect';

/**
 * The other board (not `self`) with a face facing against `normal` (model coordinates) in whose plane every corner lies
 * – those corners in its own coordinates, and its face's normal there. Undefined when no board lies against them.
 */
export const mateAt = (context: PluginContext, self: Entities, corners: Vector3[], normal: Vector3) => {
  for (const { instance, world } of placedBoards(context)) {
    const entities = instance.definition.entities;
    if (entities === self) {
      continue;
    }
    const toLocal = world.clone().invert();
    const local = corners.map((corner) => corner.clone().applyMatrix4(toLocal));
    const facing = normal.clone().transformDirection(toLocal);
    const face = [...entities.faces.values()].find((candidate) => {
      const candidateNormal = entities.faceNormal(candidate);
      const origin = entities.positionOf(candidate.outer[0]);
      return (
        candidateNormal.dot(facing) < -0.999 &&
        local.every(
          (corner) => Math.abs(corner.clone().sub(origin).dot(candidateNormal)) < 1e-6 && entities.pointInFace(candidate, corner, false),
        )
      );
    });
    if (face) {
      return { entities, corners: local, normal: entities.faceNormal(face) };
    }
  }
  return undefined;
};

/** corners of the cut board (its own coordinates) and its normal there, in model coordinates */
export const inModel = (corners: Vector3[], normal: Vector3, world: Matrix4) => ({
  corners: corners.map((corner) => corner.clone().applyMatrix4(world)),
  normal: normal.clone().transformDirection(world),
});
