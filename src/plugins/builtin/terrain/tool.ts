import * as THREE from 'three';
import { Tool, type PEvt } from '../../../engine/editor';
import type { Overlay } from '../../../engine/overlay';
import {
  terrainUi,
  session,
  openTerrain,
  applyTerrain,
  hitTerrain,
  toGrid,
  gridHeight,
  gridToWorld,
  dab,
  syncGeometry,
  pushUndo,
  undoStroke,
  canRefineHere,
  setSlope,
  setFence,
} from './session';
import { formatNumber, t } from '../../../i18n';

const MODE_COLOR: Record<string, string> = {
  raise: '#2e9b4b',
  lower: '#c62828',
  smooth: '#1f6fbf',
  flatten: '#8a5300',
  rough: '#7b4bb3',
  refine: '#00838f',
  slope: '#c0651a',
  fence: '#d81b60',
};
/** name of a brush mode in the current language */
const modeName = (mode: string) => t(`terrain.modes.${mode}`);

/** Sculpt brush for terrain ("Sandkiste"): hold the mouse to raise/lower, Shift inverts. */
export class TerrainTool extends Tool {
  id = 'sandbox'; // registered as terrain.sandbox
  name = 'terrain.plugin.toolName';
  cursor = 'crosshair';
  private hit: THREE.Vector3 | null = null;
  private down = false;
  private shift = false;
  private target = 0;
  private last = 0;
  private raf = 0;
  private leaving = false;
  /** the line being drawn: the slope brush's, or a piece of fence (grid coordinates and height) */
  private line: THREE.Vector3[] | null = null;

  status() {
    if (!session()) {
      return t('terrain.tool.start');
    }
    const { mode } = terrainUi.brush;
    if (mode === 'fence' || mode === 'slope') {
      return t(`terrain.tool.${mode}`);
    }
    return t('terrain.tool.sculpt', { mode: modeName(terrainUi.brush.mode) });
  }
  activate() {
    if (!session()) {
      openTerrain(this.editor);
    }
  }
  deactivate() {
    this.stop();
    // switching to another tool keeps the work: the terrain is applied
    if (session() && !this.leaving) {
      this.leaving = true;
      try {
        applyTerrain(false);
      } finally {
        this.leaving = false;
      }
    }
  }

