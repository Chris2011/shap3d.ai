import type { Instance } from '../../../src/core/model';
import { pluginContext } from './runtime';

/**
 * What an animation is made of, saved with the model as plugin data: on each animated group or component its
 * tracks (one per channel: x, rx, sx, visible, r …) and constraints, on the model the scene – frame rate and range,
 * cameras, shots, the sun, lights and material colours. Every track is a list of keyframes over frames.
 */

export type Vec = [number, number, number];

/**
 * how the curve goes from a key to the next: holds, a straight line, a smooth Bézier curve (with handles), or an
 * easing – faster or slower at its ends, overshooting (back), bouncing or springing (elastic) into the next key
 */
export const INTERPOLATIONS = ['constant', 'linear', 'bezier', 'ease-in', 'ease-out', 'ease-in-out', 'back', 'bounce', 'elastic'] as const;
export type Interpolation = (typeof INTERPOLATIONS)[number];
/** a key's handles: set by the curve around it (smooth, flat at peaks), or placed by hand */
export type HandleKind = 'auto' | 'free';

export interface Key {
  frame: number;
  value: number;
  interp: Interpolation;
  handle?: HandleKind;
  /** free handles, relative to the key: [frames, value] – left points back in time, right forward */
  left?: [number, number];
  right?: [number, number];
}

export interface Track {
  keys: Key[];
  /** repeats the keyed part before and after it (like Blender's Cycles modifier) */
  cycle?: boolean;
}

export type Tracks = Partial<Record<string, Track>>;

/** the channels of a group or component */
export const OBJECT_CHANNELS = ['x', 'y', 'z', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz', 'visible', 'r', 'g', 'b', 'opacity', 'path'] as const;
export const CAMERA_CHANNELS = ['x', 'y', 'z', 'tx', 'ty', 'tz', 'lens', 'path'] as const;
export const SUN_CHANNELS = ['hour', 'daylight'] as const;
export const LIGHT_CHANNELS = ['x', 'y', 'z', 'tx', 'ty', 'tz', 'intensity', 'r', 'g', 'b'] as const;
export const MATERIAL_CHANNELS = ['r', 'g', 'b', 'opacity'] as const;

/** channels that only hold (on/off) – never a curve between */
export const STEPPED = new Set(['visible']);

/** an object that moves along the edges of another group (a line, an arc, a path drawn with the line tool) */
export interface PathLink {
  /** the instance id of the group whose edges are the path */
  curve: number;
  /** turns the object along the path – its front axis points where it goes */
  follow?: boolean;
  /** the object's front: the axis that points along the path (default +x) */
  axis?: Axis;
}

export type Axis = '+x' | '-x' | '+y' | '-y';

/** turns an object (or a camera) so it always looks at another group */
export interface LookAt {
  target: number;
  /** the object's front axis that points at the target (default +x) */
  axis?: Axis;
}

/** the turn channels a joint can be limited on */
export const LIMIT_CHANNELS = ['rx', 'ry', 'rz'] as const;
export type LimitChannel = (typeof LIMIT_CHANNELS)[number];

/**
 * A bone of a rig: the group it is on turns about its joint (`pivot`, the head of the bone) towards `tail`. The bones
 * of a figure are groups inside each other – the hierarchy of the groups is the skeleton's.
 */
export interface BoneData {
  /** unique in the rig, e.g. upperarm.L – poses and the partner on the other side refer to bones by it */
  name: string;
  /** the tip of the bone, in the group's own coordinates */
  tail: Vec;
  /** degrees it may turn about each axis from its rest (the model's place); a missing axis is free, [0, 0] locks it */
  limits?: Partial<Record<LimitChannel, [number, number]>>;
  /**
   * the joint's own axes, turned from the group's (Euler XYZ, degrees) – the limits are then about them: for a joint
   * not lined up with its group, such as an arm hanging slanted
   */
  axes?: [number, number, number];
  side?: 'L' | 'R';
  /** the name of its partner on the other side, for mirroring poses */
  mirror?: string;
}

/** a stored pose: the turn channels of each bone by its name */
export interface RigPose {
  name: string;
  bones: Record<string, { rx: number; ry: number; rz: number }>;
}

/**
 * an IK chain: the tip bone and so many bones up (2: upper and lower arm) reach for the target – a group named
 * `target` – the elbow or knee bending towards the group named `pole`. `weight` mixes IK (1) and the keyed turns (0);
 * a track `ik.<name>` on the rig keys it
 */
export interface IkChain {
  name: string;
  tip: string;
  length: number;
  target: string;
  pole?: string;
  weight?: number;
}

/** on the outermost group of a figure: its stored poses and IK chains */
export interface RigData {
  poses: RigPose[];
  ik?: IkChain[];
}

/**
 * A skin's weights as a file gives them: up to four bones per point (their numbers in `bones`) with shares of 255.
 * Points are known by where they lie at rest in the skin's own coordinates, so copies and saved models keep them.
 */
export interface StoredWeights {
  bones: string[];
  /** base64: three float32 per point */
  points: string;
  /** base64: four uint16 per point */
  joints: string;
  /** base64: four uint8 per point */
  shares: string;
}

/** a form a group's points can take on (a morph target, a blend shape): how far some of them move at full strength */
export interface StoredShape {
  name: string;
  /** how strongly it shows without keys (0: not, 1: fully) – the track `shape.<name>` keys it */
  amount?: number;
  /** base64: a uint32 per point it moves, which of `points` */
  at: string;
  /** base64: three float32 per point it moves */
  offsets: string;
}
/** the shapes of a group, their points known by where they lie at rest in the group's own coordinates */
export interface ObjectShapes {
  /** base64: three float32 per point */
  points: string;
  list: StoredShape[];
}

/** one of the motions a file has */
export interface StoredClip {
  name: string;
  /** empty while it plays: its keys are the group's own tracks then */
  tracks: Tracks;
}

export interface ObjectAnimation {
  tracks: Tracks;
  /** the clip that plays, and all there are */
  clip?: string;
  clips?: StoredClip[];
  /** the point it turns and scales about, in its own coordinates (default: the middle of its box) */
  pivot?: Vec;
  path?: PathLink;
  lookAt?: LookAt;
  /** a bone of a rig */
  bone?: BoneData;
  /** the outermost group of a rig */
  rig?: RigData;
  /** a skin: its points bend with the bones of the rig it lies in, weighted by their distance to them */
  skin?: boolean;
  /** the skin's weights from a file – points without go by distance */
  weights?: StoredWeights;
  shapes?: ObjectShapes;
}

export interface CameraAnimation {
  id: string;
  name: string;
  tracks: Tracks;
  /** looks at this group (its middle) instead of the target channels */
  lookAt?: number;
  path?: PathLink;
}

export interface Shot {
  id: string;
  name: string;
  /** the frame the shot starts at – it lasts until the next one */
  frame: number;
  camera: string;
}

export interface LightAnimation {
  id: string;
  name: string;
  kind: 'point' | 'spot';
  /** metres it reaches, a spot's cone (degrees from its axis) */
  range: number;
  angle: number;
  shadow: boolean;
  tracks: Tracks;
}

export interface SceneAnimation {
  /** frames a second */
  fps: number;
  start: number;
  end: number;
  cameras: CameraAnimation[];
  shots: Shot[];
  sun: { tracks: Tracks };
  lights: LightAnimation[];
  /** material name → its colour and opacity tracks */
  materials: Record<string, { tracks: Tracks }>;
}

export const OBJECT_FORMAT = { id: 'animation.object', key: 'animation', version: 1 };
export const SCENE_FORMAT = { id: 'animation.scene', key: 'animation', version: 1 };

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);

