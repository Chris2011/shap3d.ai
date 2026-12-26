import * as THREE from 'three';
import type { Timeline } from './importRig';
import { channelTracks, sampleMoving } from './importSamples';
import { CANDELA } from './pluginLighting';

/** a lamp at a moment, in the model's coordinates */
interface LightState {
  position: number[];
  /** a point it shines at */
  target: number[];
  /** sRGB, 0 … 1 */
  color: number[];
  intensity: number;
  /** metres */
  range: number;
  /** a spot's cone, degrees from its axis */
  angle: number;
}
export interface ImportedLight {
  name: string;
  kind: 'point' | 'spot';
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
/** metres of range, degrees of the cone */
const REACH_OFF = 0.02;

type Lamp = THREE.PointLight | THREE.SpotLight;

/** `far`: the range of a lamp without an end of its own */
const stateOf = (light: Lamp, conv: THREE.Matrix4, far: number): LightState => {
  const world = conv.clone().multiply(light.matrixWorld);
  const position = new THREE.Vector3().setFromMatrixPosition(world);
  const { r, g, b } = light.color.getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
  return {
    position: position.toArray(),
    target: position.add(new THREE.Vector3(0, 0, -1).transformDirection(world)).toArray(),
    color: [r, g, b],
    intensity: light.intensity / CANDELA,
    range: light.distance || far,
    angle: (light as THREE.SpotLight).isSpotLight ? THREE.MathUtils.radToDeg((light as THREE.SpotLight).angle) : 30,
  };
};
const partsOf = ({ position, target, color, intensity, range, angle }: LightState) => [
  ...position,
  ...target,
  ...color,
  intensity,
  range,
  angle,
];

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
  // without an end of its own a lamp reaches over the whole model
  const size = new THREE.Box3().setFromObject(scene).applyMatrix4(conv).getSize(new THREE.Vector3()).length();
  const far = Math.max(10, Math.ceil(2 * size));
  const moving = sampleMoving(scene, lamps, playing, fps, (lamp) => stateOf(lamp as Lamp, conv, far), partsOf);
  const lights = lamps.map((lamp, number) => {
    const states = moving?.[number] ?? [stateOf(lamp, conv, far)];
    const spot = (lamp as THREE.SpotLight).isSpotLight;
    const light: ImportedLight = {
      name: lamp.name,
      kind: spot ? 'spot' : 'point',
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

/** the light's keys as the animation plugin has them, moved by `shift`; a channel that rests has one, the range and the cone then have none */
export const lightTracks = ({ states }: ImportedLight, shift: THREE.Vector3, start: number) => {
  const moved = [...shift.toArray(), ...shift.toArray(), 0, 0, 0, 0, 0, 0];
  const frames = states.map((state) => partsOf(state).map((part, k) => part + moved[k]));
  const { range, angle, ...tracks } = channelTracks(
    ['x', 'y', 'z', 'tx', 'ty', 'tz', 'r', 'g', 'b', 'intensity', 'range', 'angle'],
    frames,
    start,
    (channel) => (channel < 6 ? PLACE_OFF : channel < 10 ? SHARE_OFF : REACH_OFF),
  );
  return { ...tracks, ...(range.keys.length > 1 && { range }), ...(angle.keys.length > 1 && { angle }) };
};
