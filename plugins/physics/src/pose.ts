// Moving parts on their joints by hand, without a simulation – like mates in a CAD assembly: drag a part with a hinge
// or slider, it turns or slides within its limits, and the parts hanging on it come along (a robot arm's links). One
// undo step per drag. Where moved parts cut into others, their edges show red.
import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import type { Instance } from '../../../src/core/model';
import type { Matrix4, Mesh, Vector3 } from 'three';
import { bodyData, writeBodyData, type JointData } from './data';
import { POSE_TOOL_ID } from './names';
import { alongLine, turnAbout, withinLimits, type Vec3 } from './poseMath';
import { findInstance, physicsInstances } from './scene';
import { resetSim } from './sim';
import { pluginContext, t, THREE } from './runtime';
import { usePhysicsState } from './state';

/** how many edges the collision check looks at, at most – it runs while dragging */
const EDGE_LIMIT = 20000;

/** the part under the pointer that has a hinge or slider: the innermost such one along the picked path */
const jointedAt = (editor: Editor, event: PEvt) => {
  const hit = editor.viewer.pickFace(event.x, event.y);
  for (const instance of [...(hit?.context.path ?? [])].reverse()) {
    const joints = bodyData(instance)?.joints ?? [];
    const index = joints.findIndex((joint) => joint.kind === 'hinge' || joint.kind === 'slider');
    if (index >= 0) {
      return { instance, index, joint: joints[index] };
    }
  }
  return null;
};

/** the part and every part hanging on it by a joint, again and again (the links of an arm) */
const movingWith = (owner: Instance) => {
  const all = physicsInstances();
  const moving = new Set<Instance>([owner]);
  for (let grown = true; grown;) {
    grown = false;
    for (const { instance, data } of all) {
      if (
        !moving.has(instance) &&
        data.joints?.some((joint) => typeof joint.to === 'number' && [...moving].some((part) => part.id === joint.to))
      ) {
        moving.add(instance);
        grown = true;
      }
    }
  }
  return [...moving];
};

/** model edges of moved parts that cut into the other parts, and of other parts that cut into moved ones */
const collisions = (editor: Editor, moving: Set<number>) => {
  // the view's meshes, brought up to the parts' new places
  editor.invalidate();
  editor.frame();
  const meshes = editor.viewer.pickMeshes.filter((mesh) => mesh.visible && mesh.parent?.visible !== false);
  const isMoving = (mesh: Mesh) => (mesh.userData.ctx?.path ?? []).some((instance: Instance) => moving.has(instance.id));
  const [moved, others] = [meshes.filter(isMoving), meshes.filter((mesh) => !isMoving(mesh))];
  const found: [Vector3, Vector3][] = [];
  const raycaster = new THREE.Raycaster();
  let budget = EDGE_LIMIT;
  const check = (from: Mesh[], against: Mesh[]) => {
    const seen = new Set<string>();
    for (const mesh of from) {
      const position = mesh.geometry.getAttribute('position');
      const index = mesh.geometry.getIndex();
      const corner = (at: number) =>
        new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(at) : at).applyMatrix4(mesh.matrixWorld);
      const count = index ? index.count : position.count;
      for (let at = 0; at + 2 < count && budget > 0; at += 3) {
        const points = [corner(at), corner(at + 1), corner(at + 2)];
        for (let side = 0; side < 3; side++) {
          const [a, b] = [points[side], points[(side + 1) % 3]];
          const key = [a, b]
            .map((point) =>
              point
                .toArray()
                .map((value) => value.toFixed(5))
                .join(','),
            )
            .sort()
            .join('|');
          if (seen.has(key)) {
            continue;
          }
          seen.add(key);
          budget--;
          const length = a.distanceTo(b);
          if (length < 1e-6) {
            continue;
          }
          // short of both ends: a part resting on another, or a door on its hinge, touches but does not cut in
          raycaster.set(a, b.clone().sub(a).divideScalar(length));
          [raycaster.near, raycaster.far] = [length * 1e-3, length * (1 - 1e-3)];
          // an edge running along a face (a door lying against the cabinet) only touches it
          const along = b.clone().sub(a).normalize();
          // and one meeting a face on its rim (where two parts lie against each other) only touches too
          const cuts = raycaster.intersectObjects(against, false).some((hit) => {
            const face = hit.face;
            if (!face || Math.abs(face.normal.clone().transformDirection(hit.object.matrixWorld).dot(along)) <= 0.02) {
              return false;
            }
            const hitMesh = hit.object as Mesh;
            const corners = [face.a, face.b, face.c].map((at) =>
              new THREE.Vector3().fromBufferAttribute(hitMesh.geometry.getAttribute('position'), at).applyMatrix4(hitMesh.matrixWorld),
            );
            const weights = new THREE.Triangle(...corners).getBarycoord(hit.point, new THREE.Vector3());
            return !!weights && Math.min(weights.x, weights.y, weights.z) > 1e-3;
          });
          if (cuts) {
            found.push([a, b]);
          }
        }
      }
    }
  };
  check(moved, others);
  check(others, moved);
  return found;
};

