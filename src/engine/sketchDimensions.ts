// The lengths of a selected sketch shown in the view, each beside its side – a click on one asks for the new length.
import * as THREE from 'three';
import type { Editor } from './editor';
import type { Overlay } from './overlay';
import { ANNOTATION_FONT } from './editor/editorAnnotations';
import { rebuildProcedure } from '../core/procedures';
import {
  arcCentresOf,
  isArc,
  loopsOf,
  tangentConstraint,
  withConstraint,
  withLength,
  type Sketch,
  type SketchConstraint,
} from '../core/sketch';
import type { Instance } from '../core/model';
import { parseLength } from '../core/units';
import { t } from '../i18n';

/** how far a dimension stands off its side, in pixels */
const OFFSET_PX = 26;
/** how far a corner's number stands out of the corner, in pixels */
const CORNER_PX = 14;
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
): {
  instance: Instance;
  sides: (Omit<ShownDimension, 'constraint'> & { round: boolean })[];
  dimensions: ShownDimension[];
  /** the outline's corners, numbered from 1, each with its way out – shown only when holes are measured from them */
  corners: { at: THREE.Vector3; out: THREE.Vector3 }[];
} | null => {
  const instance = selectedSketch(editor);
  if (!instance) {
    return null;
  }
  const sketch = JSON.parse(String(instance.definition.procedure!.params.sketch)) as Sketch;
  const world = editor.contextMatrix.multiply(instance.matrix);
  const at = ([x, y]: number[]) => new THREE.Vector3(x, y, 0).applyMatrix4(world);
  // the middle of each loop – the outline's, each hole's – to tell its outside
  const centreOf = (points: number[]) =>
    points.reduce(([x, y], point) => [x + sketch.points[point][0] / points.length, y + sketch.points[point][1] / points.length], [0, 0]);
  const loops = loopsOf(sketch);
  const outline = loops[0];
  const middleOf = new Map<number, number[]>();
  for (const loop of loops) {
    const centre = centreOf(loop);
    loop.forEach((point) => middleOf.set(point, centre));
  }
  // the short sides of a circle or an arc: kept equally long by the sketch itself
  const roundLines = new Set(
    sketch.constraints.flatMap((constraint) => ('quiet' in constraint && constraint.quiet ? constraint.lines : [])),
  );
  // every side in the model's coordinates, with the way out of the outline across it
  const sides = sketch.lines.map((line, index) => {
    const [a, b] = line.map((point) => sketch.points[point]);
    const middle = middleOf.get(line[0])!;
    // across the side, away from the middle of its loop (into the material for a hole)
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
    return { start: at(a), end: at(b), offset, round: roundLines.has(index) };
  });
  const outlineMiddle = centreOf(outline);
  const dimensions = sketch.constraints.flatMap((constraint, index): ShownDimension[] => {
    if (constraint.kind === 'circle' && isArc(sketch, constraint)) {
      // an arc's radius: from the centre to the middle of the arc
      const middle = sketch.points[constraint.points[Math.floor(constraint.points.length / 2)]];
      return [{ constraint: index, start: at(sketch.points[constraint.centre]), end: at(middle), offset: new THREE.Vector3() }];
    }
    if (constraint.kind === 'circle') {
      // the diameter, straight across through the centre
      const [x, y] = sketch.points[constraint.centre];
      return [{ constraint: index, start: at([x - constraint.value, y]), end: at([x + constraint.value, y]), offset: new THREE.Vector3() }];
    }
    if (constraint.kind === 'length') {
      return [{ constraint: index, ...sides[constraint.line] }];
    }
    if ((constraint.kind !== 'distanceX' && constraint.kind !== 'distanceY') || Math.abs(constraint.value) < 1e-9) {
      return [];
    }
    // from the first point straight along x (or y) to level with the second, set off outwards past the side lengths
    const [a, b] = constraint.points.map((point) => sketch.points[point]);
    const alongX = constraint.kind === 'distanceX';
    const end = alongX ? [b[0], a[1]] : [a[0], b[1]];
    const away = alongX ? [0, Math.sign(a[1] - outlineMiddle[1]) || -1] : [Math.sign(a[0] - outlineMiddle[0]) || -1, 0];
    const start = at(a);
    const offset = at([a[0] + away[0], a[1] + away[1]])
      .sub(start)
      .normalize()
      .multiplyScalar(editor.viewer.worldPerPixel(start) * OFFSET_PX * 2);
    return [{ constraint: index, start, end: at(end), offset }];
  });
  const corners = sketch.holes?.length
    ? outline.map((point) => {
        const [x, y] = sketch.points[point];
        const corner = at([x, y]);
        const out = at([x + x - outlineMiddle[0], y + y - outlineMiddle[1]])
          .sub(corner)
          .normalize()
          .multiplyScalar(editor.viewer.worldPerPixel(corner) * CORNER_PX);
        return { at: corner, out };
      })
    : [];
  return { instance, sides, dimensions, corners };
};

