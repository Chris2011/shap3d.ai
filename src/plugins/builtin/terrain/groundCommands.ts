// Two ways to change a terrain's ground that typed values make again, as one undo step: a plateau – a rectangle of two
// clicks, level at the first one's height – and a quake, random variation all over. s3d.terrainPlateau() and
// s3d.terrainQuake() for scripts.
import * as THREE from 'three';
import { parseLengthList } from '../../../core/units';
import { Tool, type Editor, type PEvt } from '../../../engine/editor';
import type { Overlay } from '../../../engine/overlay';
import type { GroupHandle, ScriptApi, Pt } from '../../../scripting/api';
import { toVec } from '../../../scripting/points';
import { PointTool } from '../../../tools/base';
import { t } from '../../../i18n';
import { surfaceHeight } from './drape';
import { crossesFence, quakeHeights, slopeHeight } from './raise';
import { gradeRoad } from './road';
import { stampHeights, type Point2, type StampMode } from './stamp';
import { rebuild } from './stampCommand';
import { surfaceGrid, terrainInstance, terrainOf, TERRAIN_PLUGIN, type TerrainData } from './terrainData';

export const PLATEAU_TOOL = 'terrain.plateau';
export const QUAKE_TOOL = 'terrain.quake';
const PLATEAU = 'terrain.plateau.command';
const QUAKE = 'terrain.quake.command';

let chosenId: number | null = null;
/** the plateau's height over the first click and the slope beside it */
const plateauSize = { rise: 0, side: 2 };
/** how far the quake moves the ground at most, and how far apart its bumps are */
const quakeSize = { amount: 0.5, spread: 5 };

/** what the terrain holds now – to see later whether it is still that */
const stateOf = (editor: Editor, id: number | null): unknown =>
  terrainInstance(editor.entities, id)?.definition.pluginData?.[TERRAIN_PLUGIN];
/** is what a step of this name `made` of the terrain still what it is? */
export const unchangedTerrain = (editor: Editor, id: number | null, label: string, made: unknown) =>
  made !== undefined && stateOf(editor, id) === made && editor.ui.undoLabel === label;

/**
 * Changes a terrain in an undo step – in the place of the one before when what that `made` is still there. Gives what
 * it made, for the next time.
 */
export const changeTerrain = (
  editor: Editor,
  id: number | null,
  label: string,
  made: unknown,
  next: (data: TerrainData) => TerrainData,
) => {
  if (unchangedTerrain(editor, id, label, made)) {
    editor.undo();
  }
  const terrain = terrainInstance(editor.entities, id);
  const data = terrain && terrainOf(terrain.definition);
  if (data) {
    const changed = next(data);
    editor.commit(label, () => rebuild(editor, terrain, changed, changed.heights));
  }
  return stateOf(editor, id);
};

/** the ground level within the rectangle between two corners (the terrain's x/y), at the first one's height */
const plateau = (data: TerrainData, [ax, ay]: Point2, [bx, by]: Point2, size: typeof plateauSize, mode: StampMode, height?: number) => {
  const grid = surfaceGrid(data);
  const outline: Point2[] = [
    [ax, ay],
    [bx, ay],
    [bx, by],
    [ax, by],
  ];
  return stampHeights(data.heights, grid, [outline], (height ?? surfaceHeight(grid, ax, ay)) + size.rise, size.side, mode);
};

const selectedTerrainId = (editor: Editor) => {
  const [only, more] = editor.selected();
  return only?.kind === 'instance' && !more ? (terrainInstance(editor.entities, only.id)?.id ?? null) : null;
};
export const canChangeGround = (editor: Editor) => selectedTerrainId(editor) != null;

const start = (tool: string) => (editor: Editor) => {
  chosenId = selectedTerrainId(editor);
  if (chosenId == null) {
    editor.toast(t('terrain.raise.select'));
    return;
  }
  editor.setTool(tool);
};
export const startPlateau = start(PLATEAU_TOOL);
export const startQuake = start(QUAKE_TOOL);

