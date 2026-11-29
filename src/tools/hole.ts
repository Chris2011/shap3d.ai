import * as THREE from 'three';
import { Tool, type PEvt } from '../engine/editor';
import type { Overlay } from '../engine/overlay';
import type { FaceHit } from '../engine/viewer';
import { drillHole, holeName, holeTarget } from '../engine/commands/holes';
import { DEFAULT_HOLE, holeSpec, type HoleSpec } from '../core/holes';
import { parseLength } from '../core/units';
import { t } from '../i18n';

/**
 * The hole tool: a click on a face of a closed group drills a hole there, straight into it – the group becomes a subtract
 * procedure, so the hole can still be moved. Typed: diameter or thread, depth or through, countersink or counterbore
 * (`8;20`, `M6;15`, `5;through;s10`, `6.6;b11x6`).
 */
export class HoleTool extends Tool {
  id = 'hole';
  name = 'tools.hole';
  vcbLabel = 'vcb.hole';
  cursor = 'crosshair';
  /** the next hole – kept while the app runs */
  spec: HoleSpec = { ...DEFAULT_HOLE };
  private hover: FaceHit | null = null;

  status() {
    return t('tools.status.hole', { hole: holeName(this.editor, this.spec) });
  }
  deactivate() {
    this.hover = null;
  }
  private pick(pointer: PEvt) {
    const editor = this.editor;
    const hit = editor.viewer.pickFace(pointer.x, pointer.y, (context) => context.path.length === editor.activePath.length + 1);
    this.hover = hit && holeTarget(editor, hit) ? hit : null;
  }
  onMove(pointer: PEvt) {
    this.pick(pointer);
    this.editor.redraw();
  }
  onDown(pointer: PEvt) {
    if (pointer.button !== 0) {
      return;
    }
    this.pick(pointer);
    const problem = this.hover ? drillHole(this.editor, this.hover, this.spec) : 'holes.errors.noBody';
    if (problem) {
      this.editor.toast(t(problem));
    }
    this.hover = null;
    this.editor.redraw();
  }
  onVcb(text: string) {
    const next = holeSpec(text, this.spec, (value) => parseLength(value, this.editor.model.settings.units));
    if (!next) {
      this.editor.toast(t('holes.errors.typed'));
      return true;
    }
    this.spec = next;
    this.editor.refreshStatus();
    return true;
  }
  cancel() {
    this.hover = null;
    this.editor.redraw();
  }
  /** the hole's circle (and its head's) on the face under the cursor */
  draw(overlay: Overlay) {
    const hit = this.hover;
    if (!hit) {
      return;
    }
    const normal = hit.normal.clone().normalize();
    const helper = Math.abs(normal.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    const across = helper.cross(normal).normalize();
    const other = normal.clone().cross(across);
    const circle = (radius: number) =>
      Array.from({ length: 32 }, (_, index) => {
        const angle = (2 * Math.PI * index) / 32;
        return hit.point
          .clone()
          .addScaledVector(across, radius * Math.cos(angle))
          .addScaledVector(other, radius * Math.sin(angle));
      });
    overlay.polyline(circle(this.spec.diameter / 2), '#1d4ed8', 2, true);
    if (this.spec.head !== 'none') {
      overlay.polyline(circle(this.spec.headDiameter / 2), '#1d4ed8', 1, true);
    }
  }
}
