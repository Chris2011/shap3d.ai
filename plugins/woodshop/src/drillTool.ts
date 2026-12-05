import type { Vector3 } from 'three';
import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import type { FaceHit } from '../../../src/engine/viewer';
import { boardAt, drillHoles, plannedHoles, useDrillSettings } from './drill';
import { pluginContext, t } from './runtime';

/**
 * The drill: on a board's face the holes' circles follow the pointer – green where they fit, red where not – and a
 * click drills them (a row runs from the pointer along the board). Esc stops.
 */
export const DRILL_TOOL = 'woodshop.drill';

export const createDrillTool = (editor: Editor) => {
  const context = pluginContext();
  const Base = context.classes.Tool;

  return new (class DrillTool extends Base {
    id = DRILL_TOOL;
    name = 'woodshop.drill.tool';
    cursor = 'crosshair';
    private hit: FaceHit | null = null;
    private preview: { outlines: Vector3[][]; fits: boolean } | null = null;

    status() {
      return t('woodshop.drill.status');
    }

    private localPoint(hit: FaceHit) {
      return hit.point.clone().applyMatrix4(hit.context.world.clone().invert());
    }

    onMove(event: PEvt) {
      const hit = editor.viewer.pickFace(event.x, event.y, (found) => !!boardAt(context, found.path));
      this.hit = hit;
      const planned = hit && plannedHoles(hit.context.entities, hit.faceId, this.localPoint(hit), useDrillSettings());
      this.preview =
        hit && planned
          ? {
              outlines: planned.outlines.map((outline) => outline.map((corner) => corner.clone().applyMatrix4(hit.context.world))),
              fits: planned.fits,
            }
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
      const problem = drillHoles(
        context,
        hit.context.entities,
        hit.faceId,
        this.localPoint(hit),
        { ...useDrillSettings() },
        boardAt(context, hit.context.path),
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
      if (this.preview) {
        const colour = this.preview.fits ? '#16a34a' : '#d92d20';
        for (const outline of this.preview.outlines) {
          overlay.polyline(outline, colour, 2, true);
        }
      }
    }
  })(editor);
};