/** two lengths typed as "1; 2" into `size` – one left out stays; false when that is not what was typed */
const typeSizes = (editor: Editor, text: string, size: Record<string, number>, allowed: (next: number[]) => boolean) => {
  const typed = parseLengthList(text, editor.model.settings.units);
  const keys = Object.keys(size);
  const next = keys.map((key, index) => typed[index] ?? size[key]);
  if (typed.length > keys.length || typed.every((value) => value == null) || !allowed(next)) {
    return false;
  }
  keys.forEach((key, index) => (size[key] = next[index]));
  return true;
};
const sizeText = (editor: Editor, size: Record<string, number>) =>
  Object.values(size)
    .map((value) => editor.fmt(value))
    .join('; ');

/** click two corners; typed sizes change the plateau made last, or the next one */
export class PlateauTool extends PointTool {
  id = 'plateau'; // registered as terrain.plateau
  name = PLATEAU;
  cursor = 'crosshair';
  vcbLabel = 'terrain.plateau.sizes';
  /** the first corner, in the terrain's coordinates */
  private first: Point2 | null = null;
  private last: { corners: [Point2, Point2]; made: unknown } | null = null;

  private get terrain() {
    return terrainInstance(this.editor.entities, chosenId);
  }
  /** the pointer's place in the terrain's x/y */
  private place(): Point2 | null {
    const { terrain } = this;
    if (!terrain || !this.inference) {
      return null;
    }
    const { x, y } = this.editor.toLocal(this.inference.point).applyMatrix4(terrain.matrix.clone().invert());
    return [x, y];
  }

  status() {
    return t(this.first ? 'terrain.plateau.second' : 'terrain.plateau.first');
  }

  activate() {
    this.first = this.last = null;
    if (!this.terrain) {
      this.editor.toast(t('terrain.raise.select'));
      this.editor.setTool('select');
      return;
    }
    this.editor.setVcb(sizeText(this.editor, plateauSize));
  }

  busy() {
    return !!this.first;
  }

  cancel() {
    this.first = null;
  }

  onMove(event: PEvt) {
    this.pick(event, null);
    this.editor.redraw();
  }

  onDown(event: PEvt) {
    if (event.button !== 0) {
      return;
    }
    this.pick(event, null);
    const place = this.place();
    if (!place) {
      return;
    }
    if (this.first) {
      const corners: [Point2, Point2] = [this.first, place];
      this.first = null;
      this.last = { corners, made: undefined };
      this.make();
    } else {
      this.first = place;
    }
    this.editor.refreshStatus();
    this.editor.redraw();
  }

  private make() {
    const last = this.last!;
    last.made = changeTerrain(this.editor, chosenId, PLATEAU, last.made, (data) => ({
      ...data,
      heights: plateau(data, ...last.corners, plateauSize, 'flare'),
    }));
  }

  onVcb(text: string) {
    if (!typeSizes(this.editor, text, plateauSize, ([, side]) => side >= 0)) {
      return false;
    }
    if (this.last && unchangedTerrain(this.editor, chosenId, PLATEAU, this.last.made)) {
      this.make();
    }
    this.editor.setVcb(sizeText(this.editor, plateauSize));
    return true;
  }

  draw(overlay: Overlay) {
    this.drawInference(overlay);
    const { terrain, first } = this;
    const place = this.place();
    if (!terrain || !first || !place) {
      return;
    }
    const z = surfaceHeight(surfaceGrid(terrainOf(terrain.definition)!), ...first) + plateauSize.rise;
    const toWorld = this.editor.contextMatrix.multiply(terrain.matrix);
    const corners = [first, [place[0], first[1]], place, [first[0], place[1]]];
    overlay.polyline(
      corners.map(([x, y]) => new THREE.Vector3(x, y, z).applyMatrix4(toWorld)),
      '#2e9b4b',
      2,
      true,
    );
  }
}

/** shakes the terrain as it starts; typed sizes shake it anew, in the place of that */
export class QuakeTool extends Tool {
  id = 'quake'; // registered as terrain.quake
  name = QUAKE;
  vcbLabel = 'terrain.quake.sizes';
  private made: unknown;

  status() {
    return t('terrain.quake.status');
  }

  activate() {
    this.made = undefined;
    if (!terrainInstance(this.editor.entities, chosenId)) {
      this.editor.toast(t('terrain.raise.select'));
      this.editor.setTool('select');
      return;
    }
    this.shake();
  }

