// The scatter brush: paint trees – or any groups and components selected together with the terrain – over it, and with
// Shift wipe them away again; a stroke is one undo step. Typed sizes are the brush's and how far apart things stand.
// s3d.terrainScatter() for scripts.
import * as THREE from 'three';
import { parseLengthList } from '../../../core/units';
import { Tool, type Editor, type PEvt } from '../../../engine/editor';
import type { Overlay } from '../../../engine/overlay';
import { GroupHandle, type ScriptApi, type Pt } from '../../../scripting/api';
import { toVec } from '../../../scripting/points';
import { t } from '../../../i18n';
import { boundsOf } from './contours';
import { surfaceHeight } from './drape';
import { terrainAndOthers } from './maskCommand';
import { randomFrom, rayOnGround, scatterAround, scatterOver } from './scatter';
import { changeScatter, groundFor, isScatter, scatterOf, sourceFrom, standing, type Source } from './scattered';
import type { Point2 } from './stamp';
import { surfaceGrid, terrainInstance, terrainOf } from './terrainData';

export const SCATTER_TOOL = 'terrain.scatter';
const LABEL = 'terrain.scatter.command';

/** the brush's radius and the distance between things */
const size = { radius: 5, spacing: 4 };
let chosen: { id: number; sources: Source[] } | null = null;

/** a terrain alone, or with the groups and components to scatter over it */
export const canScatter = (editor: Editor) => {
  const selected = terrainAndOthers(editor);
  return !!selected && selected.others.every(({ kind }) => kind === 'instance');
};

export const startScatter = (editor: Editor) => {
  const selected = terrainAndOthers(editor);
  if (!selected) {
    editor.toast(t('terrain.scatter.select'));
    return;
  }
  const instances = selected.others.flatMap(({ kind, id }) => (kind === 'instance' ? [editor.entities.instances.get(id)!] : []));
  editor.setTool('select');
  chosen = { id: selected.terrain.id, sources: instances.filter((instance) => !isScatter(instance)).map(sourceFrom) };
  editor.setTool(SCATTER_TOOL);
};

export class ScatterTool extends Tool {
  id = 'scatter'; // registered as terrain.scatter
  name = LABEL;
  cursor = 'crosshair';
  vcbLabel = 'terrain.scatter.sizes';
  private here: Point2 | null = null;
  private shift = false;
  /** the stroke being made: places to add, things to remove */
  private stroke: { add: Point2[]; remove: Set<number>; last: Point2 } | null = null;

  private get terrain() {
    return terrainInstance(this.editor.entities, chosen?.id);
  }

  status() {
    return t('terrain.scatter.status');
  }

  activate() {
    this.here = this.stroke = null;
    if (!this.terrain) {
      this.editor.toast(t('terrain.scatter.select'));
      this.editor.setTool('select');
      return;
    }
    this.showSizes();
  }

  deactivate() {
    this.stroke = null;
  }

  busy() {
    return !!this.stroke;
  }

  cancel() {
    this.stroke = null;
    this.editor.redraw();
  }

  private showSizes() {
    this.editor.setVcb(`${this.editor.fmt(size.radius)}; ${this.editor.fmt(size.spacing)}`);
  }

  /** the pointer's place on the ground, in the terrain's x/y – what already stands there does not get in the way */
  private find({ x, y }: { x: number; y: number }): Point2 | null {
    const { terrain } = this;
    const data = terrain && terrainOf(terrain.definition);
    if (!data) {
      return null;
    }
    const { origin, direction } = this.editor.viewer
      .ray(x, y)
      .clone()
      .applyMatrix4(this.editor.contextMatrix.multiply(terrain.matrix).invert());
    const grid = surfaceGrid(data);
    const { min, max } = boundsOf(data.heights.map((height) => [height]));
    const hit = rayOnGround(
      origin.toArray(),
      direction.toArray(),
      { width: data.width, depth: data.depth, low: min[0], high: max[0] },
      (px, py) => surfaceHeight(grid, px, py),
    );
    return hit && [hit[0], hit[1]];
  }

  onMove(event: PEvt) {
    this.shift = event.shift;
    this.here = this.find(event);
    if (this.stroke && this.here) {
      const [x, y] = this.stroke.last;
      if (Math.hypot(this.here[0] - x, this.here[1] - y) > size.radius / 4) {
        this.dab(this.here);
      }
    }
    this.editor.redraw();
  }

  onDown(event: PEvt) {
    this.shift = event.shift;
    this.here = this.find(event);
    if (event.button === 0 && this.here) {
      this.stroke = { add: [], remove: new Set(), last: this.here };
      this.dab(this.here);
      this.editor.redraw();
    }
  }

