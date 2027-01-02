import type { Scene, StyleSettings } from '../../core/document';
import { CameraRig } from '../../engine/camera';
import { newId } from '../../core/model';
import { parseExpression } from '../../core/units';
import { isVariableName } from '../../core/variables';
import { applyVariables } from '../../core/variableProcedures';
import { t } from '../../i18n';
import { isQuality, QUALITY_LEVELS, viewQuality, type ViewQuality } from '../../engine/viewQuality';
import { toVec, type Pt } from '../points';
import { ScriptRoundSolids } from './scriptRoundSolids';
import { recordParametricShapes } from '../parametric';

/** what a scene made by a script shows – without a camera: the one it has, a new scene the view 'iso' */
export interface SceneOptions {
  /** a standard view with the whole model, as it is now, in it */
  view?: 'top' | 'front' | 'back' | 'left' | 'right' | 'iso' | 'bottom';
  /** or the camera's place and what it looks at */
  position?: Pt;
  target?: Pt;
  fov?: number;
  /** parallel projection */
  ortho?: boolean;
  /** tags hidden in the scene – without it those hidden now */
  hidden?: string[];
}

/**
 * The `s3d` object available to scripts. Units are meters unless strings like "50cm" are used.
 * Built in layers (base, groups, sketch, solids, round solids); this last one adds guides, dimensions, labels, camera, view, shadows, style and quality.
 */
export class ScriptApi extends ScriptRoundSolids {
  /** a quality level the script asked for – set on the main thread when the script is done */
  wantedQuality?: ViewQuality;
  private cameraAfter: (() => void) | null = null;
  guide(point: Pt, dir?: Pt) {
    if (dir) {
      this.editor.model.guides.push({ id: newId(), kind: 'line', point: toVec(point), direction: toVec(dir).normalize() });
    } else {
      this.editor.model.guides.push({ id: newId(), kind: 'point', point: toVec(point) });
    }
  }
  dimension(fromPoint: Pt, toPoint: Pt, offset: Pt = [0, -0.5, 0]) {
    this.editor.model.dimensions.push({ id: newId(), start: toVec(fromPoint), end: toVec(toPoint), offset: toVec(offset) });
  }
  label(point: Pt, text: string, offset: Pt = [0.5, 0.5, 0.8]) {
    this.editor.model.labels.push({ id: newId(), point: toVec(point), text, offset: toVec(offset) });
  }
  // ---------------- view ----------------
  camera(pos: Pt, target: Pt, fov?: number) {
    const rig = this.editor.viewer.rig;
    this.cameraAfter = () =>
      rig.applyState({ position: toVec(pos).toArray(), target: toVec(target).toArray(), fov: fov ?? rig.persp.fov, ortho: rig.isOrtho });
  }
  /**
   * The model's variable `name` (with or without #): set to `value` (a number in metres or a text like '240 mm' or
   * '#wand * 2') – what uses it is built again – or, without a value, read. Returns its value: metres for a length,
   * else the plain number.
   */
  variable(name: string, value?: number | string): number {
    const bare = name.replace(/^#/, '');
    const variables = this.editor.model.variables;
    const found = variables.find((variable) => variable.name === bare);
    if (value !== undefined) {
      if (!isVariableName(bare)) {
        throw new Error(t('variables.badName', { name }));
      }
      const text = typeof value === 'number' ? `${value} m` : value.trim();
      const before = found?.value;
      if (found) {
        found.value = text;
      } else {
        variables.push({ name: bare, value: text });
      }
      if (!parseExpression(`#${bare}`, this.editor.model.settings.units)) {
        // back as it was
        if (found) {
          found.value = before!;
        } else {
          variables.pop();
        }
        throw new Error(t('variables.invalid', { value: text }));
      }
      const [error] = applyVariables(this.editor.model, this.editor.model.settings.units);
      if (error) {
        throw new Error(t(error));
      }
    } else if (!found) {
      throw new Error(t('script.errors.variableUnknown', { name: bare }));
    }
    return parseExpression(`#${bare}`, this.editor.model.settings.units)!.value;
  }
  /** the model's variables: name and expression */
  variables() {
    return this.editor.model.variables.map((variable) => ({ ...variable }));
  }
  /** a variable taken away – what used it keeps its last value */
  removeVariable(name: string) {
    const bare = name.replace(/^#/, '');
    this.editor.model.variables = this.editor.model.variables.filter((variable) => variable.name !== bare);
  }
  zoomExtents() {
    this.cameraAfter = () => this.editor.zoomExtents();
  }
  view(name: 'top' | 'front' | 'back' | 'left' | 'right' | 'iso' | 'bottom') {
    this.cameraAfter = () => this.editor.viewer.rig.standardView(name, this.editor.model.bounds());
  }
  /** A scene by its name, added or changed: a camera, the style as it is now and the tags hidden in it. */
  scene(name: string, options: SceneOptions = {}) {
    const { scenes, settings, tags } = this.editor.model;
    const found = scenes.find((scene) => scene.name === name);
    if (!options.position !== !options.target) {
      throw new Error(t('script.errors.sceneCamera'));
    }
    // a rig of its own: in the worker there is no view
    const rig = new CameraRig();
    rig.applyState({ ...(found?.camera ?? rig.getState()) }, false);
    rig.isOrtho = options.ortho ?? rig.isOrtho;
    rig.setFov(options.fov ?? rig.persp.fov);
    if (options.position && options.target) {
      rig.persp.position.copy(toVec(options.position));
      rig.target.copy(toVec(options.target));
    } else if (options.view || !found) {
      rig.standardView(options.view ?? 'iso', this.editor.model.bounds(), false);
    }
    const scene: Scene = {
      ...found,
      id: found?.id ?? newId(),
      name,
      camera: rig.getState(),
      style: { ...settings.style },
      hiddenTags: options.hidden ?? tags.filter((tag) => !tag.visible).map((tag) => tag.name),
      // the picture no longer fits
      thumbnail: undefined,
    };
    if (found) {
      Object.assign(found, scene);
    } else {
      scenes.push(scene);
    }
  }
  /** the names of the scenes */
  scenes() {
    return this.editor.model.scenes.map((scene) => scene.name);
  }
  removeScene(name: string) {
    this.editor.model.scenes = this.editor.model.scenes.filter((scene) => scene.name !== name);
  }
  shadows(enabled = true, hour?: number) {
    this.editor.model.settings.shadows = enabled;
    if (hour != null) {
      this.editor.model.settings.shadowHour = hour;
    }
  }
  /** how well the view is drawn on this computer: 'standard', 'high' or 'ultra' – a setting of the app, not of the model */
  quality(level: ViewQuality) {
    if (!isQuality(level)) {
      throw new Error(t('script.errors.quality', { level: String(level), levels: QUALITY_LEVELS.join(', ') }));
    }
    this.wantedQuality = level;
  }
  style(settings: Partial<StyleSettings>) {
    Object.assign(this.editor.model.settings.style, settings);
  }
  afterRun() {
    this.cameraAfter?.();
    if (this.wantedQuality) {
      viewQuality.value = this.wantedQuality;
    }
  }
}

// round shapes remember how they were made, for the polygon panel
recordParametricShapes(ScriptApi);
