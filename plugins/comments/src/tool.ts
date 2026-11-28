import type { Editor, PEvt } from '../../../src/engine/editor';
import { addComment } from './comments';
import { pinAt } from './pins';
import { pluginContext, t } from './runtime';
import { currentView, updateComments, useCommentsState } from './store';

/**
 * The comment tool: a click on the model (or the ground) asks for a text and sets a pin there with the view as it is
 * now; a click on a pin picks it in the panel. Esc stops.
 */
export const TOOL_ID = 'comments.pin';

export const createPinTool = (editor: Editor) => {
  const context = pluginContext();
  const Base = context.classes.Tool;

  return new (class PinTool extends Base {
    id = TOOL_ID;
    name = 'comments.tool.name';
    cursor = 'crosshair';

    status() {
      return t('comments.tool.status');
    }

    onMove(event: PEvt) {
      this.cursor = pinAt(context, event.x, event.y) ? 'pointer' : 'crosshair';
    }

    async onDown(event: PEvt) {
      if (event.button !== 0) {
        return;
      }
      const state = useCommentsState();
      const pin = pinAt(context, event.x, event.y);
      if (pin) {
        state.selected = pin.number;
        context.panels.open('panel');
        editor.redraw();
        return;
      }
      const point = editor.infer.infer(event.x, event.y).point.toArray() as [number, number, number];
      const view = currentView(editor);
      const text = (await editor.prompt(t('comments.tool.ask'), '', true))?.trim();
      if (!text) {
        return;
      }
      updateComments(context, 'comments.undo.add', (comments) => {
        const added = addComment(comments, point, text, view, Date.now());
        state.selected = added[added.length - 1].number;
        return added;
      });
      context.panels.open('panel');
    }
  })(editor);
};
