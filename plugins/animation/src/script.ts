import type { Entities, Instance } from '../../../src/core/model';
import type { ScriptApi } from '../../../src/scripting/api';
import { forgetScene } from './apply';
import { allTracks } from './clips';
import { setKey } from './curves';
import {
  INTERPOLATIONS,
  newId,
  objectAnimation,
  sceneAnimation,
  writeObject,
  writeScene,
  type Axis,
  type BoneData,
  type CameraAnimation,
  type IkChain,
  type Interpolation,
  type LightAnimation,
  type ObjectAnimation,
  type SceneAnimation,
  type Track,
  type Tracks,
  type Vec,
} from './data';
import { writeExplode } from './exploding';
import { clipAdded, clipBlended, clipChange, clipRemoved, clipRenamed, clipsIn, shapesIn } from './fields';
import { limitRotation, placementAt, placementOf, poseAt } from './pose';
import { bonesOf, figureOf, rigRootOf, writeBone } from './rig';
import { pluginContext, t, THREE } from './runtime';
import { chain, findInstance, pivotOf } from './scene';
import { useAnimationState } from './state';
import { withShape } from './weights';

/**
 * The script functions – s3d.animate(), s3d.animateKeys(), s3d.animatePath(), s3d.animateLookAt(),
 * s3d.animateCamera(), s3d.animateShot(), s3d.animateSun(), s3d.animateLight(), s3d.animateMaterial(),
 * s3d.animateExplode(), s3d.animateScene(), s3d.animatePlay(), s3d.animateRender(), s3d.animateBone(), s3d.animatePose() and
 * s3d.animateClear(). A script runs as one undo step,
 * so they write the animation directly.
 */

/** what a script may name a group by: its handle (s3d.box …), the instance, its id or its name */
export type TargetRef = { inst: Instance } | Instance | number | string;

const findByName = (entities: Entities, name: string): Instance | null => {
  for (const instance of entities.instances.values()) {
    if (instance.name === name || (!instance.name && instance.definition.name === name)) {
      return instance;
    }
    const found = findByName(instance.definition.entities, name);
    if (found) {
      return found;
    }
  }
  return null;
};

export const resolveTarget = (target: TargetRef): Instance => {
  let instance: Instance | null = null;
  if (typeof target === 'number') {
    instance = findInstance(target)?.instance ?? null;
  } else if (typeof target === 'string') {
    instance = findByName(pluginContext().editor.model.root, target);
  } else if (target && 'inst' in target) {
    instance = target.inst;
  } else if (target && 'definition' in target) {
    instance = target;
  }
  if (!instance) {
    throw new Error(t('animation.errors.noTarget', { target: String(typeof target === 'object' ? '?' : target) }));
  }
  return instance;
};

const isVec = (value: unknown): value is [number, number, number] =>
  Array.isArray(value) && value.length === 3 && value.every((entry) => typeof entry === 'number');

const vector = (value: unknown, name: string) => {
  if (!isVec(value)) {
    throw new Error(t('animation.errors.vector', { name }));
  }
  return value;
};

const interpolation = (value: unknown): Interpolation | undefined => {
  if (value === undefined) {
    return undefined;
  }
  if (!(INTERPOLATIONS as readonly string[]).includes(value as string)) {
    throw new Error(t('animation.errors.interpolation', { value: String(value), values: INTERPOLATIONS.join(', ') }));
  }
  return value as Interpolation;
};

/** "#rrggbb" (or a CSS colour) as three channels 0 … 1 */
const rgb = (color: string) => {
  const parsed = new THREE.Color().setStyle(color, THREE.SRGBColorSpace);
  return parsed.getRGB(new THREE.Color(), THREE.SRGBColorSpace);
};

const trackOf = (tracks: Tracks, channel: string): Track => (tracks[channel] ??= { keys: [] });

const changed = () => {
  forgetScene();
  useAnimationState().revision++;
};

const editObject = (instance: Instance, change: (animation: ObjectAnimation) => void) => {
  const animation = structuredClone(objectAnimation(instance)) ?? { tracks: {} };
  change(animation);
  writeObject(instance, animation);
  changed();
};

