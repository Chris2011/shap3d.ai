import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import { pluginContext, t } from './runtime';
import { shapeCode, type Point } from './shapes';
import { useCatalog } from './state';

/**
 * The place tool: the chosen shape stands where the pointer is – on a face, an edge, a point or the ground, as the
 * app's inference finds it (with its markers); a click builds it there with the catalog's s3d script, one undo step.
 * Esc stops.
 */
export const TOOL_ID = 'primitives.place';

/** the script that builds the chosen shape standing on `at` */
export const chosenCode = (at: Point) => {
  const catalog = useCatalog();
  return shapeCode(catalog.kind, catalog.values[catalog.kind], at, t(`primitives.kinds.${catalog.kind}`));
};

export const createPlaceTool = (editor: Editor) => {
  const context = pluginContext();
  const Base = context.classes.PointTool;

  return new (class PlaceTool extends Base {
    id = TOOL_ID;
    name = 'primitives.tool.name';
    cursor = 'crosshair';

    status() {
      return t('primitives.tool.status', { shape: t(`primitives.kinds.${useCatalog().kind}`) });
    }

    onMove(event: PEvt) {
      this.pick(event, null);
      editor.redraw();
    }

    onDown(event: PEvt) {
      if (event.button !== 0) {
        return;
      }
      const at = this.pick(event, null).point.toArray() as Point;
      // a script run is one undo step; when it fails the app has put everything back
      const result = context.script.run(chosenCode(at));
      if (result.error) {
        context.ui.toast(result.error);
      }
    }

    cancel() {
      this.inference = null;
      editor.redraw();
    }

    draw(overlay: Overlay) {
      this.drawInference(overlay);
    }
  })(editor);
};