  private dab(here: Point2) {
    const terrain = this.terrain!;
    const stroke = this.stroke!;
    stroke.last = here;
    const scatter = scatterOf(this.editor.entities, terrain.id);
    const there = scatter ? standing(terrain, scatter).filter(({ thing }) => !stroke.remove.has(thing.id)) : [];
    if (this.shift) {
      const near = (x: number, y: number) => Math.hypot(x - here[0], y - here[1]) <= size.radius;
      there.filter(({ at }) => near(at.x, at.y)).forEach(({ thing }) => stroke.remove.add(thing.id));
      stroke.add = stroke.add.filter(([x, y]) => !near(x, y));
    } else {
      const taken = [...there.map(({ at }): Point2 => [at.x, at.y]), ...stroke.add];
      stroke.add.push(...scatterAround(here, size.radius, size.spacing, taken, Math.random, groundFor(terrain)));
    }
  }

  onUp() {
    const { stroke, terrain, editor } = this;
    this.stroke = null;
    if (stroke && terrain && (stroke.add.length || stroke.remove.size)) {
      const { sources } = chosen!;
      editor.commit(LABEL, () => {
        changeScatter(editor.model, editor.entities, terrain, { sources, ...stroke }, Math.random);
      });
    }
    editor.redraw();
  }

  onKey(event: KeyboardEvent, down: boolean) {
    if (event.key === 'Shift') {
      this.shift = down;
      this.editor.redraw();
    } else if (down && (event.key === '[' || event.key === ']')) {
      size.radius = Math.max(0.2, size.radius * (event.key === ']' ? 1.2 : 1 / 1.2));
      this.showSizes();
      this.editor.redraw();
      return true;
    }
    return false;
  }

  onVcb(text: string) {
    const [radius, spacing, more] = parseLengthList(text, this.editor.model.settings.units);
    const next = { radius: radius ?? size.radius, spacing: spacing ?? size.spacing };
    if (more !== undefined || (radius == null && spacing == null) || next.radius <= 0 || next.spacing < 0.05) {
      return false;
    }
    Object.assign(size, next);
    this.showSizes();
    return true;
  }

  draw(overlay: Overlay) {
    const { terrain, here, stroke } = this;
    const data = terrain && terrainOf(terrain.definition);
    if (!data) {
      return;
    }
    const grid = surfaceGrid(data);
    const toWorld = this.editor.contextMatrix.multiply(terrain.matrix);
    const at = (x: number, y: number, over: number) => new THREE.Vector3(x, y, surfaceHeight(grid, x, y) + over).applyMatrix4(toWorld);
    const [green, red] = ['#2e9b4b', '#c62828'];
    if (here) {
      const ring = Array.from({ length: 48 }, (_, n) => {
        const angle = (n / 48) * Math.PI * 2;
        return at(here[0] + Math.cos(angle) * size.radius, here[1] + Math.sin(angle) * size.radius, 0.05);
      });
      overlay.polyline(ring, this.shift ? red : green, 2, true);
    }
    const mark = (x: number, y: number, color: string) => overlay.line(at(x, y, 0), at(x, y, size.spacing / 2), color, 3);
    stroke?.add.forEach(([x, y]) => mark(x, y, green));
    if (stroke?.remove.size) {
      const scatter = scatterOf(this.editor.entities, terrain.id);
      for (const { thing, at: foot } of scatter ? standing(terrain, scatter) : []) {
        if (stroke.remove.has(thing.id)) {
          mark(foot.x, foot.y, red);
        }
      }
    }
  }
}

/**
 * s3d.terrainScatter – groups scattered over a terrain, or simple trees for null: all over it, or within `radius` of a
 * point; returns the group that holds them
 */
export const terrainScatter = (
  api: ScriptApi,
  terrain: GroupHandle,
  things: GroupHandle | GroupHandle[] | null = null,
  opts: { at?: Pt; radius?: number | string; spacing?: number | string; seed?: number } = {},
) => {
  const instance = terrain?.inst;
  const data = instance && terrainOf(instance.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  const spacing = opts.spacing != null ? api.length(opts.spacing) : 4,
    radius = opts.radius != null ? api.length(opts.radius) : 5;
  if (!(spacing >= 0.05) || !(radius > 0)) {
    throw new Error(t('terrain.scatter.sizes'));
  }
  const entities = terrain.parent;
  const random = randomFrom(opts.seed ?? 1);
  const before = scatterOf(entities, instance.id);
  const taken = before ? standing(instance, before).map(({ at }): Point2 => [at.x, at.y]) : [];
  let add: Point2[];
  if (opts.at) {
    const { x, y } = toVec(opts.at).applyMatrix4(instance.matrix.clone().invert());
    add = scatterAround([x, y], radius, spacing, taken, random, groundFor(instance));
  } else {
    add = scatterOver(data.width, data.depth, spacing, taken, random, groundFor(instance));
  }
  const sources = (Array.isArray(things) ? things : things ? [things] : []).map(({ inst }) => sourceFrom(inst));
  const scatter = changeScatter(api.editor.model, entities, instance, { sources, add, remove: new Set() }, random);
  if (!scatter) {
    throw new Error(t('terrain.scatter.noRoom'));
  }
  return new GroupHandle(api, entities, scatter);
};
