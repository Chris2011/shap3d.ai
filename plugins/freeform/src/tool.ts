import type { Instance } from '../../../src/core/model';
import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import { freeformOf } from './build';
import { THREE, pluginContext, t } from './runtime';
import { cageHandles, type CageHandle } from './subd';

/**
 * Edit the cage: the selected freeform body shows its control cage – a point, an edge's middle or a face's centre is
 * grabbed with a click and put down with a second one, with the app's inference and arrow-key axis locks, or a typed
 * distance along the way the pointer went. Each move is one undo step (s3d.freeformMove). Esc lets go.
 */
export const EDIT_TOOL = 'freeform.edit';

/** how close (px) the pointer must come to a handle to take it */
const REACH = 12;
const MARKER = { point: 'endpoint', edge: 'midpoint', face: 'face' } as const;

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
    grabbed: { handle: CageHandle; from: InstanceType<typeof THREE.Vector3> } | null = null;
    current: InstanceType<typeof THREE.Vector3> | null = null;

    status() {
      return t(!this.target ? 'freeform.tool.select' : this.grabbed ? 'freeform.tool.place' : 'freeform.tool.grab');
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
    private handleAt(pointer: { x: number; y: number }) {
      let best: { handle: CageHandle; at: InstanceType<typeof THREE.Vector3>; distance: number } | null = null;
      for (const { handle, at } of this.handles()) {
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
        if (found) {
          this.grabbed = { handle: found.handle, from: found.at };
          this.current = found.at.clone();
        }
        editor.redraw();
        return;
      }
      this.moveTo(this.pick(event, this.grabbed.from).point);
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
      const { handle, from } = this.grabbed!;
      const toBody = this.world().invert();
      const delta = point.clone().applyMatrix4(toBody).sub(from.clone().applyMatrix4(toBody));
      this.grabbed = null;
      this.current = null;
      const result = context.script.run(
        `s3d.freeformMove(${this.target!.id}, ${JSON.stringify(handle.points)}, ${JSON.stringify(delta.toArray())});`,
      );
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
      const moving = new Set(this.grabbed?.handle.points ?? []);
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
      if (this.grabbed && this.current) {
        overlay.line(this.grabbed.from, this.current, '#000', 1, [4, 3]);
      }
      this.drawInference(overlay);
    }
  })(editor);
};