/** where a side's number stands: just inside the middle of the side */
const sideNumberAt = ({ start, end, offset }: Omit<ShownDimension, 'constraint'>) =>
  start.clone().add(end).multiplyScalar(0.5).addScaledVector(offset, -0.55);

/** the sides picked by their numbers in the view – for one sketch, at most two, the last picked last */
let picked: { instance: number; sides: number[] } = { instance: -1, sides: [] };

/** the sides of the selected sketch picked in the view (none when another sketch, or none, is selected) */
export const pickedSides = (editor: Editor) => (selectedSketch(editor)?.id === picked.instance ? picked.sides : []);

/** the side whose number is under a screen point – not a round loop's, those have none */
const sideNumberUnder = (editor: Editor, x: number, y: number) => {
  const shown = shownDimensions(editor);
  const side = shown?.sides.findIndex((each) => {
    const box = editor.viewer.project(sideNumberAt(each));
    return !each.round && box.visible && Math.abs(x - box.x) <= 10 && Math.abs(y - box.y) <= 9;
  });
  return shown && side !== undefined && side >= 0 ? { instance: shown.instance, side } : null;
};

/** the sketch's conditions changed: built again, one undo step */
const saveSketch = (editor: Editor, definition: Instance['definition'], sketch: Sketch) =>
  editor.commit('procedures.undoParams', () => {
    definition.procedure!.params.sketch = JSON.stringify(sketch);
    const error = rebuildProcedure(definition, editor.model);
    if (error) {
      editor.toast(t(error));
    }
  });

/** the conditions that fit the sides picked: on one side, or between two */
export const SIDE_CONDITIONS = { 1: ['length', 'horizontal', 'vertical'], 2: ['parallel', 'perpendicular', 'equal'] } as const;

/** the arcs the one side picked ends on – their numbers as in Entity Info, and their centres */
export const pickedSideArcs = (editor: Editor) => {
  const instance = selectedSketch(editor);
  const sides = pickedSides(editor);
  if (!instance || sides.length !== 1) {
    return [];
  }
  const sketch = JSON.parse(String(instance.definition.procedure!.params.sketch)) as Sketch;
  return arcCentresOf(sketch).flatMap((centre, at) => (tangentConstraint(sketch, sides[0], centre) ? [{ number: at + 1, centre }] : []));
};

/**
 * A condition set on the sides picked in the view – tangent to the arc about `centre` (pickedSideArcs) – refused with a
 * word when it follows already or cannot hold. The picks are let go when it is set.
 */