const validKey = (value: unknown) =>
  isRecord(value) &&
  typeof value.frame === 'number' &&
  typeof value.value === 'number' &&
  (INTERPOLATIONS as readonly string[]).includes(value.interp as string);

const validTracks = (value: unknown) =>
  isRecord(value) && Object.values(value).every((track) => isRecord(track) && Array.isArray(track.keys) && track.keys.every(validKey));

const validBone = (value: unknown) =>
  value === undefined || (isRecord(value) && typeof value.name === 'string' && Array.isArray(value.tail) && value.tail.length === 3);

const validClips = (value: unknown) =>
  value === undefined ||
  (Array.isArray(value) && value.every((clip) => isRecord(clip) && typeof clip.name === 'string' && validTracks(clip.tracks)));

const validRig = (value: unknown) => value === undefined || (isRecord(value) && Array.isArray(value.poses));

export const validObjectAnimation = (value: unknown) =>
  isRecord(value) && validTracks(value.tracks) && validBone(value.bone) && validRig(value.rig) && validClips(value.clips);

export const validSceneAnimation = (value: unknown) =>
  isRecord(value) &&
  typeof value.fps === 'number' &&
  typeof value.start === 'number' &&
  typeof value.end === 'number' &&
  Array.isArray(value.cameras) &&
  Array.isArray(value.shots) &&
  Array.isArray(value.lights) &&
  isRecord(value.materials);

export const emptyScene = (): SceneAnimation => ({
  fps: 24,
  start: 1,
  end: 120,
  cameras: [],
  shots: [],
  sun: { tracks: {} },
  lights: [],
  materials: {},
});

/** the scene's animation – a fresh copy to change, or the defaults */
export const sceneAnimation = (): SceneAnimation => {
  const stored = pluginContext().data.getModel<SceneAnimation>();
  return stored ? { ...emptyScene(), ...structuredClone(stored) } : emptyScene();
};

/** writes the scene's animation (inside editor.commit for undo) */
export const writeScene = (scene: SceneAnimation) => pluginContext().data.setModel(scene);

export const objectAnimation = (instance: Instance) => pluginContext().data.get<ObjectAnimation>(instance);

/** writes an object's animation; without tracks, constraints, bone, rig or shapes the data goes away */
export const writeObject = (instance: Instance, animation: ObjectAnimation | undefined) => {
  const empty =
    !animation ||
    (!Object.values(animation.tracks).some((track) => track?.keys.length) &&
      !animation.path &&
      !animation.lookAt &&
      !animation.bone &&
      !animation.rig &&
      !animation.skin &&
      !animation.shapes?.list.length &&
      // the clip that plays may have no keys for it, those that wait can
      !animation.clips?.length);
  pluginContext().data.set(instance, empty ? undefined : animation);
};

/** a short random id for cameras, shots and lights */
export const newId = () => Math.random().toString(36).slice(2, 9);