  onMove(pointer: PEvt) {
    this.shift = pointer.shift;
    this.hit = hitTerrain(pointer.x, pointer.y);
    const end = this.line?.[this.line.length - 1];
    const here = this.hit && this.place(this.hit);
    if (!end || !here) {
      return;
    }
    if (terrainUi.brush.mode === 'slope') {
      this.line = [this.line![0], here];
    } else if (end.distanceTo(here) > Math.max(session()!.data.width, session()!.data.depth) / 200) {
      this.line!.push(here);
    }
    this.editor.redraw();
  }
  /** a point on the terrain as the brush takes it: in the grid's coordinates, at the ground's height */
  private place(hit: THREE.Vector3) {
    const { x, y } = toGrid(hit);
    return new THREE.Vector3(x, y, gridHeight(x, y));
  }
  onDown(pointer: PEvt) {
    if (pointer.button !== 0 || !session()) {
      return;
    }
    this.hit = hitTerrain(pointer.x, pointer.y);
    if (!this.hit) {
      return;
    }
    this.shift = pointer.shift;
    const { mode } = terrainUi.brush;
    // the slope brush needs a line first – Shift gives it another one
    if (mode === 'fence' || (mode === 'slope' && (pointer.shift || !session()!.slope))) {
      this.line = [this.place(this.hit)];
      return;
    }
    this.down = true;
    pushUndo();
    const startCell = toGrid(this.hit);
    this.target = gridHeight(startCell.x, startCell.y);
    if (terrainUi.brush.mode === 'refine' && !canRefineHere()) {
      this.editor.toast(t('terrain.refine.brushLimit'));
    }
    this.last = performance.now();
    const loop = () => {
      if (!this.down) {
        return;
      }
      const now = performance.now();
      const elapsed = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      // the surface moves under the cursor – re-pick every frame
      const hit = hitTerrain(this.editor.mouse.x, this.editor.mouse.y);
      if (hit) {
        this.hit = hit;
      }
      if (this.hit) {
        const cell = toGrid(this.hit);
        if (dab(cell.x, cell.y, elapsed, this.shift, this.target)) {
          syncGeometry();
        }
      }
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }
  onUp() {
    const { line } = this;
    // a click alone is no line
    if (line && line.length > 1) {
      if (terrainUi.brush.mode === 'slope') {
        setSlope([line[0], line[1]]);
      } else {
        setFence(line.map(({ x, y }) => [x, y]));
      }
    }
    this.stop();
    this.editor.refreshStatus();
    this.editor.redraw();
  }
  private stop() {
    this.down = false;
    this.line = null;
    cancelAnimationFrame(this.raf);
  }
  busy() {
    return this.down || !!this.line;
  }
  cancel() {
    this.stop();
  }

  onKey(keyEvent: KeyboardEvent, isDown: boolean): boolean {
    if (keyEvent.key === 'Shift') {
      this.shift = isDown;
      this.editor.redraw();
      return false;
    }
    if (!isDown || !session()) {
      return false;
    }
    const brush = terrainUi.brush;
    if (keyEvent.key === '[' || keyEvent.key === ']') {
      brush.radius = +Math.max(0.2, brush.radius * (keyEvent.key === ']' ? 1.2 : 1 / 1.2)).toFixed(2);
      this.editor.redraw();
      return true;
    }
    if ((keyEvent.ctrlKey || keyEvent.metaKey) && keyEvent.key.toLowerCase() === 'z') {
      undoStroke();
      return true;
    }
    if (keyEvent.key === 'Enter' || keyEvent.key === 'Escape') {
      applyTerrain();
      return true;
    }
    const modes: Record<string, typeof brush.mode> = {
      '1': 'raise',
      '2': 'lower',
      '3': 'smooth',
      '4': 'flatten',
      '5': 'rough',
      '6': 'refine',
      '7': 'slope',
      '8': 'fence',
    };
    if (modes[keyEvent.key]) {
      brush.mode = modes[keyEvent.key];
      this.editor.refreshStatus();
      return true;
    }
    return false;
  }

  draw(overlay: Overlay) {
    const brush = terrainUi.brush;
    if (session()) {
      this.drawLines(overlay);
    }
    if (!session() || !this.hit || brush.mode === 'fence' || this.line) {
      return;
    }
    const center = toGrid(this.hit);
    let mode = brush.mode;
    if (this.shift && mode === 'raise') {
      mode = 'lower';
    } else if (this.shift && mode === 'lower') {
      mode = 'raise';
    }
    const col = MODE_COLOR[mode];
    // brush ring follows the ground
    const ring: THREE.Vector3[] = [];
    for (let k = 0; k < 48; k++) {
      const angle = (k / 48) * Math.PI * 2;
      const x = center.x + Math.cos(angle) * brush.radius,
        y = center.y + Math.sin(angle) * brush.radius;
      ring.push(gridToWorld(x, y, gridHeight(x, y) + 0.02));
    }
    overlay.polyline(ring, col, 2, true);
    const inner: THREE.Vector3[] = [];
    for (let k = 0; k < 24; k++) {
      const angle = (k / 24) * Math.PI * 2;
      const x = center.x + Math.cos(angle) * brush.radius * 0.5,
        y = center.y + Math.sin(angle) * brush.radius * 0.5;
      inner.push(gridToWorld(x, y, gridHeight(x, y) + 0.02));
    }
    overlay.polyline(inner, col, 1, true, [3, 3]);
    const centre = gridToWorld(center.x, center.y, gridHeight(center.x, center.y));
    overlay.line(centre, centre.clone().add(new THREE.Vector3(0, 0, mode === 'lower' ? -brush.radius * 0.4 : brush.radius * 0.4)), col, 2);
    const screenPos = overlay.screen(centre);
    if (screenPos) {
      overlay.tooltip(
        screenPos.x,
        screenPos.y,
        t('terrain.tool.tooltip', {
          mode: modeName(mode),
          size: this.editor.fmt(brush.radius * 2),
          height: this.editor.fmt(gridHeight(center.x, center.y)),
        }),
      );
    }
  }

  /** the fence and the slope brush's line, lying on the ground */
  private drawLines(overlay: Overlay) {
    const { slope, fence } = session()!;
    const { mode } = terrainUi.brush;
    const onGround = (points: { x: number; y: number }[]) =>
      points.slice(0, -1).flatMap((point, index) => {
        const next = points[index + 1];
        const parts = Math.max(1, Math.ceil(Math.hypot(next.x - point.x, next.y - point.y) / (terrainUi.brush.radius / 8)));
        return Array.from({ length: parts + 1 }, (_, part) => {
          const x = point.x + ((next.x - point.x) * part) / parts,
            y = point.y + ((next.y - point.y) * part) / parts;
          return gridToWorld(x, y, gridHeight(x, y) + 0.04);
        });
      });
    const lines = fence.map((line) => line.map(([x, y]) => ({ x, y })));
    if (this.line && mode === 'fence') {
      lines.push(this.line);
    }
    for (const line of lines) {
      overlay.polyline(onGround(line), MODE_COLOR.fence, terrainUi.useFence ? 3 : 1, false, terrainUi.useFence ? undefined : [4, 4]);
    }
    const [from, to] = (this.line ?? slope ?? []) as THREE.Vector3[];
    if (mode === 'slope' && to) {
      const [start, end] = [from, to].map(({ x, y, z }) => gridToWorld(x, y, z + 0.04));
      overlay.line(start, end, MODE_COLOR.slope, 3);
      const screen = overlay.screen(end);
      const run = Math.hypot(to.x - from.x, to.y - from.y);
      if (screen && run > 1e-6) {
        const percent = Math.round((Math.abs(to.z - from.z) / run) * 1000) / 10;
        overlay.tooltip(screen.x, screen.y, t('terrain.tool.grade', { percent: formatNumber(percent, { maximumFractionDigits: 1 }) }));
      }
    }
  }
}
