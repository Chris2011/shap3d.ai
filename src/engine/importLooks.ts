import * as THREE from 'three';
import { keysOf, type Timeline } from './importRig';

/** how far a share (0 … 1) may be off between two keys */
const OFF = 2e-3;

/**
 * How a file's materials change over time. three.js binds tracks to the objects of a scene, not to their materials, so a
 * loader puts them into the `userData` of the clip.
 */
export interface MaterialTracks {
  /** of the three.js material */
  uuid: string;
  /** linear, as three.js keeps colours */
  color?: THREE.ColorKeyframeTrack;
  opacity?: THREE.NumberKeyframeTrack;
}
export const materialTracksOf = (clip: THREE.AnimationClip) => (clip.userData.materials ?? []) as MaterialTracks[];

/** channels of a material as the animation plugin has them – r, g, b (sRGB) and opacity, 0 … 1 – frame by frame */
export type MaterialLook = Record<string, number[]>;

/**
 * The materials that change, by the uuid of the three.js material. They belong to the timeline, not to a clip: they change
 * as in `playing`, the motion the timeline gets, or as in the first one that changes any.
 */
export const readLooks = (scene: THREE.Object3D, playing: THREE.AnimationClip | undefined, { fps }: Timeline) => {
  const looks = new Map<string, MaterialLook>();
  const clip = [...(playing ? [playing] : []), ...scene.animations].find((entry) => materialTracksOf(entry).length);
  if (!clip) {
    return looks;
  }
  const frames = Math.max(1, Math.round(clip.duration * fps));
  const times = Array.from({ length: frames + 1 }, (_, frame) => Math.min(clip.duration, frame / fps));
  /** the values of a track at the frames, a list per frame */
  const sampled = (track: THREE.KeyframeTrack) => {
    const between = (track as unknown as { createInterpolant: () => THREE.Interpolant }).createInterpolant();
    return times.map((time) => [...between.evaluate(time)] as number[]);
  };
  const shade = new THREE.Color();
  for (const { uuid, color, opacity } of materialTracksOf(clip)) {
    const look: MaterialLook = {};
    if (color) {
      const shades = sampled(color).map((part) => shade.fromArray(part).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace));
      look.r = shades.map(({ r }) => r);
      look.g = shades.map(({ g }) => g);
      look.b = shades.map(({ b }) => b);
    }
    if (opacity) {
      look.opacity = sampled(opacity).map(([value]) => value);
    }
    looks.set(uuid, look);
  }
  return looks;
};

/** the keys of a material as the animation plugin has them; a channel that rests has one */
export const lookTracks = (look: MaterialLook, start: number) =>
  Object.fromEntries(
    Object.entries(look).map(([channel, values]) => {
      const rests = values.every((value) => Math.abs(value - values[0]) <= OFF);
      return [channel, { keys: keysOf(rests ? values.slice(0, 1) : values, start, OFF) }];
    }),
  );
