import type { Instance } from '../../../src/core/model';
import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import { freeformOf } from './build';
import { THREE, pluginContext, t } from './runtime';
import { useEditMode, type EditMode } from './mode';
import { cageHandles, isCrease, type CageHandle } from './subd';

/**
 * Edit the cage: the selected freeform body shows its control cage – a point, an edge's middle or a face's centre is
 * grabbed with a click and put down with a second one, with the app's inference and arrow-key axis locks, or a typed
 * distance along the way the pointer went. A face grabbed with Ctrl is pulled out instead: new sides join it to where it
 * was; an edge clicked with Ctrl turns sharp (a crease) or smooth again. The panel's mode (move, pull out, crease) does
 * the same without Ctrl. Each change is one undo step (s3d.freeformMove, s3d.freeformExtrude, s3d.freeformCrease).
 * Esc lets go of what is grabbed; Esc or a click beside the cage ends the tool. A double-click on a freeform body with
 * the Select tool starts it (index.ts).
 */
export const EDIT_TOOL = 'freeform.edit';

/** how close (px) the pointer must come to a handle to take it */
const REACH = 12;
const MARKER = { point: 'endpoint', edge: 'midpoint', face: 'face' } as const;
/** the handles a mode grabs */
const KINDS: Record<EditMode, CageHandle['kind'][]> = { move: ['point', 'edge', 'face'], extrude: ['face'], crease: ['edge'] };

/** what a click on `handle` does: the panel's mode – or with Ctrl, pull out a face and make an edge sharp */
const actionOf = (handle: CageHandle, ctrl: boolean): EditMode =>
  ctrl ? (handle.kind === 'face' ? 'extrude' : handle.kind === 'edge' ? 'crease' : 'move') : useEditMode().mode;

