// Drilling a hole into a closed body: the hole's body goes in as a hole and the body becomes a subtract procedure (or
// a subtract procedure it already is takes it as one more tool) – one undo step; the hole can still be moved inside it.
import * as THREE from 'three';
import type { Editor } from '../editor';
import type { FaceHit } from '../viewer';
import { type Entities, type Instance } from '../../core/model';
import { createSolidProcedure, rebuildProcedure } from '../../core/procedures';
import { holeProfile, OVERSHOOT, type HoleSpec } from '../../core/holes';
import { holeBody } from '../../core/holeBody';
import { isSolid } from '../../core/solids';
import { t } from '../../i18n';

/** the body (a group or a subtract procedure in the open context) a face hit belongs to – null when it is no such */
export const holeTarget = (editor: Editor, hit: FaceHit): Instance | null => {
  const path = hit.context.path;
  if (path.length !== editor.activePath.length + 1 || !editor.inContext(path)) {
    return null;
  }
  const target = path[path.length - 1];
  const procedure = target.definition.procedure;
  if (procedure && !(procedure.kind === 'solid' && procedure.params.operation === 'subtract')) {
    return null;
  }
  return target;
};

/** how thick the body is behind a point of a face (its own coordinates): the nearest face facing the other way */
const thicknessAt = (entities: Entities, at: THREE.Vector3, normal: THREE.Vector3) => {
  const inward = normal.clone().negate();
  let nearest = Infinity;
  for (const face of entities.faces.values()) {
    if (entities.faceNormal(face).dot(normal) > -0.5) {
      continue;
    }
    const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(entities.faceNormal(face), entities.positionOf(face.outer[0]));
    const crossing = new THREE.Ray(at, inward).intersectPlane(plane, new THREE.Vector3());
    const distance = crossing ? crossing.distanceTo(at) : Infinity;
    if (crossing && distance > 1e-6 && distance < nearest && entities.pointInFace(face, crossing, false)) {
      nearest = distance;
    }
  }
  return nearest;
};

/** where the hole lies in the body's coordinates: its axis along the face's normal (out of the body), origin on the face */
export const holeFrame = (point: THREE.Vector3, normal: THREE.Vector3) => {
  const z = normal.clone().normalize();
  // any direction across the axis will do – the hole is round
  const helper = Math.abs(z.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const x = helper.cross(z).normalize();
  const y = z.clone().cross(x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(point);
};

/** the hole's name: "Thread M6 × 15 mm", "Hole Ø 8 mm × 20 mm" or "… through" */
export const holeName = (editor: Editor, spec: HoleSpec) => {
  const depth = spec.depth == null ? t('holes.through') : `× ${editor.fmt(spec.depth)}`;
  return spec.thread
    ? t('holes.threadName', { thread: spec.thread, depth })
    : t('holes.name', { diameter: editor.fmt(spec.diameter), depth });
};

/**
 * Drills the hole at the face hit – one undo step. Returns the message key of what keeps it from being drilled; when
 * building fails the step is dropped and the app says why (null is returned then too).
 */
export const drillHole = (editor: Editor, hit: FaceHit, spec: HoleSpec): string | null => {
  const target = holeTarget(editor, hit);
  if (!target) {
    return 'holes.errors.noBody';
  }
  const ownEntities = hit.context.entities;
  const toOwn = hit.context.world.clone().invert();
  const point = hit.point.clone().applyMatrix4(toOwn);
  const face = ownEntities.faces.get(hit.faceId);
  if (!face) {
    return 'holes.errors.noBody';
  }
  const normal = ownEntities.faceNormal(face);
  const procedure = target.definition.procedure;
  // a plain group must be closed; a procedure's result is checked when it is built again
  if (!procedure && !isSolid(target.definition.entities)) {
    return 'holes.errors.notSolid';
  }
  const thickness = thicknessAt(ownEntities, point, normal);
  if (spec.depth == null && !Number.isFinite(thickness)) {
    return 'holes.errors.noBack';
  }
  const reach = spec.depth == null ? thickness + OVERSHOOT : spec.depth;
  const local = holeFrame(point, normal);
  try {
    editor.commit('holes.undo', () => {
      const name = editor.model.uniqueDefName(holeName(editor, spec));
      const definition = editor.model.newDefinition(name, false, holeBody(holeProfile(spec, reach)));
      if (procedure) {
        // one more tool inside the procedure – its coordinates are the result's
        const tool = target.definition.entities.addInstance(definition, local, '');
        tool.procedureRole = 'tool';
        tool.hidden = true;
        tool.hole = true;
        const error = rebuildProcedure(target.definition, editor.model);
        if (error) {
          throw new Error(t(error));
        }
        editor.select([{ kind: 'instance', id: target.id }]);
      } else {
        const tool = editor.entities.addInstance(definition, target.matrix.clone().multiply(local), '');
        tool.hole = true;
        const made = createSolidProcedure(editor.model, editor.entities, 'subtract', target, [tool]);
        editor.select([{ kind: 'instance', id: made.id }]);
      }
    });
  } catch {
    // commit has put everything back and said so
  }
  return null;
};
