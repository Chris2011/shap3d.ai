// Cutting a joint into a board's face: its shapes (joinery.ts) drawn on the face, then the rest of the face pushed
// back around a tenon, or the pockets pushed in (tails: right through) – one undo step; a tenon's mortise goes into the
// board its end touches in the same step. The settings for the next joint live here too.
import { reactive } from 'vue';
import type { Matrix4, Vector3 } from 'three';
import type { Entities } from '../../../src/core/model';
import type { PluginContext } from '../../../src/plugins/types';
import { boardAxes, thicknessAt } from './drill';
import { rowDirection, type Vec } from './drilling';
import { DEFAULT_JOINT, jointCut, type Extent, type JointSettings, type Outline } from './joinery';
import { inModel, mateAt } from './mate';
import { THREE, t } from './runtime';

let settings: JointSettings | null = null;
/** the settings for the next joint – made on first use (the package's `vue` is the app's only once the plugin runs) */
export const useJointSettings = () => (settings ??= reactive({ ...DEFAULT_JOINT }));

const vec = (point: Vector3): Vec => [point.x, point.y, point.z];

/** a face in its own 2D frame: u along the board's length laid into it (across an end face: its width), v across */
const faceFrame = (entities: Entities, faceId: number) => {
  const face = entities.faces.get(faceId);
  if (!face) {
    return null;
  }
  const normal = entities.faceNormal(face);
  const [length, width] = boardAxes(entities);
  const u = new THREE.Vector3(...rowDirection(vec(normal), length, width));
  const v = normal.clone().cross(u);
  const origin = entities.positionOf(face.outer[0]).clone();
  const toFrame = (point: Vector3) => [point.clone().sub(origin).dot(u), point.clone().sub(origin).dot(v)];
  const corners = entities.facePoints(face).map(toFrame);
  const extent: Extent = {
    u0: Math.min(...corners.map(([s]) => s)),
    u1: Math.max(...corners.map(([s]) => s)),
    v0: Math.min(...corners.map(([, r]) => r)),
    v1: Math.max(...corners.map(([, r]) => r)),
  };
  const toModel = (outline: Outline) => outline.map(([s, r]) => origin.clone().addScaledVector(u, s).addScaledVector(v, r));
  return { face, normal, extent, toFrame, toModel };
};

/** what a joint at `at` (on face `faceId`, the board's own coordinates) would cut: its rectangles in the model, and whether it fits */
export const plannedJoint = (entities: Entities, faceId: number, at: Vector3, joint: JointSettings) => {
  const frame = faceFrame(entities, faceId);
  if (!frame) {
    return null;
  }
  const [u, v] = frame.toFrame(at);
  const cut = jointCut(joint, frame.extent, u, v);
  const keep = cut?.keep
    ? frame.toModel([
        [cut.keep.u0, cut.keep.v0],
        [cut.keep.u1, cut.keep.v0],
        [cut.keep.u1, cut.keep.v1],
        [cut.keep.u0, cut.keep.v1],
      ])
    : null;
  const pockets = (cut?.pockets ?? []).map(frame.toModel);
  // corners on the face's rim (fingers run right across it) are tested a hair inside, where the test is sure
  const inset = (shape: Vector3[]) => {
    const centre = shape.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(shape.length);
    return shape.map((corner) => corner.clone().add(centre.clone().sub(corner).setLength(1e-5)));
  };
  const onFace = [...pockets, ...(keep ? [keep] : [])].every((rect) =>
    inset(rect).every((corner) => entities.pointInFace(frame.face, corner, false)),
  );
  return { frame, cut, keep, pockets, fits: !!cut && onFace };
};

/** the face drawn inside a shape (its corners, facing out) – and the face around it that now has it as a hole */
const facesOf = (entities: Entities, corners: Vector3[], normal: Vector3) => {
  const ids = corners.map((corner) => entities.findVertex(corner));
  const facing = [...entities.faces.values()].filter((face) => entities.faceNormal(face).dot(normal) > 0.999);
  // a shape on the face's rim also lies in the outline of the rest of the face: the smallest face with all its corners is it
  const inside = facing
    .filter((face) => !face.holes.length && ids.every((id) => id !== undefined && face.outer.includes(id)))
    .sort((a, b) => entities.faceArea(a) - entities.faceArea(b))[0];
  const around = facing.find((face) => face.holes.some((hole) => ids.every((id) => id !== undefined && hole.includes(id))));
  return { inside, around };
};

/** the mortise for a tenon: its rectangle in the mating board, as deep as the tenon is long (through when that is more) */
const cutMortise = (mate: NonNullable<ReturnType<typeof mateAt>>, depth: number) => {
  const centre = mate.corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(mate.corners.length);
  const reach = Math.min(depth, thicknessAt(mate.entities, centre, mate.normal));
  mate.entities.addLoop(mate.corners);
  const { inside } = facesOf(mate.entities, mate.corners, mate.normal);
  if (!inside || !Number.isFinite(reach)) {
    throw new Error(t('woodshop.joints.failed'));
  }
  mate.entities.pushPull(inside.id, -reach);
};

/**
 * Cuts the joint – one undo step; returns why not when it does not fit. With `world` (where the board's coordinates lie
 * in the model) a tenon also cuts its mortise into the board its end touches.
 */
export const cutJoint = (
  context: PluginContext,
  entities: Entities,
  faceId: number,
  at: Vector3,
  joint: JointSettings,
  world?: Matrix4,
) => {
  const planned = plannedJoint(entities, faceId, at, joint);
  if (!planned || !planned.fits || !planned.cut) {
    return t('woodshop.joints.noRoom');
  }
  const { normal } = planned.frame;
  const { through } = planned.cut;
  try {
    context.editor.commit(`woodshop.undo.${joint.kind}`, () => {
      if (planned.keep) {
        entities.addLoop(planned.keep);
        const { around } = facesOf(entities, planned.keep, normal);
        // throwing undoes everything cut so far in this step
        if (!around) {
          throw new Error(t('woodshop.joints.failed'));
        }
        entities.pushPull(around.id, -planned.cut!.depth);
        if (joint.mate && world) {
          const end = inModel(planned.keep, normal, world);
          const mate = mateAt(context, entities, end.corners, end.normal);
          if (mate) {
            cutMortise(mate, planned.cut!.depth);
          } else {
            context.ui.toast(t('woodshop.joints.noMate'));
          }
        }
      }
      for (const pocket of planned.pockets) {
        // right through (tails): as deep as the board is thick there
        const centre = pocket.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(pocket.length);
        const depth = through ? thicknessAt(entities, centre, normal) : planned.cut!.depth;
        entities.addLoop(pocket);
        const { inside } = facesOf(entities, pocket, normal);
        if (!inside || !Number.isFinite(depth)) {
          throw new Error(t('woodshop.joints.failed'));
        }
        entities.pushPull(inside.id, -depth);
      }
    });
    return null;
  } catch (error) {
    return (error as Error).message;
  }
};
