import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import type { Vector3 } from 'three';
import { levelScan, selectedScan } from './scan';
import { pluginContext, t } from './runtime';

/**
 * The level tool: with a scan selected, three clicks on its floor – the scan is turned so that floor lies flat on the
 * ground, the first point staying where it is across it. The points are taken right off the scan's surface under the
 * pointer (no snapping – it could pull them off the floor). Esc starts again.
 */
export const LEVEL_TOOL = 'photogrammetry.level';

export const createLevelTool = (editor: Editor) => {
  const context = pluginContext();
  const Base = context.classes.Tool;

  return new (class LevelTool extends Base {
    id = LEVEL_TOOL;
    name = 'photogrammetry.level.tool';
    cursor = 'crosshair';
    /** the points clicked so far, in the open context's coordinates */
    private points: Vector3[] = [];
    /** the point on the scan under the pointer, in model coordinates */
    private hover: Vector3 | null = null;

    status() {
      return t(selectedScan(context) ? 'photogrammetry.level.status' : 'photogrammetry.level.select', { count: this.points.length + 1 });
    }
    activate() {
      this.points = [];
    }
    /** the point on the selected scan's surface under the pointer */
    private onScan(event: PEvt) {
      const scan = selectedScan(context);
      const hit = scan && editor.viewer.pickFace(event.x, event.y, (pick) => pick.path.includes(scan));
      return hit ? hit.point.clone() : null;
    }
    onMove(event: PEvt) {
      this.hover = this.onScan(event);
      editor.redraw();
    }
    onDown(event: PEvt) {
      if (event.button !== 0) {
        return;
      }
      const scan = selectedScan(context);
      const point = this.onScan(event);
      if (!scan || !point) {
        context.ui.toast(t('photogrammetry.level.select'));
        return;
      }
      // the open context's coordinates – where the scan's matrix lives
      this.points.push(editor.toLocal(point));
      if (this.points.length < 3) {
        editor.refreshStatus();
        return;
      }
      if (!levelScan(context, scan, this.points)) {
        context.ui.toast(t('photogrammetry.level.inLine'));
      }
      this.points = [];
      editor.refreshStatus();
      editor.redraw();
    }
    cancel() {
      this.points = [];
      this.hover = null;
      editor.refreshStatus();
      editor.redraw();
    }
    draw(overlay: Overlay) {
      const shown = this.points.map((point) => editor.toWorld(point));
      shown.forEach((point) => overlay.marker(point, 'endpoint'));
      if (this.hover) {
        overlay.marker(this.hover, 'face');
      }
      const outline = this.hover ? [...shown, this.hover] : shown;
      if (outline.length > 1) {
        overlay.polyline(outline, '#7048e8', 2, outline.length === 3);
      }
    }
  })(editor);
};