export const addSketchCondition = (editor: Editor, kind: (typeof SIDE_CONDITIONS)[1 | 2][number] | 'tangent', centre = -1) => {
  const instance = selectedSketch(editor);
  const sides = pickedSides(editor);
  if (!instance || !sides.length) {
    return;
  }
  const sketch = JSON.parse(String(instance.definition.procedure!.params.sketch)) as Sketch;
  const [a, b] = sides;
  const length = () => {
    const [start, end] = sketch.lines[a].map((point) => sketch.points[point]);
    return Math.hypot(end[0] - start[0], end[1] - start[1]);
  };
  const constraint: SketchConstraint | null =
    kind === 'tangent'
      ? tangentConstraint(sketch, a, centre)
      : kind === 'length'
        ? { kind, line: a, value: length() }
        : kind === 'horizontal' || kind === 'vertical'
          ? { kind, line: a }
          : { kind, lines: [a, b] };
  if (!constraint) {
    return;
  }
  const result = withConstraint(sketch, constraint);
  if (typeof result === 'string') {
    editor.toast(t(result === 'redundant' ? 'procedures.errors.sketchRedundant' : 'procedures.errors.sketchConflict'));
    return;
  }
  picked = { instance: -1, sides: [] };
  saveSketch(editor, instance.definition, result);
};

/** the lengths beside their sides, the holes' distances further out, each side's number just inside it and – with holes – each outline corner's number */
export const drawSketchDimensions = (editor: Editor, overlay: Overlay) => {
  const shown = shownDimensions(editor);
  for (const { start, end, offset } of shown?.dimensions ?? []) {
    editor.drawDimension(overlay, start, end, offset, true);
  }
  shown?.sides.forEach(({ start, end, offset, round }, index) => {
    // a round loop's many short sides are not numbered one by one
    if (round) {
      return;
    }
    // a picked side's number turned round: white on blue
    const chosen = pickedSides(editor).includes(index);
    overlay.text(sideNumberAt({ start, end, offset }), String(index + 1), {
      color: chosen ? '#ffffff' : '#1d4ed8',
      background: chosen ? '#1d4ed8' : '#e7efffe6',
      font: SIDE_FONT,
    });
  });
  // the corners a hole's place can be measured from, in another colour than the sides
  shown?.corners.forEach(({ at, out }, index) =>
    overlay.text(at.clone().add(out), String(index + 1), { color: '#9a3412', background: '#ffedd5e6', font: SIDE_FONT }),
  );
};

/** the dimension (a length or a hole's distance) whose number is under a screen point */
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
  // a side's number: picked, or let go when it was – two at most, the oldest goes
  const number = sideNumberUnder(editor, x, y);
  if (number) {
    const sides = pickedSides(editor);
    picked = {
      instance: number.instance.id,
      sides: sides.includes(number.side) ? sides.filter((side) => side !== number.side) : [...sides, number.side].slice(-2),
    };
    if (picked.sides.length) {
      editor.toast(t('procedures.sketchPicked', { sides: picked.sides.map((side) => side + 1).join(', ') }));
    }
    editor.invalidate();
    return true;
  }
  const hit = dimensionAt(editor, x, y);
  if (!hit) {
    return false;
  }
  void (async () => {
    const { instance, dimension } = hit;
    const definition = instance.definition;
    const sketch = JSON.parse(String(definition.procedure!.params.sketch)) as Sketch;
    const constraint = sketch.constraints[dimension.constraint];
    const isLength = constraint.kind === 'length' || constraint.kind === 'circle';
    const arc = isArc(sketch, constraint);
    const text = await editor.prompt(
      t(
        arc
          ? 'procedures.sketchRadiusPrompt'
          : constraint.kind === 'circle'
            ? 'procedures.sketchDiameterPrompt'
            : isLength
              ? 'procedures.sketchLengthPrompt'
              : 'procedures.sketchDistancePrompt',
      ),
      editor.fmt(dimension.start.distanceTo(dimension.end)),
    );
    const typed = text == null ? null : parseLength(text, editor.model.settings.units);
    if (typed == null || typed < 0 || (isLength && typed === 0)) {
      return;
    }
    // a distance keeps its direction: the hole stays on the side of the corner it lies on
    // a circle is held by its radius, shown and typed as its diameter
    const value =
      constraint.kind === 'circle' && !arc ? typed / 2 : !isLength && 'value' in constraint && constraint.value < 0 ? -typed : typed;
    const solved = withLength(sketch, dimension.constraint, value);
    if (!solved) {
      editor.toast(t('procedures.errors.sketchImpossible'));
      return;
    }
    saveSketch(editor, definition, solved);
  })();
  return true;
};
