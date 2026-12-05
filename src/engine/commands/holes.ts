// Drilling a hole into a closed body: the hole's body goes in as a hole and the body becomes a subtract procedure (or
// a subtract procedure it already is takes it as one more tool) – one undo step; the hole can still be moved inside it.
import * as THREE from 'three';
import type { Editor } from '../editor';
import type { FaceHit } from '../viewer';
import { type Entities, type Instance } from '../../core/model';
import { createSolidProcedure, rebuildProcedure } from '../../core/procedures';
import { DEFAULT_HOLE, holeProfile, OVERSHOOT, type HoleSpec } from '../../core/holes';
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
  // a plain group must be closed; a procedure's result is checked when it is built again
  if (!target.definition.procedure && !isSolid(target.definition.entities)) {
    return 'holes.errors.notSolid';
  }
  const thickness = thicknessAt(ownEntities, point, normal);
  if (spec.depth == null && !Number.isFinite(thickness)) {
    return 'holes.errors.noBack';
  }
  return drillInto(editor, target, [
    { local: holeFrame(point, normal), spec, reach: spec.depth == null ? thickness + OVERSHOOT : spec.depth },
  ]);
};

/** a hole to drill: its mouth, its axis out of the body (the body's coordinates) and its sizes */
export interface HoleAt {
  origin: THREE.Vector3;
  axis: THREE.Vector3;
  spec: HoleSpec;
}

/**
 * Drills holes into a body of the open context (a closed group, or a subtract procedure) – each at any angle, e.g. a
 * pocket hole – in one undo step. A through hole (depth null) goes as deep as the body is behind its mouth. Returns the
 * message key of what keeps them from being drilled.
 */
export const drillHolesAt = (editor: Editor, target: Instance, holes: HoleAt[]) => {
  const procedure = target.definition.procedure;
  if (
    editor.entities.instances.get(target.id) !== target ||
    (procedure && !(procedure.kind === 'solid' && procedure.params.operation === 'subtract'))
  ) {
    return 'holes.errors.noBody';
  }
  if (!procedure && !isSolid(target.definition.entities)) {
    return 'holes.errors.notSolid';
  }
  const drilled = holes.map(({ origin, axis, spec }) => {
    const thickness = spec.depth == null ? thicknessAt(target.definition.entities, origin, axis.clone().normalize()) : 0;
    return { local: holeFrame(origin, axis), spec, reach: spec.depth ?? thickness + OVERSHOOT };
  });
  if (!drilled.every(({ reach }) => Number.isFinite(reach))) {
    return 'holes.errors.noBack';
  }
  return drillInto(editor, target, drilled);
};

/** the holes' bodies made and the target turned into (or added to) a subtract procedure – one undo step */
const drillInto = (editor: Editor, target: Instance, holes: { local: THREE.Matrix4; spec: HoleSpec; reach: number }[]): string | null => {
  const procedure = target.definition.procedure;
  try {
    editor.commit('holes.undo', () => {
      const bodies = holes.map(({ spec, reach }) => {
        const definition = editor.model.newDefinition(
          editor.model.uniqueDefName(holeName(editor, spec)),
          false,
          holeBody(holeProfile(spec, reach)),
        );
        // what it was drilled with – so its sizes can be changed later
        definition.shape = { kind: HOLE_KIND, args: [], opts: { ...spec } };
        return definition;
      });
      if (procedure) {
        // more tools inside the procedure – its coordinates are the result's
        bodies.forEach((definition, index) => {
          const tool = target.definition.entities.addInstance(definition, holes[index].local, '');
          tool.procedureRole = 'tool';
          tool.hidden = true;
          tool.hole = true;
        });
        const error = rebuildProcedure(target.definition, editor.model);
        if (error) {
          throw new Error(t(error));
        }
        editor.select([{ kind: 'instance', id: target.id }]);
      } else {
        const tools = bodies.map((definition, index) => {
          const tool = editor.entities.addInstance(definition, target.matrix.clone().multiply(holes[index].local), '');
          tool.hole = true;
          return tool;
        });
        const made = createSolidProcedure(editor.model, editor.entities, 'subtract', target, tools);
        editor.select([{ kind: 'instance', id: made.id }]);
      }
    });
  } catch {
    // commit has put everything back and said so
  }
  return null;
};

/** the kind a drilled hole's definition keeps in `shape` */
export const HOLE_KIND = 'hole';

/** the sizes a hole was drilled with – null for a hole made otherwise (a group marked as hole by hand) */
export const holeSpecOf = (hole: Instance): HoleSpec | null => {
  const shape = hole.definition.shape;
  return shape?.kind === HOLE_KIND ? ({ ...DEFAULT_HOLE, ...shape.opts } as HoleSpec) : null;
};

/** the drilled holes of a subtract procedure, in the order they were made */
export const drilledHoles = (procedure: Instance) =>
  [...procedure.definition.entities.instances.values()].filter((input) => input.procedureRole === 'tool' && holeSpecOf(input));

/**
 * New sizes for a drilled hole of the procedure – one undo step: its body is made again (a through hole as deep as the
 * body is thick where it sits) and the procedure built again; when that fails nothing changes and the app says why.
 */
export const changeHole = (editor: Editor, procedure: Instance, hole: Instance, spec: HoleSpec) => {
  const target = [...procedure.definition.entities.instances.values()].find((input) => input.procedureRole === 'target');
  try {
    editor.commit('holes.undoChange', () => {
      let reach = spec.depth ?? 0;
      if (spec.depth == null) {
        // the hole's mouth and axis (out of the body) in the target's coordinates
        const toTarget = target ? target.matrix.clone().invert() : new THREE.Matrix4();
        const mouth = new THREE.Vector3().setFromMatrixPosition(hole.matrix).applyMatrix4(toTarget);
        const axis = new THREE.Vector3().setFromMatrixColumn(hole.matrix, 2).transformDirection(toTarget);
        const thickness = target ? thicknessAt(target.definition.entities, mouth, axis) : Infinity;
        if (!Number.isFinite(thickness)) {
          throw new Error(t('holes.errors.noBack'));
        }
        reach = thickness + OVERSHOOT;
      }
      hole.definition.entities = holeBody(holeProfile(spec, reach));
      hole.definition.shape = { kind: HOLE_KIND, args: [], opts: { ...spec } };
      const name = holeName(editor, spec);
      if (hole.definition.name.replace(/#\d+$/, '') !== name) {
        hole.definition.name = editor.model.uniqueDefName(name);
      }
      const error = rebuildProcedure(procedure.definition, editor.model);
      if (error) {
        throw new Error(t(error));
      }
    });
  } catch {
    // commit has put everything back and said so
  }
};
