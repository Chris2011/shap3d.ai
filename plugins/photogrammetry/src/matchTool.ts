import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import type { Point2 } from './matchMath';
import { applyMatch, dragHandle, drawHandles, handleAt, saveMatch, syncWithModel, useMatchState } from './matchPhoto';
import { pluginContext, t } from './runtime';

/**
 * The match tool: drag the red and green lines onto edges of the photo that run along the model's axes, the orange
 * point onto where they cross and the blue one to a known length along red – the camera follows.
 */
export const MATCH_TOOL = 'photogrammetry.match';

export const createMatchTool = (editor: Editor) => {
  const Base = pluginContext().classes.Tool;

  return new (class MatchTool extends Base {
    id = MATCH_TOOL;
    name = 'photogrammetry.match.tool';
    cursor = 'move';
    private dragging: Point2 | null = null;
    private hover: Point2 | null = null;

    status() {
      return t(useMatchState().loaded ? 'photogrammetry.match.status' : 'photogrammetry.match.noPhoto');
    }
    activate() {
      syncWithModel(editor);
      applyMatch(editor);
    }
    onDown(event: PEvt) {
      if (event.button === 0) {
        this.dragging = handleAt(editor, [event.x, event.y]);
      }
    }
    onMove(event: PEvt) {
      if (this.dragging) {
        dragHandle(editor, this.dragging, [event.x, event.y]);
        return;
      }
      const hover = handleAt(editor, [event.x, event.y]);
      if (hover !== this.hover) {
        this.hover = hover;
        editor.redraw();
      }
    }
    onUp() {
      if (this.dragging) {
        saveMatch(editor);
      }
      this.dragging = null;
    }
    cancel() {
      this.dragging = null;
    }
    draw(overlay: Overlay) {
      drawHandles(overlay, editor, this.dragging ?? this.hover);
    }
  })(editor);
};
