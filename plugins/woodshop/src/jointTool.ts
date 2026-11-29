import type { Vector3 } from 'three';
import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import type { FaceHit } from '../../../src/engine/viewer';
import { boardAt } from './drill';
import { cutJoint, plannedJoint, useJointSettings } from './joint';
import { pluginContext, t } from './runtime';

/**
 * The joint tool: on a board's face the joint's rectangles follow the pointer – green where it fits, red where not
 * (a tenon: what stays dashed) – and a click cuts it. Esc stops.
 */
export const JOINT_TOOL = 'woodshop.joint';

export const createJointTool = (editor: Editor) => {
  const context = pluginContext();
  const Base = context.classes.Tool;

  return new (class JointTool extends Base {
    id = JOINT_TOOL;
    name = 'woodshop.joints.tool';
    cursor = 'crosshair';
    private hit: FaceHit | null = null;
    private preview: { keep: Vector3[] | null; pockets: Vector3[][]; fits: boolean } | null = null;

    status() {
      return t('woodshop.joints.status');
    }

    private localPoint(hit: FaceHit) {
      return hit.point.clone().applyMatrix4(hit.context.world.clone().invert());
    }

    onMove(event: PEvt) {
      const hit = editor.viewer.pickFace(event.x, event.y, (found) => !!boardAt(context, found.path));
      this.hit = hit;
      const planned = hit && plannedJoint(hit.context.entities, hit.faceId, this.localPoint(hit), useJointSettings());
      const toWorld = (rect: Vector3[]) => rect.map((corner) => corner.clone().applyMatrix4(hit!.context.world));
      this.preview = planned
        ? { keep: planned.keep && toWorld(planned.keep), pockets: planned.pockets.map(toWorld), fits: planned.fits }
        : null;
      editor.redraw();
    }

    onDown(event: PEvt) {
      if (event.button !== 0) {
        return;
      }
      this.onMove(event);
      const hit = this.hit;
      if (!hit) {
        context.ui.toast(t('woodshop.drill.noBoard'));
        return;
      }
      const problem = cutJoint(
        context,
        hit.context.entities,
        hit.faceId,
        this.localPoint(hit),
        { ...useJointSettings() },
        hit.context.world,
      );
      if (problem) {
        context.ui.toast(problem);
      }
      this.preview = null;
      editor.redraw();
    }

    cancel() {
      this.hit = null;
      this.preview = null;
      editor.redraw();
    }

    draw(overlay: Overlay) {
      const preview = this.preview;
      if (!preview) {
        return;
      }
      const colour = preview.fits ? '#16a34a' : '#d92d20';
      for (const pocket of preview.pockets) {
        overlay.fillPolygon(pocket, `${colour}33`);
        overlay.polyline(pocket, colour, 2, true);
      }
      // a tenon: the part that stays, dashed – everything around it is pushed back
      preview.keep?.forEach((corner, index, keep) => overlay.line(corner, keep[(index + 1) % keep.length], colour, 2, [5, 3]));
    }
  })(editor);
};