/** a joint about to move: its pivot and axis in the model, and where its parts are now (in their parents' coordinates) */
interface JointMove {
  owner: Instance;
  index: number;
  joint: JointData;
  pivot: Vector3;
  axis: Vector3;
  start: Map<Instance, { matrix: Matrix4; parent: Matrix4 }>;
}

const startMove = (owner: Instance, index: number): JointMove => {
  const joint = bodyData(owner)!.joints![index];
  const world = findInstance(owner.id)!.world;
  const start = new Map<Instance, { matrix: Matrix4; parent: Matrix4 }>();
  for (const part of movingWith(owner)) {
    const placed = findInstance(part.id)!;
    start.set(part, { matrix: part.matrix.clone(), parent: placed.world.clone().multiply(part.matrix.clone().invert()) });
  }
  return {
    owner,
    index,
    joint,
    pivot: new THREE.Vector3(...joint.at).applyMatrix4(world),
    axis: new THREE.Vector3(...(joint.axis ?? [0, 0, 1])).transformDirection(world),
    start,
  };
};

/** the parts turned or slid so the joint stands at `position`, from where they were when the move started */
const placeParts = (move: JointMove, position: number) => {
  const change = position - (move.joint.position ?? 0);
  const { pivot, axis } = move;
  const transform =
    move.joint.kind === 'hinge'
      ? new THREE.Matrix4()
          .makeTranslation(pivot.x, pivot.y, pivot.z)
          .multiply(new THREE.Matrix4().makeRotationAxis(axis, (change * Math.PI) / 180))
          .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z))
      : new THREE.Matrix4().makeTranslation(axis.x * change, axis.y * change, axis.z * change);
  for (const [part, { matrix, parent }] of move.start) {
    // in the part's parent's coordinates: parent⁻¹ · transform · parent · matrix
    part.matrix.copy(parent.clone().invert().multiply(transform).multiply(parent).multiply(matrix));
  }
};

const putBack = (move: JointMove) => {
  for (const [part, { matrix }] of move.start) {
    part.matrix.copy(matrix);
  }
};

/** the move as one undo step: the parts at `position`, and the joint keeping it */
const finishMove = (editor: Editor, move: JointMove, position: number) => {
  putBack(move);
  editor.commit('physics.undo.pose', () => {
    placeParts(move, position);
    const data = bodyData(move.owner)!;
    const joints = [...(data.joints ?? [])];
    joints[move.index] = { ...joints[move.index], position };
    writeBodyData(move.owner, { ...data, joints });
  });
  usePhysicsState().revision++;
};

/** a part's first hinge or slider set to `position` (degrees or metres from its rest, within its limits) – for scripts */
export const poseJoint = (editor: Editor, owner: Instance, position: number) => {
  const index = (bodyData(owner)?.joints ?? []).findIndex((joint) => joint.kind === 'hinge' || joint.kind === 'slider');
  if (index < 0) {
    throw new Error(t('physics.tools.poseMiss'));
  }
  const move = startMove(owner, index);
  const target = withinLimits(position, move.joint.min, move.joint.max);
  finishMove(editor, move, target);
  return target;
};

