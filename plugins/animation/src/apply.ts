import type { Instance } from '../../../src/core/model';
import { sceneAnimation, type SceneAnimation, type Vec } from './data';
import { fovOf, poseAt, shapeAmount, type CameraPose, type ScenePose } from './pose';
import { bonesOf, rigRootOf } from './rig';
import { pluginContext, THREE } from './runtime';
import { animatedNodes, chain, isolatedClip, pivotOf } from './scene';
import type { Point } from './ik';
import { autoWeights, shapeOffsets, storedWeights } from './weights';
import { useAnimationState } from './state';

/**
 * Shows the scene at a frame in the 3D view without changing the model – all through the app's display API:
 * groups where the keys put them (display.place, each in its parent as shown), their colour, opacity and visibility
 * (display.look), material colours (display.material), the sun (lighting.sun), the lights (lighting.set) and – while
 * looking through it – the camera. The app keeps them over every new build of the view.
 */

type Matrix = InstanceType<typeof THREE.Matrix4>;

/** places the user has just given groups at this frame (moved without a key) – shown until the frame changes */
export const overrides = new Map<Instance, Matrix>();
/** places of groups a tool is moving right now (before the move is done) */
export const previews = new Map<Instance, Matrix>();
/** strengths of shapes while a slider is dragged (before it is let go) */
export const shapePreviews = new Map<Instance, Record<string, number>>();

let scene: SceneAnimation | null = null;
let pose: ScenePose | null = null;
/** what was handed to the app last – only changes are passed on */
const placed = new Map<Instance, Matrix>();
const looked = new Map<Instance, string>();
const materials = new Map<string, string>();
let sunShown = 'null';
let lightsSet = false;

/** the scene as stored – read again after a change */
export const currentScene = (): SceneAnimation => {
  scene ??= sceneAnimation();
  // a clip belongs to its group: cameras, lights and colours are the timeline's
  return isolatedClip() === undefined ? scene : { ...scene, cameras: [], shots: [], sun: { tracks: {} }, lights: [], materials: {} };
};
export const forgetScene = () => {
  scene = null;
};
export const currentPose = () => pose;
/** another part of the plugin has placed the group: the next frame puts it where the keys say again; was it there by keys? */
export const forgetPlace = (instance: Instance) => placed.delete(instance);

