// The lengths of a selected sketch shown in the view, each beside its side – a click on one asks for the new length.
import * as THREE from 'three';
import type { Editor } from './editor';
import type { Overlay } from './overlay';
import { ANNOTATION_FONT } from './editor/editorAnnotations';
import { rebuildProcedure } from '../core/procedures';
import { withLength, type Sketch } from '../core/sketch';
import type { Instance } from '../core/model';
import { parseLength } from '../core/units';
import { t } from '../i18n';

/** how far a dimension stands off its side, in pixels */
const OFFSET_PX = 26;
/** the side numbers, smaller than the lengths */
const SIDE_FONT = 'bold 11px "Open Sans", "Segoe UI", sans-serif';

interface ShownDimension {
  /** the length condition it shows (its index in the sketch's conditions) */
  constraint: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  offset: THREE.Vector3;
}

/** the one sketch selected in the open group or the model */
const selectedSketch = (editor: Editor): Instance | null => {
  const selected = editor.selected();
  if (selected.length !== 1 || selected[0].kind !== 'instance') {
    return null;
  }
  const instance = editor.entities.instances.get(selected[0].id);
  return instance?.definition.procedure?.kind === 'sketch' ? instance : null;
};

/** each length of the selected sketch: its side in the model's coordinates, set off outwards from the outline */
const shownDimensions = (
  editor: Editor,
): { instance: Instance; sides: Omit<ShownDimension, 'constraint'>[]; dimensions: ShownDimension[] } | null => {
  const instance = selectedSketch(editor);
  if (!instance) {
    return null;
  }
  const sketch = JSON.parse(String(instance.definition.procedure!.params.sketch)) as Sketch;
  const world = editor.contextMatrix.multiply(instance.matrix);
  const at = ([x, y]: number[]) => new THREE.Vector3(x, y, 0).applyMatrix4(world);
  const middle = sketch.points.reduce(
    ([x, y], point) => [x + point[0] / sketch.points.length, y + point[1] / sketch.points.length],
    [0, 0],
  );
  // every side in the model's coordinates, with the way out of the outline across it
  const sides = sketch.lines.map((line) => {
    const [a, b] = line.map((point) => sketch.points[point]);
    // across the side, away from the middle of the outline
    let across = [a[1] - b[1], b[0] - a[0]];
    const centre = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (across[0] * (centre[0] - middle[0]) + across[1] * (centre[1] - middle[1]) < 0) {
      across = [-across[0], -across[1]];
    }
    const centreWorld = at(centre);
    const offset = at([centre[0] + across[0], centre[1] + across[1]])
      .sub(centreWorld)
      .normalize()
      .multiplyScalar(editor.viewer.worldPerPixel(centreWorld) * OFFSET_PX);
    return { start: at(a), end: at(b), offset };
  });
  const dimensions = sketch.constraints.flatMap((constraint, index): ShownDimension[] =>
    constraint.kind === 'length' ? [{ constraint: index, ...sides[constraint.line] }] : [],
  );
  return { instance, sides, dimensions };
};

/** the lengths beside their sides, and each side's number just inside it – the number the panel calls it by */
export const drawSketchDimensions = (editor: Editor, overlay: Overlay) => {
  const shown = shownDimensions(editor);
  for (const { start, end, offset } of shown?.dimensions ?? []) {
    editor.drawDimension(overlay, start, end, offset, true);
  }
  shown?.sides.forEach(({ start, end, offset }, index) => {
    const inside = start.clone().add(end).multiplyScalar(0.5).addScaledVector(offset, -0.55);
    overlay.text(inside, String(index + 1), { color: '#1d4ed8', background: '#e7efffe6', font: SIDE_FONT });
  });
};

/** the dimension whose length is under a screen point */
const dimensionAt = (editor: Editor, x: number, y: number) => {
  const shown = shownDimensions(editor);
  const context = editor.viewer.overlay.context;
  context.font = ANNOTATION_FONT;
  const dimension = shown?.dimensions.find(({ start, end, offset }) => {
    const box = editor.viewer.project(start.clone().add(end).multiplyScalar(0.5).add(offset));
    const width = context.measureText(editor.fmt(start.distanceTo(end))).width + 8;
    return box.visible && Math.abs(x - box.x) <= width / 2 && Math.abs(y - box.y) <= 9;
  });
  return shown && dimension ? { instance: shown.instance, dimension } : null;
};

/**
 * A click on a length of the selected sketch: asks for the new one and solves the sketch again (one undo step). False
 * when there is no length under the pointer – the click is someone else's.
 */
export const clickSketchDimension = (editor: Editor, x: number, y: number) => {
  const hit = dimensionAt(editor, x, y);
  if (!hit) {
    return false;
  }
  void (async () => {
    const { instance, dimension } = hit;
    const text = await editor.prompt(t('procedures.sketchLengthPrompt'), editor.fmt(dimension.start.distanceTo(dimension.end)));
    const value = text == null ? null : parseLength(text, editor.model.settings.units);
    if (value == null || value <= 0) {
      return;
    }
    const definition = instance.definition;
    const solved = withLength(JSON.parse(String(definition.procedure!.params.sketch)) as Sketch, dimension.constraint, value);
    if (!solved) {
      editor.toast(t('procedures.errors.sketchImpossible'));
      return;
    }
    editor.commit('procedures.undoParams', () => {
      definition.procedure!.params.sketch = JSON.stringify(solved);
      const error = rebuildProcedure(definition, editor.model);
      if (error) {
        editor.toast(t(error));
      }
    });
  })();
  return true;
};
