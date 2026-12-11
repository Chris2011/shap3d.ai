// Looking at a terrain: from straight above as a plan – parallel, and back to the view before with the same command –
// and a flight around it, from as high as it is wide; Esc ends it where it started. s3d.terrainView() for scripts.
import * as THREE from 'three';
import type { Instance } from '../../../core/model';
import { Tool, type Editor } from '../../../engine/editor';
import type { GroupHandle, ScriptApi } from '../../../scripting/api';
import { t } from '../../../i18n';
import { boundsOf } from './contours';
import { terrainInstance, terrainOf } from './terrainData';

export const FLY_TOOL = 'terrain.fly';

type CameraState = ReturnType<Editor['viewer']['rig']['getState']>;
/** the view before the plan from above, to go back to */
let beforeTop: { state: CameraState; projection: Editor['ui']['projection'] } | null = null;

/** the box around a terrain, in the model's coordinates */
const boxOf = (editor: Editor | null, terrain: Instance, context = editor?.contextMatrix ?? new THREE.Matrix4()) => {
  const data = terrainOf(terrain.definition)!;
  const { min, max } = boundsOf(data.heights.map((height) => [height]));
  const world = context.clone().multiply(terrain.matrix);
  return new THREE.Box3().setFromPoints(
    [0, data.width].flatMap((x) =>
      [0, data.depth].flatMap((y) => [min[0], max[0]].map((z) => new THREE.Vector3(x, y, z).applyMatrix4(world))),
    ),
  );
};

const selectedTerrain = (editor: Editor) => {
  const [only, more] = editor.selected();
  return only?.kind === 'instance' && !more ? terrainInstance(editor.entities, only.id) : null;
};
export const canView = (editor: Editor) => !!selectedTerrain(editor) || !!beforeTop;
export const isTopView = () => !!beforeTop;

const setProjection = (editor: Editor, projection: Editor['ui']['projection']) => {
  editor.viewer.rig.isOrtho = projection === 'ortho';
  editor.ui.projection = projection;
  editor.viewer.rig.syncOrtho();
};

/** the selected terrain from straight above, parallel – or, when that is what is shown, back to the view before */
export const toggleTopView = (editor: Editor) => {
  const rig = editor.viewer.rig;
  if (beforeTop) {
    const { state, projection } = beforeTop;
    beforeTop = null;
    setProjection(editor, projection);
    rig.applyState(state);
    editor.redraw();
    return;
  }
  const terrain = selectedTerrain(editor);
  if (!terrain) {
    editor.toast(t('terrain.view.select'));
    return;
  }
  beforeTop = { state: rig.getState(), projection: editor.ui.projection };
  setProjection(editor, 'ortho');
  rig.standardView('top', boxOf(editor, terrain));
  editor.redraw();
};

let flying: number | null = null;
/** seconds for one round */
let round = 20;

export const startFlight = (editor: Editor) => {
  flying = selectedTerrain(editor)?.id ?? null;
  if (flying == null) {
    editor.toast(t('terrain.view.select'));
    return;
  }
  editor.setTool(FLY_TOOL);
};

/** where the camera is on the flight around a box, so many turns from the south-west */
const onRound = (box: THREE.Box3, turns: number) => {
  const centre = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  const reach = Math.max(size.x, size.y) * 0.9 + 1;
  const angle = Math.PI * 1.25 + turns * Math.PI * 2;
  return {
    position: centre
      .clone()
      .add(new THREE.Vector3(Math.cos(angle) * reach, Math.sin(angle) * reach, size.z / 2 + reach * 0.55))
      .toArray(),
    target: centre.toArray(),
  };
};

/** the flight: round and round the terrain until a click (which stays there) or Esc (which goes back) */
export class FlyTool extends Tool {
  id = 'fly'; // registered as terrain.fly
  name = 'terrain.view.fly';
  vcbLabel = 'terrain.view.round';
  private frame = 0;
  private started = 0;
  private before: { state: CameraState; projection: Editor['ui']['projection'] } | null = null;

  status() {
    return t('terrain.view.flying', { seconds: round });
  }

  activate() {
    const terrain = terrainInstance(this.editor.entities, flying);
    if (!terrain) {
      this.editor.toast(t('terrain.view.select'));
      this.editor.setTool('select');
      return;
    }
    const box = boxOf(this.editor, terrain);
    this.before = { state: this.editor.viewer.rig.getState(), projection: this.editor.ui.projection };
    setProjection(this.editor, 'persp');
    this.started = performance.now();
    this.editor.setVcb(String(round));
    const fly = (now: number) => {
      const { fov, reflected } = this.editor.viewer.rig.getState();
      this.editor.viewer.rig.applyState({ ...onRound(box, (now - this.started) / 1000 / round), fov, ortho: false, reflected }, false);
      this.editor.redraw();
      this.frame = requestAnimationFrame(fly);
    };
    this.frame = requestAnimationFrame(fly);
  }

  private land() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  deactivate() {
    this.land();
  }

  busy() {
    return !!this.frame;
  }

  /** Esc: back to the view before */
  cancel() {
    if (!this.frame || !this.before) {
      return;
    }
    this.land();
    setProjection(this.editor, this.before.projection);
    this.editor.viewer.rig.applyState(this.before.state);
    // leaving the tool from inside its own cancel would ask it to cancel again
    queueMicrotask(() => this.editor.setTool('select'));
  }

  onDown() {
    this.editor.setTool('select');
  }

  onVcb(text: string) {
    const seconds = Number(text.replace(',', '.').replace(/\s*s$/i, ''));
    if (!(seconds >= 2 && seconds <= 600)) {
      return false;
    }
    // the same place on the round at the new speed
    const turns = (performance.now() - this.started) / 1000 / round;
    round = seconds;
    this.started = performance.now() - turns * round * 1000;
    this.editor.setVcb(String(round));
    this.editor.refreshStatus();
    return true;
  }
}

/**
 * s3d.terrainView – the view on a terrain group: 'top' from straight above, parallel; 'around' from the side at a
 * compass angle (degrees, 0 = from the east, default 225 = from the south-west) and as high as it is wide; returns it
 */
export const terrainView = (api: ScriptApi, terrain: GroupHandle, opts: { view?: 'top' | 'around'; angle?: number } = {}) => {
  const instance = terrain?.inst;
  if (!instance || !terrainOf(instance.definition)) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  const { editor } = api;
  const box = boxOf(editor, instance);
  if (opts.view === 'top') {
    setProjection(editor, 'ortho');
    editor.viewer.rig.standardView('top', box, false);
  } else {
    setProjection(editor, 'persp');
    const { fov, reflected } = editor.viewer.rig.getState();
    const turns = ((opts.angle ?? 225) - 225) / 360;
    editor.viewer.rig.applyState({ ...onRound(box, turns), fov, ortho: false, reflected }, false);
  }
  editor.redraw();
  return terrain;
};