const editScene = <T>(change: (scene: SceneAnimation) => T): T => {
  const scene = sceneAnimation();
  const result = change(scene);
  writeScene(scene);
  changed();
  return result;
};

export interface AnimateOptions {
  frame?: number;
  /** where its middle (pivot) is, in its parent's coordinates */
  at?: [number, number, number];
  x?: number;
  y?: number;
  z?: number;
  /** turn in degrees about x, y and z */
  rotate?: [number, number, number];
  rx?: number;
  ry?: number;
  rz?: number;
  scale?: number | [number, number, number];
  sx?: number;
  sy?: number;
  sz?: number;
  visible?: boolean;
  color?: string;
  opacity?: number;
  interp?: Interpolation;
  /** keys where it is now (all place channels) besides what is given */
  here?: boolean;
  /** the point it turns and scales about, in the model where it is now (a hinge, a joint) – before its first keys */
  pivot?: [number, number, number];
}

/** s3d.animate(target, { frame, at, rotate, scale, visible, color, opacity, interp }) – keys at a frame */
export const scriptAnimate = (_api: ScriptApi, target: TargetRef, options: AnimateOptions = {}) => {
  const instance = resolveTarget(target);
  const frame = options.frame ?? Math.round(useAnimationState().frame);
  const interp = interpolation(options.interp);
  if (options.pivot !== undefined) {
    const found = findInstance(instance.id);
    const world = chain([...(found?.ancestors ?? []), instance]);
    const local = new THREE.Vector3(...vector(options.pivot, 'pivot')).applyMatrix4(world.invert());
    editObject(instance, (animation) => {
      animation.pivot = local.toArray().map((value) => Math.round(value * 1e6) / 1e6) as [number, number, number];
    });
  }
  const values: Record<string, number> = {};
  if (options.here) {
    Object.assign(values, placementAt(instance, objectAnimation(instance), frame));
  }
  if (options.at !== undefined) {
    const at = vector(options.at, 'at');
    Object.assign(values, { x: at[0], y: at[1], z: at[2] });
  }
  if (options.rotate !== undefined) {
    const turn = vector(options.rotate, 'rotate');
    Object.assign(values, { rx: turn[0], ry: turn[1], rz: turn[2] });
  }
  if (options.scale !== undefined) {
    const scale = typeof options.scale === 'number' ? [options.scale, options.scale, options.scale] : vector(options.scale, 'scale');
    Object.assign(values, { sx: scale[0], sy: scale[1], sz: scale[2] });
  }
  for (const channel of ['x', 'y', 'z', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz', 'opacity'] as const) {
    if (typeof options[channel] === 'number') {
      values[channel] = options[channel];
    }
  }
  if (options.visible !== undefined) {
    values.visible = options.visible ? 1 : 0;
  }
  if (options.color !== undefined) {
    const color = rgb(options.color);
    Object.assign(values, { r: color.r, g: color.g, b: color.b });
  }
  editObject(instance, (animation) => {
    for (const [channel, value] of Object.entries(values)) {
      setKey(trackOf(animation.tracks, channel), frame, value, channel, channel === 'visible' ? 'constant' : interp);
    }
  });
  return instance.id;
};

/** s3d.animateKeys(target, channel, [[frame, value, interp?], …], { interp, cycle }) – a whole channel at once */
export const scriptKeys = (
  _api: ScriptApi,
  target: TargetRef | 'sun' | { camera: string } | { light: string } | { material: string },
  channel: string,
  keys: [number, number, Interpolation?][],
  options: { interp?: Interpolation; cycle?: boolean } = {},
) => {
  const interp = interpolation(options.interp);
  const valid = (key: unknown) =>
    Array.isArray(key) && (key.length === 2 || key.length === 3) && typeof key[0] === 'number' && typeof key[1] === 'number';
  if (!Array.isArray(keys) || !keys.every(valid)) {
    throw new Error(t('animation.errors.keys'));
  }
  const fill = (tracks: Tracks) => {
    const track = trackOf(tracks, channel);
    for (const [frame, value, own] of keys) {
      setKey(track, frame, value, channel, interpolation(own) ?? interp);
    }
    track.cycle = options.cycle || undefined;
  };
  // a camera, light or material is named by a plain object with a string – a group's handle has methods of those names
  const named = (key: 'camera' | 'light' | 'material') =>
    !!target && typeof target === 'object' && typeof (target as Record<string, unknown>)[key] === 'string';
  if (target === 'sun' || named('camera') || named('light') || named('material')) {
    editScene((scene) => {
      if (target === 'sun') {
        fill(scene.sun.tracks);
      } else if (named('camera')) {
        fill(cameraNamed(scene, (target as { camera: string }).camera).tracks);
      } else if (named('light')) {
        fill(lightNamed(scene, (target as { light: string }).light).tracks);
      } else {
        fill((scene.materials[(target as { material: string }).material] ??= { tracks: {} }).tracks);
      }
    });
    return;
  }
  editObject(resolveTarget(target as TargetRef), (animation) => fill(animation.tracks));
};

const cameraNamed = (scene: SceneAnimation, name: string) => {
  const camera = scene.cameras.find((entry) => entry.name === name || entry.id === name);
  if (!camera) {
    throw new Error(t('animation.errors.noCamera', { name }));
  }
  return camera;
};

const lightNamed = (scene: SceneAnimation, name: string) => {
  const light = scene.lights.find((entry) => entry.name === name || entry.id === name);
  if (!light) {
    throw new Error(t('animation.errors.noLight', { name }));
  }
  return light;
};

const checkAxis = (axis: unknown): Axis | undefined => {
  if (axis === undefined) {
    return undefined;
  }
  if (!['+x', '-x', '+y', '-y'].includes(axis as string)) {
    throw new Error(t('animation.errors.axis', { value: String(axis) }));
  }
  return axis as Axis;
};

/**
 * s3d.animatePath(target, path, { from, to, follow, axis, interp }) – moves a group along the edges of another group,
 * from the start of the line at frame `from` to its end at `to` (the scene's range by default)
 */
export const scriptPath = (
  _api: ScriptApi,
  target: TargetRef,
  path: TargetRef,
  options: { from?: number; to?: number; follow?: boolean; axis?: Axis; interp?: Interpolation } = {},
) => {
  const instance = resolveTarget(target);
  const curve = resolveTarget(path);
  const scene = sceneAnimation();
  const interp = interpolation(options.interp) ?? 'linear';
  editObject(instance, (animation) => {
    animation.path = { curve: curve.id, follow: options.follow ?? true, axis: checkAxis(options.axis) };
    const track: Track = { keys: [] };
    setKey(track, options.from ?? scene.start, 0, 'path', interp);
    setKey(track, options.to ?? scene.end, 1, 'path', interp);
    animation.tracks.path = track;
  });
};

/** s3d.animateLookAt(target, other, { axis }) – turns a group so its front always points at another one (null: no more) */
export const scriptLookAt = (_api: ScriptApi, target: TargetRef, other: TargetRef | null, options: { axis?: Axis } = {}) => {
  const instance = resolveTarget(target);
  editObject(instance, (animation) => {
    if (other === null) {
      delete animation.lookAt;
    } else {
      animation.lookAt = { target: resolveTarget(other).id, axis: checkAxis(options.axis) };
    }
  });
};

export interface CameraOptions {
  name?: string;
  frame?: number;
  position?: [number, number, number];
  target?: [number, number, number];
  lens?: number;
  interp?: Interpolation;
  /** looks at this group wherever it goes */
  lookAt?: TargetRef;
  /** flies along this group's edges (from the scene's start to its end) */
  path?: TargetRef;
  follow?: boolean;
}

/**
 * s3d.animateCamera({ name, frame, position, target, lens, lookAt, path, follow }) – a camera (made on first use of
 * its name, with a shot if it is the first) keyed at a frame; returns its name
 */
export const scriptCamera = (_api: ScriptApi, options: CameraOptions = {}) => {
  const frame = options.frame ?? Math.round(useAnimationState().frame);
  const interp = interpolation(options.interp);
  return editScene((scene) => {
    let camera = options.name ? scene.cameras.find((entry) => entry.name === options.name) : scene.cameras[0];
    if (!camera) {
      camera = {
        id: newId(),
        name: options.name ?? t('animation.camera.name', { number: scene.cameras.length + 1 }),
        tracks: {},
      } satisfies CameraAnimation;
      scene.cameras.push(camera);
      if (!scene.shots.length) {
        scene.shots.push({ id: newId(), name: camera.name, frame: scene.start, camera: camera.id });
      }
    }
    const key = (channel: string, value: number) => setKey(trackOf(camera.tracks, channel), frame, value, channel, interp);
    if (options.position !== undefined) {
      const [x, y, z] = vector(options.position, 'position');
      key('x', x);
      key('y', y);
      key('z', z);
    }
    if (options.target !== undefined) {
      const [x, y, z] = vector(options.target, 'target');
      key('tx', x);
      key('ty', y);
      key('tz', z);
    }
    if (options.lens !== undefined) {
      key('lens', options.lens);
    }
    if (options.lookAt !== undefined) {
      camera.lookAt = resolveTarget(options.lookAt).id;
    }
    if (options.path !== undefined) {
      camera.path = { curve: resolveTarget(options.path).id, follow: options.follow ?? false };
      if (!camera.tracks.path?.keys.length) {
        const track: Track = { keys: [] };
        setKey(track, scene.start, 0, 'path', 'linear');
        setKey(track, scene.end, 1, 'path', 'linear');
        camera.tracks.path = track;
      }
    }
    return camera.name;
  });
};

/** s3d.animateShot({ frame, camera, name }) – from this frame on the film is seen through that camera */
export const scriptShot = (_api: ScriptApi, options: { frame: number; camera: string; name?: string }) =>
  editScene((scene) => {
    const camera = cameraNamed(scene, options.camera);
    scene.shots = scene.shots.filter((shot) => shot.frame !== options.frame);
    scene.shots.push({ id: newId(), name: options.name ?? camera.name, frame: options.frame, camera: camera.id });
    scene.shots.sort((a, b) => a.frame - b.frame);
  });

/** s3d.animateExplode(group, { frame, to, amount }) – a group's parts move apart (amount 1) or together (0) */
export const scriptExplode = (_api: ScriptApi, target: TargetRef, options: { frame?: number; to?: number; amount?: number } = {}) => {
  const parts = [...resolveTarget(target).definition.entities.instances.values()];
  if (!parts.length) {
    throw new Error(t('animation.explode.empty'));
  }
  const frame = options.frame ?? Math.round(useAnimationState().frame);
  const end = options.to ?? frame + Math.round(sceneAnimation().fps);
  if (!(end > frame)) {
    throw new Error(t('animation.explode.order'));
  }
  writeExplode(parts, options.amount ?? 1, frame, end);
  changed();
};

/** s3d.animateSun({ frame, hour, daylight, interp }) – the sun's hour (0 … 24) and how much daylight there is (0 … 1) */
export const scriptSun = (_api: ScriptApi, options: { frame?: number; hour?: number; daylight?: number; interp?: Interpolation }) => {
  const frame = options.frame ?? Math.round(useAnimationState().frame);
  const interp = interpolation(options.interp);
  editScene((scene) => {
    if (options.hour !== undefined) {
      setKey(trackOf(scene.sun.tracks, 'hour'), frame, options.hour, 'hour', interp);
    }
    if (options.daylight !== undefined) {
      setKey(trackOf(scene.sun.tracks, 'daylight'), frame, options.daylight, 'daylight', interp);
    }
  });
};

export interface LightOptions {
  name: string;
  kind?: 'point' | 'spot';
  frame?: number;
  position?: [number, number, number];
  /** where a spot shines at */
  target?: [number, number, number];
  intensity?: number;
  color?: string;
  range?: number;
  angle?: number;
  shadow?: boolean;
  interp?: Interpolation;
}

/** s3d.animateLight({ name, kind, frame, position, target, intensity, color, range, angle, shadow }) – a lamp, keyed */
export const scriptLight = (_api: ScriptApi, options: LightOptions) => {
  const frame = options.frame ?? Math.round(useAnimationState().frame);
  const interp = interpolation(options.interp);
  editScene((scene) => {
    let light = scene.lights.find((entry) => entry.name === options.name);
    if (!light) {
      light = {
        id: newId(),
        name: options.name,
        kind: options.kind ?? 'point',
        range: options.range ?? 10,
        angle: options.angle ?? 30,
        shadow: options.shadow ?? false,
        tracks: {},
      } satisfies LightAnimation;
      scene.lights.push(light);
    }
    Object.assign(light, {
      kind: options.kind ?? light.kind,
      range: options.range ?? light.range,
      angle: options.angle ?? light.angle,
      shadow: options.shadow ?? light.shadow,
    });
    const key = (channel: string, value: number) => setKey(trackOf(light.tracks, channel), frame, value, channel, interp);
    if (options.position !== undefined) {
      const [x, y, z] = vector(options.position, 'position');
      key('x', x);
      key('y', y);
      key('z', z);
    }
    if (options.target !== undefined) {
      const [x, y, z] = vector(options.target, 'target');
      key('tx', x);
      key('ty', y);
      key('tz', z);
    }
    if (options.intensity !== undefined) {
      key('intensity', options.intensity);
    }
    if (options.range !== undefined) {
      key('range', options.range);
    }
    if (options.angle !== undefined) {
      key('angle', options.angle);
    }
    if (options.color !== undefined) {
      const color = rgb(options.color);
      key('r', color.r);
      key('g', color.g);
      key('b', color.b);
    }
  });
};

/** s3d.animateMaterial(name, { frame, color, opacity, interp }) – a material's colour and opacity over time */
export const scriptMaterial = (
  _api: ScriptApi,
  name: string,
  options: { frame?: number; color?: string; opacity?: number; interp?: Interpolation } = {},
) => {
  if (!pluginContext().editor.model.materials.some((material) => material.name === name)) {
    throw new Error(t('animation.errors.noMaterial', { name }));
  }
  const frame = options.frame ?? Math.round(useAnimationState().frame);
  const interp = interpolation(options.interp);
  editScene((scene) => {
    const tracks = (scene.materials[name] ??= { tracks: {} }).tracks;
    if (options.color !== undefined) {
      const color = rgb(options.color);
      setKey(trackOf(tracks, 'r'), frame, color.r, 'r', interp);
      setKey(trackOf(tracks, 'g'), frame, color.g, 'g', interp);
      setKey(trackOf(tracks, 'b'), frame, color.b, 'b', interp);
    }
    if (options.opacity !== undefined) {
      setKey(trackOf(tracks, 'opacity'), frame, options.opacity, 'opacity', interp);
    }
  });
};

/** s3d.animateScene({ fps, start, end }) – the frame rate and range; returns them */
export const scriptScene = (_api: ScriptApi, options: { fps?: number; start?: number; end?: number } = {}) =>
  editScene((scene) => {
    scene.fps = Math.max(1, Math.min(120, options.fps ?? scene.fps));
    scene.start = Math.round(options.start ?? scene.start);
    scene.end = Math.max(scene.start + 1, Math.round(options.end ?? scene.end));
    return { fps: scene.fps, start: scene.start, end: scene.end };
  });

/**
 * s3d.animateSample(rig) – a figure's motion frame by frame, as other programs need it: keys, paths, look-ats and IK all
 * worked out. Per frame of the scene's range the matrix of every bone in its parent (16 numbers, column by column), and in
 * `places` that of the figure itself in the model.
 */
export const scriptSample = (_api: ScriptApi, target: TargetRef) => {
  const instance = resolveTarget(target);
  const root = figureOf(instance);
  if (!root) {
    throw new Error(t('animation.errors.noRig', { target: instance.name || instance.definition.name }));
  }
  const names = new Map(bonesOf(root).map((node) => [node.instance, node.bone.name]));
  const scene = sceneAnimation();
  const poses = Array.from({ length: scene.end - scene.start + 1 }, (_, k) => poseAt(scene, scene.start + k).objects);
  const frames = poses.map((objects) =>
    Object.fromEntries(
      objects.flatMap((object) => {
        const name = names.get(object.instance);
        return name ? [[name, object.local.toArray()]] : [];
      }),
    ),
  );
  const standing = chain([...(findInstance(root.id)?.ancestors ?? []), root]);
  const places = poses.map((objects) => (objects.find((object) => object.instance === root)?.world ?? standing).toArray());
  return { fps: scene.fps, start: scene.start, frames, places };
};

/** s3d.animateClear(target?) – removes a group's animation, or (without one) the whole animation */
export const scriptClear = (_api: ScriptApi, target?: TargetRef) => {
  if (target !== undefined) {
    writeObject(resolveTarget(target), undefined);
    changed();
    return;
  }
  const clear = (entities: Entities) => {
    for (const instance of entities.instances.values()) {
      if (objectAnimation(instance)) {
        writeObject(instance, undefined);
      }
      clear(instance.definition.entities);
    }
  };
  clear(pluginContext().editor.model.root);
  pluginContext().data.setModel(undefined);
  changed();
};

export interface BoneOptions {
  /** the joint and the tip of the bone, in the model where the group is now */
  head: [number, number, number];
  tail: [number, number, number];
  name?: string;
  limits?: BoneData['limits'];
  axes?: BoneData['axes'];
  side?: BoneData['side'];
  mirror?: string;
}

/** s3d.animateBone(group, { head, tail, name, limits, axes, side, mirror }) – makes a group a bone; the outermost group becomes the rig */
export const scriptBone = (_api: ScriptApi, target: TargetRef, options: BoneOptions) => {
  const instance = resolveTarget(target);
  const path = [...(findInstance(instance.id)?.ancestors ?? []), instance];
  const inverse = chain(path).invert();
  const own = (value: unknown, name: string) =>
    new THREE.Vector3(...vector(value, name))
      .applyMatrix4(inverse)
      .toArray()
      .map((part) => Math.round(part * 1e6) / 1e6) as [number, number, number];
  const root = path.find((candidate) => objectAnimation(candidate)?.rig) ?? path[0];
  const taken = bonesOf(root)
    .filter((node) => node.instance !== instance)
    .map((node) => node.bone.name);
  editObject(instance, (animation) => {
    const name = options?.name ?? (instance.name || instance.definition.name);
    writeBone(animation, instance, own(options?.head, 'head'), own(options?.tail, 'tail'), name, taken);
    for (const field of ['limits', 'axes', 'side', 'mirror'] as const) {
      if (options[field] !== undefined) {
        Object.assign(animation.bone!, { [field]: options[field] });
      }
    }
  });
  if (!objectAnimation(root)?.rig) {
    editObject(root, (animation) => {
      animation.rig = { poses: [] };
    });
  }
  return instance.id;
};

/**
 * s3d.animatePose(rig, name, { bones, frame, interp }) – with `bones` stores a pose (each bone's turn from its rest, in
 * degrees; bones not named stay at rest), with `frame` keys the stored pose there
 */
export const scriptRigPose = (
  _api: ScriptApi,
  target: TargetRef,
  name: string,
  options: { bones?: Record<string, [number, number, number]>; frame?: number; interp?: Interpolation } = {},
) => {
  const instance = resolveTarget(target);
  const root = figureOf(instance);
  if (!root) {
    throw new Error(t('animation.errors.noRig', { target: instance.name || instance.definition.name }));
  }
  const nodes = bonesOf(root);
  if (options.bones) {
    for (const boneName of Object.keys(options.bones)) {
      if (!nodes.some((node) => node.bone.name === boneName)) {
        throw new Error(t('animation.errors.noBone', { name: boneName }));
      }
    }
    const bones = Object.fromEntries(
      nodes.map((node) => {
        const rest = placementOf(node.instance.matrix, pivotOf(node.instance, node.animation));
        const turn = options.bones![node.bone.name] ?? [0, 0, 0];
        return [node.bone.name, { rx: rest.rx + turn[0], ry: rest.ry + turn[1], rz: rest.rz + turn[2] }];
      }),
    );
    editObject(root, (animation) => {
      animation.rig ??= { poses: [] };
      animation.rig.poses = [...animation.rig.poses.filter((pose) => pose.name !== name), { name, bones }];
    });
  }
  if (options.frame !== undefined) {
    const pose = objectAnimation(root)?.rig?.poses.find((entry) => entry.name === name);
    if (!pose) {
      throw new Error(t('animation.errors.noPose', { name }));
    }
    const interp = interpolation(options.interp);
    for (const node of nodes) {
      const turn = pose.bones[node.bone.name];
      if (turn) {
        editObject(node.instance, (animation) => {
          const kept = limitRotation(node.instance, animation, turn);
          for (const channel of ['rx', 'ry', 'rz'] as const) {
            setKey(trackOf(animation.tracks, channel), options.frame!, kept[channel], channel, interp);
          }
        });
      }
    }
  }
};

/**
 * s3d.animateIk(rig, name, { tip, length, target, pole, weight, frame, interp }) – an IK chain: the bone `tip` and
 * `length` bones up reach for the group named `target`, bending towards `pole`; with `frame` the weight is keyed there.
 * `remove: true` takes the chain away.
 */
export const scriptIk = (
  _api: ScriptApi,
  target: TargetRef,
  name: string,
  options: Partial<Omit<IkChain, 'name'>> & { frame?: number; interp?: Interpolation; remove?: boolean } = {},
) => {
  const instance = resolveTarget(target);
  const root = figureOf(instance);
  if (!root) {
    throw new Error(t('animation.errors.noRig', { target: instance.name || instance.definition.name }));
  }
  const chains = objectAnimation(root)?.rig?.ik ?? [];
  const old = chains.find((entry) => entry.name === name);
  if (options.remove) {
    editObject(root, (animation) => {
      animation.rig!.ik = chains.filter((entry) => entry !== old);
      allTracks(animation).forEach((tracks) => delete tracks[`ik.${name}`]);
    });
    return;
  }
  const wanted: IkChain = {
    name,
    tip: options.tip ?? old?.tip ?? '',
    length: Math.max(1, Math.round(options.length ?? old?.length ?? 2)),
    target: options.target ?? old?.target ?? '',
    pole: options.pole ?? old?.pole,
    // with a frame the weight is a key; the chain's own weight (used without keys) stays
    weight: Math.min(1, Math.max(0, (options.frame === undefined ? options.weight : undefined) ?? old?.weight ?? 1)),
  };
  if (!bonesOf(root).some((node) => node.bone.name === wanted.tip)) {
    throw new Error(t('animation.errors.noBone', { name: wanted.tip }));
  }
  if (!wanted.target) {
    throw new Error(t('animation.errors.noTarget', { target: '' }));
  }
  resolveTarget(wanted.target);
  editObject(root, (animation) => {
    animation.rig ??= { poses: [] };
    animation.rig.ik = [...chains.filter((entry) => entry !== old), wanted];
    if (options.frame !== undefined) {
      setKey(
        trackOf(animation.tracks, `ik.${name}`),
        options.frame,
        Math.min(1, Math.max(0, options.weight ?? 1)),
        `ik.${name}`,
        interpolation(options.interp),
      );
    }
  });
};

/** s3d.animateSkin(group, on) – a group inside a rig bends with its bones (false: rigid again) */
export const scriptSkin = (_api: ScriptApi, target: TargetRef, on = true) => {
  const instance = resolveTarget(target);
  if (on && !rigRootOf(instance)) {
    throw new Error(t('animation.errors.noRig', { target: instance.name || instance.definition.name }));
  }
  editObject(instance, (animation) => {
    if (on) {
      animation.skin = true;
    } else {
      delete animation.skin;
    }
  });
};

/**
 * s3d.animateShape(group, name, { move, amount, frame, interp, remove }) – a shape the group's points can take on. `move`
 * makes it: it gets every point (in the group's own coordinates) and returns where that lies at full strength. Without, the
 * shape of that name in the group and all in it is set to `amount`, with `frame` as a key. `remove: true` takes it away.
 */
export const scriptShape = (
  _api: ScriptApi,
  target: TargetRef,
  name: string,
  options: {
    move?: (x: number, y: number, z: number) => [number, number, number];
    amount?: number;
    frame?: number;
    interp?: Interpolation;
    remove?: boolean;
  } = {},
) => {
  const instance = resolveTarget(target);
  const { move, amount, frame } = options;
  const channel = `shape.${name}`;
  if (move) {
    const moved = [...instance.definition.entities.vertices.values()].flatMap(({ position }): [Vec, Vec][] => {
      const from = position.toArray() as Vec;
      const to = vector(move(...from), 'move');
      const offset = to.map((part, k) => part - from[k]) as Vec;
      return Math.hypot(...offset) > 1e-9 ? [[from, offset]] : [];
    });
    editObject(instance, (animation) => {
      animation.shapes = withShape(animation.shapes, name, frame === undefined ? (amount ?? 0) : 0, moved);
    });
  }
  const instances = shapesIn(instance, 0).find((row) => row.name === name)?.instances;
  if (!instances) {
    throw new Error(t('animation.errors.noShape', { target: instance.name || instance.definition.name, name }));
  }
  for (const owner of instances) {
    editObject(owner, (animation) => {
      const list = animation.shapes!.list;
      if (options.remove) {
        animation.shapes!.list = list.filter((shape) => shape.name !== name);
        allTracks(animation).forEach((tracks) => delete tracks[channel]);
      } else if (frame !== undefined) {
        setKey(trackOf(animation.tracks, channel), frame, amount ?? 1, channel, interpolation(options.interp));
      } else if (amount !== undefined) {
        list.find((shape) => shape.name === name)!.amount = amount;
      }
    });
  }
};

/**
 * s3d.animateClip(group, name, { add, copy, rename, remove, blend, frames, onward }) – plays another motion of the group; `add` makes it if there is none of
 * that name, `copy` plays a copy of it under the name given, `rename` gives it another name, `remove` takes it away; `blend` makes a clip that goes over from it into another one, both mixed for `frames` (12), called as `copy` says; a figure that walks goes on from where it is, unless `onward` is false. Without a name it only says which there are and which one
 * plays: { clips, shown }
 */
export const scriptClip = (
  _api: ScriptApi,
  target: TargetRef,
  name?: string,
  options: { add?: boolean; copy?: string; rename?: string; remove?: boolean; blend?: string; frames?: number; onward?: boolean } = {},
) => {
  const instance = resolveTarget(target);
  if (name !== undefined) {
    const { names: known } = clipsIn(instance);
    const { add, copy, rename, remove, blend, frames = 12, onward = true } = options;
    const about = instance.name || instance.definition.name;
    for (const needed of [...(add ? [] : [name]), ...(blend === undefined ? [] : [name, blend])]) {
      if (!known.includes(needed)) {
        throw new Error(t('animation.errors.noClip', { target: about, name: needed }));
      }
    }
    for (const wanted of [copy, rename]) {
      if (wanted !== undefined && (!wanted.trim() || (known.includes(wanted) && (wanted === copy || wanted !== name)))) {
        throw new Error(t('animation.errors.clipName', { target: about, name: wanted }));
      }
    }
    if (remove) {
      editScene(clipRemoved(instance, name));
    } else if (blend !== undefined) {
      editScene(clipBlended(instance, name, blend, Math.max(0, Math.round(Number(frames)) || 0), onward, copy));
    } else {
      editScene(known.includes(name) ? clipChange(instance, name) : clipAdded(instance, name));
      if (copy !== undefined) {
        editScene(clipAdded(instance, copy, true));
      } else if (rename !== undefined) {
        editScene(clipRenamed(instance, name, rename));
      }
    }
  }
  const { names, shown } = clipsIn(instance);
  return { clips: names, shown };
};

/** what a script asked for once it is done: a frame to show, playing, looking through the camera, a render */
let after: { frame?: number; play?: boolean; lookThrough?: boolean; render?: 'video' | 'png'; width?: number; height?: number } = {};
export const takeScriptRequest = () => {
  const request = after;
  after = {};
  return request;
};
let notify: () => void = () => {};
export const onScriptRequest = (listener: () => void) => {
  notify = listener;
};

/** s3d.animatePlay({ frame, play, lookThrough }) – once the script is done: shows a frame, plays, looks through the camera */
export const scriptPlay = (_api: ScriptApi, options: { frame?: number; play?: boolean; lookThrough?: boolean } = {}) => {
  after = { ...after, ...options };
  setTimeout(() => notify());
};

/** s3d.animateRender({ kind, width, height }) – renders the film once the script is done */
export const scriptRender = (_api: ScriptApi, options: { kind?: 'video' | 'png'; width?: number; height?: number } = {}) => {
  after = { ...after, render: options.kind ?? 'video', width: options.width, height: options.height };
  setTimeout(() => notify());
};
