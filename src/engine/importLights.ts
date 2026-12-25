import * as THREE from 'three';
import { keysOf, type Timeline } from './importRig';
import { CANDELA } from './pluginLighting';

/** a lamp at a moment, in the model's coordinates */
interface LightState {
  position: number[];
  /** a point it shines at */
  target: number[];
  /** sRGB, 0 … 1 */
  color: number[];
  intensity: number;
}
export interface ImportedLight {
  name: string;
  kind: 'point' | 'spot';
  range: number;
  angle: number;
  /** frame by frame; a single one, if it rests */
  states: LightState[];
}

/** files measure light in their own ways, up to thousands of times too bright here: the strongest gets this much at most */
const MAX_INTENSITY = 10;
/** shortcut: every light slows each face drawn, so only the strongest come in; more once the view can sort them by place */
const MAX_LIGHTS = 16;
/** how far a channel may be off between two keys: metres, share */
const PLACE_OFF = 1e-3;
const SHARE_OFF = 2e-3;

type Lamp = THREE.PointLight | THREE.SpotLight;

const stateOf = (light: Lamp, conv: THREE.Matrix4): LightState => {
  const world = conv.clone().multiply(light.matrixWorld);
  const position = new THREE.Vector3().setFromMatrixPosition(world);
  const { r, g, b } = light.color.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  return {
    position: position.toArray(),
    target: position.add(new THREE.Vector3(0, 0, -1).transformDirection(world)).toArray(),
    color: [r, g, b],
    intensity: light.intensity / CANDELA,
  };
};
const partsOf = ({ position, target, color, intensity }: LightState) => [...position, ...target, ...color, intensity];

/** the lamps frame by frame while `clip` plays – undefined: they rest in it */
const sampled = (scene: THREE.Object3D, lamps: Lamp[], conv: THREE.Matrix4, clip: THREE.AnimationClip, fps: number) => {
  const rest = lamps.map((lamp) => partsOf(stateOf(lamp, conv)));
  const mixer = new THREE.AnimationMixer(scene);
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const states = lamps.map((): LightState[] => []);
  const frames = Math.max(1, Math.round(clip.duration * fps));
  for (let frame = 0; frame <= frames; frame++) {
    mixer.setTime(Math.min(clip.duration, Math.fround(frame / fps)));
    scene.updateMatrixWorld(true);
    lamps.forEach((lamp, number) => states[number].push(stateOf(lamp, conv)));
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(scene);
  scene.updateMatrixWorld(true);
  const moves = states.some((list, number) =>
    list.some((state) => partsOf(state).some((part, k) => Math.abs(part - rest[number][k]) > SHARE_OFF)),
  );
  return moves ? states : undefined;
};

/**
 * The scene's lamps placed by `conv` – a sun is none: the model has its own. They belong to the timeline, not to a clip: they
 * move as in `playing`, the motion the timeline gets, or as in the first one they move in.
 */
export const readLights = (
  scene: THREE.Object3D,
  conv: THREE.Matrix4,
  playing: THREE.AnimationClip | undefined,
  { fps }: Timeline,
): ImportedLight[] => {
  const lamps: Lamp[] = [];
  scene.traverse((object) => {
    if ((object as THREE.SpotLight).isSpotLight || (object as THREE.PointLight).isPointLight) {
      lamps.push(object as Lamp);
    }
  });
  if (!lamps.length) {
    return [];
  }
  let moving: LightState[][] | undefined;
  for (const clip of new Set([...(playing ? [playing] : []), ...scene.animations])) {
    moving ??= clip.duration > 0 ? sampled(scene, lamps, conv, clip, fps) : undefined;
  }
  const size = new THREE.Box3().setFromObject(scene).applyMatrix4(conv).getSize(new THREE.Vector3()).length();
  const lights = lamps.map((lamp, number) => {
    const states = moving?.[number] ?? [stateOf(lamp, conv)];
    const spot = (lamp as THREE.SpotLight).isSpotLight;
    const light: ImportedLight = {
      name: lamp.name,
      kind: spot ? 'spot' : 'point',
      // without an end of its own it reaches over the whole model
      range: lamp.distance || Math.max(10, Math.ceil(2 * size)),
      angle: spot ? THREE.MathUtils.radToDeg((lamp as THREE.SpotLight).angle) : 30,
      states,
    };
    return { light, peak: states.reduce((most, { intensity }) => Math.max(most, intensity), 0) };
  });
  const strongest = lights
    .filter(({ peak }) => peak > 0)
    .sort((a, b) => b.peak - a.peak)
    .slice(0, MAX_LIGHTS);
  const dim = Math.min(1, MAX_INTENSITY / (strongest[0]?.peak ?? 1));
  return strongest.map(({ light }) => ({
    ...light,
    states: light.states.map((state) => ({ ...state, intensity: state.intensity * dim })),
  }));
};

/** the light's keys as the animation plugin has them, moved by `shift`; a channel that rests has one */
export const lightTracks = ({ states }: ImportedLight, shift: THREE.Vector3, start: number) => {
  const moved = [...shift.toArray(), ...shift.toArray(), 0, 0, 0, 0];
  const frames = states.map((state) => partsOf(state).map((part, k) => part + moved[k]));
  return Object.fromEntries(
    ['x', 'y', 'z', 'tx', 'ty', 'tz', 'r', 'g', 'b', 'intensity'].map((channel, k) => {
      const values = frames.map((frame) => frame[k]);
      const off = k < 6 ? PLACE_OFF : SHARE_OFF;
      const rests = values.every((value) => Math.abs(value - values[0]) <= off);
      return [channel, { keys: keysOf(rests ? values.slice(0, 1) : values, start, off) }];
    }),
  );
};