export const createEditTool = (editor: Editor) => {
  const context = pluginContext();
  const Base = context.classes.PointTool;

  return new (class EditTool extends Base {
    id = EDIT_TOOL;
    name = 'freeform.tool.name';
    cursor = 'crosshair';
    vcbLabel = 'vcb.length';
    target: Instance | null = null;
    hover: CageHandle | null = null;
    grabbed: { handle: CageHandle; from: InstanceType<typeof THREE.Vector3>; extrude: boolean } | null = null;
    current: InstanceType<typeof THREE.Vector3> | null = null;

    status() {
      return t(
        !this.target
          ? 'freeform.tool.select'
          : this.grabbed?.extrude
            ? 'freeform.tool.extrude'
            : this.grabbed
              ? 'freeform.tool.place'
              : `freeform.tool.grab.${useEditMode().mode}`,
      );
    }

    activate() {
      const selection = editor.selected();
      const instance =
        selection.length === 1 && selection[0].kind === 'instance' ? editor.entities.instances.get(selection[0].id) : undefined;
      this.target = instance && freeformOf(instance) ? instance : null;
      if (!this.target) {
        context.ui.toast(t('freeform.tool.select'));
      }
    }

    busy() {
      return !!this.grabbed;
    }

    /** from the body's coordinates to the model's */
    private world() {
      return editor.contextMatrix.multiply(this.target!.matrix);
    }

    private handles() {
      const data = this.target && freeformOf(this.target);
      if (!data) {
        return [];
      }
      const world = this.world();
      return cageHandles(data.cage).map((handle) => ({ handle, at: new THREE.Vector3(...handle.at).applyMatrix4(world) }));
    }

    /** the handle nearest the pointer on screen – points before edges before faces when they lie together */
    private handleAt(pointer: { x: number; y: number; ctrl?: boolean }) {
      const kinds = pointer.ctrl ? KINDS.move : KINDS[useEditMode().mode];
      let best: { handle: CageHandle; at: InstanceType<typeof THREE.Vector3>; distance: number } | null = null;
      for (const { handle, at } of this.handles().filter((candidate) => kinds.includes(candidate.handle.kind))) {
        const screen = editor.viewer.project(at);
        const distance = Math.hypot(screen.x - pointer.x, screen.y - pointer.y);
        if (screen.visible && distance < REACH && (!best || distance < best.distance - 1)) {
          best = { handle, at, distance };
        }
      }
      return best;
    }

    onMove(event: PEvt) {
      if (this.grabbed) {
        this.current = this.pick(event, this.grabbed.from).point.clone();
      } else {
        this.hover = this.handleAt(event)?.handle ?? null;
      }
      editor.redraw();
    }

    onDown(event: PEvt) {
      if (event.button !== 0 || !this.target) {
        return;
      }
      if (!this.grabbed) {
        const found = this.handleAt(event);
        if (!found) {
          this.leave();
          return;
        }
        const action = actionOf(found.handle, event.ctrl);
        if (action === 'crease') {
          const data = freeformOf(this.target)!;
          const [a, b] = found.handle.points;
          this.run(`s3d.freeformCrease(${this.target.id}, [[${a}, ${b}]], ${!isCrease(data.cage, a, b)});`);
          return;
        }
        this.grabbed = { handle: found.handle, from: found.at, extrude: action === 'extrude' };
        this.current = found.at.clone();
        editor.redraw();
        return;
      }
      this.moveTo(this.pick(event, this.grabbed.from).point);
    }

    /** Esc with nothing grabbed ends the tool, the body still selected */
    onKey(keyEvent: KeyboardEvent, down: boolean) {
      if (down && keyEvent.key === 'Escape' && !this.grabbed) {
        this.leave();
        return true;
      }
      return super.onKey(keyEvent, down);
    }

    /** back to the Select tool, the body selected */
    private leave() {
      const target = this.target;
      editor.setTool('select');
      if (target) {
        editor.select([{ kind: 'instance', id: target.id }]);
      }
    }

    /** a typed distance: along the way the pointer went */
    onVcb(text: string) {
      const length = this.lengthOf(text);
      if (!this.grabbed || !this.current || length == null) {
        return false;
      }
      const way = this.current.clone().sub(this.grabbed.from);
      if (way.lengthSq() < 1e-12) {
        return false;
      }
      this.moveTo(this.grabbed.from.clone().addScaledVector(way.normalize(), length));
      return true;
    }

    /** the grabbed points moved so the handle lands on `point` (model coordinates) – one undo step */
    private moveTo(point: InstanceType<typeof THREE.Vector3>) {
      const { handle, from, extrude } = this.grabbed!;
      const toBody = this.world().invert();
      const delta = point.clone().applyMatrix4(toBody).sub(from.clone().applyMatrix4(toBody));
      this.grabbed = null;
      this.current = null;
      const id = this.target!.id;
      const shift = JSON.stringify(delta.toArray());
      this.run(
        extrude
          ? `s3d.freeformExtrude(${id}, ${handle.face}, ${shift});`
          : `s3d.freeformMove(${id}, ${JSON.stringify(handle.points)}, ${shift});`,
      );
    }

    /** a script as one undo step – its error as a message */
    private run(code: string) {
      const result = context.script.run(code);
      if (result.error) {
        context.ui.toast(result.error);
      }
      editor.redraw();
    }

    cancel() {
      this.grabbed = null;
      this.current = null;
      this.inference = null;
      this.resetLocks();
      editor.redraw();
    }

    draw(overlay: Overlay) {
      const data = this.target && freeformOf(this.target);
      if (!data) {
        return;
      }
      const world = this.world();
      const shift = this.grabbed && this.current ? this.current.clone().sub(this.grabbed.from) : null;
      // pulled out, the face stays where it is and its copy follows the pointer
      const moving = new Set(this.grabbed?.extrude ? [] : (this.grabbed?.handle.points ?? []));
      const points = data.cage.points.map((point, index) => {
        const at = new THREE.Vector3(...point).applyMatrix4(world);
        return shift && moving.has(index) ? at.add(shift) : at;
      });
      for (const face of data.cage.faces) {
        overlay.polyline(
          face.map((index) => points[index]),
          '#7048e8',
          1,
          true,
          [4, 3],
        );
      }
      for (const [a, b] of data.cage.creases ?? []) {
        overlay.line(points[a], points[b], '#e03131', 3);
      }
      points.forEach((point) => overlay.marker(point, 'endpoint'));
      const shown = this.grabbed?.handle ?? this.hover;
      if (shown) {
        const at = shown.points.map((index) => points[index]).reduce((sum, point) => sum.add(point), new THREE.Vector3());
        overlay.marker(at.multiplyScalar(1 / shown.points.length), MARKER[shown.kind]);
        if (shown.kind !== 'point') {
          overlay.polyline(
            shown.points.map((index) => points[index]),
            '#7048e8',
            2.5,
            shown.kind === 'face',
          );
        }
      }
      if (shift && this.grabbed?.extrude) {
        const pulled = this.grabbed.handle.points.map((index) => points[index].clone().add(shift));
        overlay.polyline(pulled, '#7048e8', 2.5, true);
        this.grabbed.handle.points.forEach((index, corner) => overlay.line(points[index], pulled[corner], '#7048e8', 1.5));
      }
      if (this.grabbed && this.current) {
        overlay.line(this.grabbed.from, this.current, '#000', 1, [4, 3]);
      }
      this.drawInference(overlay);
    }
  })(editor);
};