export const createPoseTool = (editor: Editor) => {
  const Base = pluginContext().classes.Tool;

  return new (class PoseTool extends Base {
    id = POSE_TOOL_ID;
    name = 'physics.tools.pose';
    cursor = 'grab';
    private drag: (JointMove & { from: Vector3 | number; turned: number; position: number }) | null = null;
    private hits: [Vector3, Vector3][] = [];
    private checkedAt = 0;

    status() {
      return this.hits.length ? t('physics.tools.poseCollides', { count: this.hits.length }) : t('physics.tools.poseStatus');
    }
    activate() {
      // a simulation would put the parts back: the pose tool works on the model as it stands
      if (usePhysicsState().status !== 'stopped') {
        resetSim();
      }
    }
    deactivate() {
      this.cancel();
      this.hits = [];
    }

    /** the pointer on the hinge's plane, from the pivot – or its place along the slider's axis */
    private pointerFrom(event: PEvt, move: JointMove): Vector3 | number | null {
      const ray = editor.viewer.ray(event.x, event.y);
      if (move.joint.kind !== 'hinge') {
        return alongLine(
          move.pivot.toArray() as Vec3,
          move.axis.toArray() as Vec3,
          ray.origin.toArray() as Vec3,
          ray.direction.toArray() as Vec3,
        );
      }
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(move.axis, move.pivot);
      const point = new THREE.Ray(ray.origin, ray.direction).intersectPlane(plane, new THREE.Vector3());
      return point ? point.sub(move.pivot) : null;
    }

    private movedIds() {
      return new Set([...this.drag!.start.keys()].map((part) => part.id));
    }

    onDown(event: PEvt) {
      if (event.button !== 0) {
        return;
      }
      const found = jointedAt(editor, event);
      if (!found) {
        pluginContext().ui.toast(t('physics.tools.poseMiss'));
        return;
      }
      const move = startMove(found.instance, found.index);
      const from = this.pointerFrom(event, move);
      if (from === null) {
        return;
      }
      this.drag = { ...move, from, turned: 0, position: move.joint.position ?? 0 };
      this.cursor = 'grabbing';
    }

    onMove(event: PEvt) {
      const drag = this.drag;
      if (!drag) {
        return;
      }
      const now = this.pointerFrom(event, drag);
      if (now === null) {
        return;
      }
      if (drag.joint.kind === 'hinge') {
        // added up move by move: one turn measured from the start would jump back past half a turn
        drag.turned += turnAbout((drag.from as Vector3).toArray() as Vec3, (now as Vector3).toArray() as Vec3, drag.axis.toArray() as Vec3);
        drag.from = now;
      } else {
        drag.turned = (now as number) - (drag.from as number);
      }
      drag.position = withinLimits((drag.joint.position ?? 0) + drag.turned, drag.joint.min, drag.joint.max);
      placeParts(drag, drag.position);
      // the collision check is not free: a few times a second while dragging
      if (performance.now() - this.checkedAt > 150) {
        this.hits = collisions(editor, this.movedIds());
        this.checkedAt = performance.now();
        editor.refreshStatus();
      }
      editor.invalidate();
    }

    onUp() {
      const drag = this.drag;
      if (!drag) {
        return;
      }
      finishMove(editor, drag, drag.position);
      this.hits = collisions(editor, this.movedIds());
      this.drag = null;
      this.cursor = 'grab';
      editor.refreshStatus();
    }

    cancel() {
      if (this.drag) {
        putBack(this.drag);
        this.drag = null;
        editor.invalidate();
      }
    }

    draw(overlay: Overlay) {
      if (this.drag) {
        const { pivot, axis } = this.drag;
        overlay.line(pivot.clone().addScaledVector(axis, -0.5), pivot.clone().addScaledVector(axis, 0.5), '#f59f00', 2, [6, 4]);
      }
      for (const [a, b] of this.hits) {
        overlay.line(a, b, '#e03131', 3);
      }
    }
  })(editor);
};
