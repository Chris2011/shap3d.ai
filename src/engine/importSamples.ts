import * as THREE from 'three';
import { keysOf } from './importRig';

/** how far a value may leave its rest and count as resting still: metres, shares, degrees */
const RESTS = 2e-3;

/**
 * What `read` finds for each of `objects` (lamps, cameras) frame by frame while a clip plays: `playing`, the motion the
 * timeline gets, or else the first clip that changes any of it. `undefined`: they rest in all of them.
 */
export const sampleMoving = <T>(
  scene: THREE.Object3D,
  objects: THREE.Object3D[],
  playing: THREE.AnimationClip | undefined,
  fps: number,
  read: (object: THREE.Object3D, number: number) => T,
  partsOf: (state: T) => number[],
): T[][] | undefined => {
  // only what carries them matters
  const names = new Set<string>();
  for (const object of objects) {
    for (let above: THREE.Object3D | null = object; above; above = above.parent) {
      names.add(above.uuid);
      if (above.name) {
        names.add(above.name);
      }
    }
  }
  const rest = objects.map((object, number) => partsOf(read(object, number)));
  for (const clip of new Set([...(playing ? [playing] : []), ...scene.animations])) {
    const tracks = clip.tracks.filter(({ name }) => names.has(THREE.PropertyBinding.parseTrackName(name).nodeName));
    if (!tracks.length || !(clip.duration > 0)) {
      continue;
    }
    const mixer = new THREE.AnimationMixer(scene);
    const action = mixer.clipAction(new THREE.AnimationClip(clip.name, clip.duration, tracks)).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const states = objects.map((): T[] => []);
    const frames = Math.max(1, Math.round(clip.duration * fps));
    for (let frame = 0; frame <= frames; frame++) {
      // as exact as tracks store their times, else a step comes a frame late
      mixer.setTime(Math.min(clip.duration, Math.fround(frame / fps)));
      scene.updateMatrixWorld(true);
      objects.forEach((object, number) => states[number].push(read(object, number)));
    }
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
    scene.updateMatrixWorld(true);
    if (states.some((list, number) => changes(list.map(partsOf), rest[number]))) {
      return states;
    }
  }
  return undefined;
};

/** whether any of the frames leaves the values of `rest` */
export const changes = (frames: number[][], rest: number[]) =>
  frames.some((parts) => parts.some((part, k) => Math.abs(part - rest[k]) > RESTS));

/** the keys of the channels, whose values lie side by side in each frame; a channel that rests has one. `off`: how far a key may miss */
export const channelTracks = (channels: string[], frames: number[][], start: number, off: (channel: number) => number) =>
  Object.fromEntries(
    channels.map((channel, k) => {
      const values = frames.map((frame) => frame[k]);
      const rests = values.every((value) => Math.abs(value - values[0]) <= off(k));
      return [channel, { keys: keysOf(rests ? values.slice(0, 1) : values, start, off(k)) }];
    }),
  );