  private shake() {
    const seed = Math.floor(Math.random() * 1000);
    this.made = changeTerrain(this.editor, chosenId, QUAKE, this.made, (data) => ({
      ...data,
      heights: quakeHeights(data.heights, surfaceGrid(data), quakeSize.amount, quakeSize.spread, seed),
    }));
    this.editor.setVcb(sizeText(this.editor, quakeSize));
  }

  onDown() {
    this.editor.setTool('select');
  }

  onVcb(text: string) {
    if (!typeSizes(this.editor, text, quakeSize, ([amount, spread]) => amount >= 0 && spread > 0)) {
      return false;
    }
    this.shake();
    return true;
  }
}

const dataOf = (terrain: GroupHandle) => {
  const data = terrain?.inst && terrainOf(terrain.inst.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  return data;
};

/** s3d.terrainPlateau – a terrain level within the rectangle between two corners; returns the terrain */
export const terrainPlateau = (
  api: ScriptApi,
  terrain: GroupHandle,
  corner: Pt,
  opposite: Pt,
  opts: { height?: number | string; side?: number | string; mode?: StampMode } = {},
) => {
  const data = dataOf(terrain);
  const toTerrain = terrain.inst.matrix.clone().invert();
  const [a, b] = [corner, opposite].map((point): Point2 => {
    const { x, y } = toVec(point).applyMatrix4(toTerrain);
    return [x, y];
  });
  const side = opts.side != null ? api.length(opts.side) : 2;
  const height = opts.height != null ? new THREE.Vector3(0, 0, api.length(opts.height)).applyMatrix4(toTerrain).z : undefined;
  rebuild(api.editor, terrain.inst, data, plateau(data, a, b, { rise: 0, side }, opts.mode === 'blend' ? 'blend' : 'flare', height));
  return terrain;
};

/** s3d.terrainQuake – a terrain's ground varied at random, by `amount` up or down at most; returns the terrain */
export const terrainQuake = (
  api: ScriptApi,
  terrain: GroupHandle,
  amount: number | string = 0.5,
  opts: { size?: number | string; seed?: number } = {},
) => {
  const data = dataOf(terrain);
  const spread = opts.size != null ? api.length(opts.size) : 5;
  if (!(spread > 0)) {
    throw new Error(t('terrain.quake.sizes'));
  }
  rebuild(api.editor, terrain.inst, data, quakeHeights(data.heights, surfaceGrid(data), api.length(amount), spread, opts.seed ?? 1));
  return terrain;
};

/**
 * s3d.terrainSlope – a terrain's ground sloping evenly between two points, at their heights: `width` wide, going back to
 * its own beside that over `side`, but not beyond a fence (a line of points, or several); returns the terrain
 */
export const terrainSlope = (
  api: ScriptApi,
  terrain: GroupHandle,
  from: Pt,
  to: Pt,
  opts: { width?: number | string; side?: number | string; fence?: Pt[] | Pt[][] } = {},
) => {
  const data = dataOf(terrain);
  const toTerrain = terrain.inst.matrix.clone().invert();
  const local = (point: Pt) => toVec(point).applyMatrix4(toTerrain).toArray() as [number, number, number];
  const [a, b] = [local(from), local(to)];
  const width = opts.width != null ? api.length(opts.width) : 5,
    side = opts.side != null ? api.length(opts.side) : 2;
  // one line of points or several – a point is an array too, of numbers
  const first = opts.fence?.[0];
  const several = Array.isArray(first) && typeof first[0] !== 'number';
  const lines = (opts.fence ? (several ? opts.fence : [opts.fence]) : []) as Pt[][];
  const fence = lines.map((line) => line.map((point): Point2 => [local(point)[0], local(point)[1]]));
  const grid = surfaceGrid(data);
  const heights = gradeRoad(data.heights, grid, [a, b], width / 2, side).map((height, index) => {
    const x = (index % (data.columns + 1)) * grid.cellX,
      y = Math.floor(index / (data.columns + 1)) * grid.cellY;
    // seen from the middle of the slope
    const along = slopeHeight([a[0], a[1], 0], [b[0], b[1], 1], x, y);
    const axis: Point2 = [a[0] + (b[0] - a[0]) * along, a[1] + (b[1] - a[1]) * along];
    return crossesFence(axis, [x, y], fence) ? data.heights[index] : height;
  });
  rebuild(api.editor, terrain.inst, data, heights);
  return terrain;
};