/** a colour (0 … 1 each) as CSS */
const hex = (color: Vec) =>
  `#${color
    .map((part) =>
      Math.round(Math.min(1, Math.max(0, part)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

const applyPlaces = (current: ScenePose) => {
  const context = pluginContext();
  const shown = new Set<Instance>();
  for (const object of current.objects) {
    const instance = object.instance;
    if (object.local.equals(instance.matrix) && !placed.has(instance)) {
      continue;
    }
    shown.add(instance);
    if (!placed.get(instance)?.equals(object.local)) {
      context.display.place(instance, object.local);
      placed.set(instance, object.local.clone());
    }
  }
  for (const instance of [...placed.keys()]) {
    if (!shown.has(instance)) {
      context.display.place(instance, null);
      placed.delete(instance);
    }
  }
};

const applyLooks = (current: ScenePose) => {
  const context = pluginContext();
  const shown = new Set<Instance>();
  for (const object of current.objects) {
    if (object.visible && !object.color && object.opacity >= 0.999) {
      continue;
    }
    const look = { color: object.color ? hex(object.color) : undefined, opacity: object.opacity, hidden: !object.visible };
    const key = JSON.stringify(look);
    shown.add(object.instance);
    if (looked.get(object.instance) !== key) {
      context.display.look(object.instance, look);
      looked.set(object.instance, key);
    }
  }
  for (const instance of [...looked.keys()]) {
    if (!shown.has(instance)) {
      context.display.look(instance, null);
      looked.delete(instance);
    }
  }
  const animated = new Set<string>();
  for (const [name, look] of Object.entries(current.materials)) {
    if (!look.color && look.opacity === null) {
      continue;
    }
    const shownLook = { color: look.color ? hex(look.color) : undefined, opacity: look.opacity ?? undefined };
    const key = JSON.stringify(shownLook);
    animated.add(name);
    if (materials.get(name) !== key) {
      context.display.material(name, shownLook);
      materials.set(name, key);
    }
  }
  for (const name of [...materials.keys()]) {
    if (!animated.has(name)) {
      context.display.material(name, null);
      materials.delete(name);
    }
  }
};

const applySun = (current: ScenePose) => {
  const animated = current.sun.hour !== null || current.sun.daylight !== null;
  const sun = animated ? { hour: current.sun.hour ?? undefined, daylight: current.sun.daylight ?? undefined } : null;
  const key = JSON.stringify(sun);
  if (key !== sunShown) {
    pluginContext().lighting.sun(sun);
    sunShown = key;
  }
};

/** the lights of a pose as the view takes them */
export const lightsOf = (current: ScenePose) =>
  current.lights.map(({ light, position, target, intensity, range, angle, color }) => ({
    name: light.name,
    kind: light.kind,
    position,
    direction: light.kind === 'spot' ? (new THREE.Vector3(...target).sub(new THREE.Vector3(...position)).toArray() as Vec) : undefined,
    color: hex(color),
    intensity,
    range,
    angle,
    shadow: light.shadow,
  }));

const applyLights = (current: ScenePose) => {
  if (!current.lights.length && !lightsSet) {
    return;
  }
  pluginContext().lighting.set(lightsOf(current));
  lightsSet = current.lights.length > 0;
};

/** the camera of a pose as the view takes it */
export const cameraState = ({ position, target, lens }: CameraPose) => ({ position, target, fov: fovOf(lens), ortho: false });

/** puts the camera of the pose into the view (looking through it) */
const applyCamera = (current: ScenePose) => {
  if (current.camera) {
    pluginContext().editor.viewer.rig.applyState(cameraState(current.camera), false);
  }
};

type Skin = NonNullable<Parameters<ReturnType<typeof pluginContext>['display']['skin']>[1]>;
/** the skins handed to the app, with what their weights and shapes were worked out from and how strong the shapes are */
const skins = new Map<Instance, { from: string[]; skin: Skin; amounts: number[] }>();

/**
 * binds every skin to the bones of its rig (display.skin) – weights worked out again only when the skin's shape or the
 * bones' rest changed; the app bends the skin itself whenever a bone is shown elsewhere. Shapes go the same way: a
 * group without bones is a skin of itself
 */
const applySkins = (frame: number) => {
  const context = pluginContext();
  const found = new Set<Instance>();
  for (const node of animatedNodes().filter((entry) => entry.animation.skin || entry.animation.shapes)) {
    const { shapes } = node.animation;
    const root = node.animation.skin ? rigRootOf(node.instance) : null;
    const bones = root ? bonesOf(root).filter((bone) => bone.instance !== node.instance && !bone.ancestors.includes(node.instance)) : [];
    if (!bones.length && !shapes) {
      continue;
    }
    found.add(node.instance);
    const segments = bones.map((bone) => {
      const world = chain([...bone.ancestors, bone.instance]);
      return [
        new THREE.Vector3(...pivotOf(bone.instance, bone.animation)).applyMatrix4(world).toArray(),
        new THREE.Vector3(...bone.bone.tail).applyMatrix4(world).toArray(),
      ] as [Point, Point];
    });
    const entities = node.instance.definition.entities;
    const skinWorld = chain([...node.ancestors, node.instance]);
    const stored = node.animation.weights;
    const names = bones.map((bone) => bone.bone.name);
    const key = JSON.stringify([entities.vertices.size, entities.faces.size, skinWorld.elements, segments, stored && names]);
    const from = [key, shapes?.points ?? '', ...(shapes?.list ?? []).flatMap(({ name, at, offsets }) => [name, at, offsets])];
    const preview = shapePreviews.get(node.instance);
    const amounts = (shapes?.list ?? []).map((shape) => preview?.[shape.name] ?? shapeAmount(node.animation, shape, frame));
    const known = skins.get(node.instance);
    if (known?.from.length === from.length && known.from.every((part, number) => part === from[number])) {
      if (amounts.some((amount, number) => amount !== known.amounts[number])) {
        known.amounts.splice(0, amounts.length, ...amounts);
        context.display.skin(node.instance, known.skin);
      }
      continue;
    }
    const ids = [...entities.vertices.keys()];
    const own = ids.map((id): [number, Point] => [id, entities.positionOf(id).toArray()]);
    const offsets = shapes ? shapeOffsets(shapes, own) : [];
    const weights = stored
      ? storedWeights(stored, own, new Map(names.map((name, number) => [name, number])))
      : new Map<number, [number, number][]>();
    const points = ids
      .filter((id) => !weights.has(id))
      .map((id): [number, Point] => [id, entities.positionOf(id).clone().applyMatrix4(skinWorld).toArray()]);
    autoWeights(points, segments).forEach((list, id) => weights.set(id, list));
    // what the file hangs on no bone stays where the group is
    weights.forEach((list, id) => !list.length && weights.delete(id));
    if (!bones.length) {
      offsets.forEach((moved) => moved.forEach((_, id) => weights.set(id, [[0, 1]])));
    }
    const skin: Skin = {
      bones: bones.length ? bones.map((bone) => bone.instance) : [node.instance],
      weights,
      shapes: offsets.map((moved, number) => ({ name: shapes!.list[number].name, offsets: moved, amount: () => amounts[number] })),
    };
    context.display.skin(node.instance, skin);
    skins.set(node.instance, { from, skin, amounts });
  }
  for (const instance of [...skins.keys()]) {
    if (!found.has(instance)) {
      context.display.skin(instance, null);
      skins.delete(instance);
    }
  }
};

/** shows a frame: works the pose out and puts it into the view */
export const showFrame = (frame: number, options: { camera?: boolean } = {}) => {
  const state = useAnimationState();
  pose = poseAt(currentScene(), frame, previews.size ? new Map([...overrides, ...previews]) : overrides);
  applyPlaces(pose);
  applySkins(frame);
  applyLooks(pose);
  applySun(pose);
  applyLights(pose);
  if (options.camera ?? state.lookThrough) {
    applyCamera(pose);
  }
  pluginContext().editor.redraw();
  return pose;
};

/** gives the view back to the model: no places, looks, sun or lights of the animation */
export const clearView = () => {
  const context = pluginContext();
  for (const instance of placed.keys()) {
    context.display.place(instance, null);
  }
  placed.clear();
  for (const instance of looked.keys()) {
    context.display.look(instance, null);
  }
  looked.clear();
  for (const name of materials.keys()) {
    context.display.material(name, null);
  }
  materials.clear();
  for (const instance of skins.keys()) {
    context.display.skin(instance, null);
  }
  skins.clear();
  if (sunShown !== 'null') {
    context.lighting.sun(null);
    sunShown = 'null';
  }
  if (lightsSet) {
    context.lighting.set([]);
    lightsSet = false;
  }
  pose = null;
  context.editor.redraw();
};
