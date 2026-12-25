import type { ObjectAnimation, SceneAnimation, Tracks, Vec } from './data';

/**
 * The clips of a group – motions a file brought along or made here, of which one plays. That one's keys are the group's tracks, so
 * everything else works on them as ever; the others wait in `clips`.
 */

/** the tracks shown and those of the clips that wait */
export const allTracks = ({ tracks, clips = [] }: ObjectAnimation) => [tracks, ...clips.map((clip) => clip.tracks)];

/** the tracks of a clip, whether it plays or waits – undefined: the group does not have it */
export const tracksOfClip = ({ tracks, clip, clips = [] }: ObjectAnimation, name: string) =>
  name === clip ? tracks : clips.find((entry) => entry.name === name)?.tracks;

/** plays another clip: its keys become the group's, the ones there were wait in the clip they belong to */
export const showClip = (animation: ObjectAnimation, name: string) => {
  const clips = animation.clips ?? [];
  const wanted = clips.find((clip) => clip.name === name);
  const shown = clips.find((clip) => clip.name === animation.clip);
  if (!wanted || wanted === shown) {
    return;
  }
  if (shown) {
    shown.tracks = animation.tracks;
  }
  animation.tracks = wanted.tracks;
  wanted.tracks = {};
  animation.clip = name;
};

/** gives a group the clips of the whole it lies in; keys it got without having any belong to the clip that plays */
export const joinClips = (animation: ObjectAnimation, names: string[], shown: string | undefined) => {
  const clips = (animation.clips ??= []);
  for (const name of names) {
    if (!clips.some((clip) => clip.name === name)) {
      clips.push({ name, tracks: {} });
    }
  }
  animation.clip ??= shown;
};

export const renameClip = (animation: ObjectAnimation, name: string, to: string) => {
  for (const clip of animation.clips ?? []) {
    if (clip.name === name) {
      clip.name = to;
    }
  }
  if (animation.clip === name) {
    animation.clip = to;
  }
};

/** takes a clip and its keys away; if it plays, `next` does then – without one the group has neither clips nor keys left */
export const removeClip = (animation: ObjectAnimation, name: string, next: string | undefined) => {
  if (next === undefined) {
    animation.tracks = {};
    delete animation.clip;
    delete animation.clips;
    return;
  }
  if (animation.clip === name) {
    showClip(animation, next);
  }
  animation.clips = animation.clips?.filter((clip) => clip.name !== name);
};

/** the first free name "Clip 1", "Clip 2" … – "Walk 2", if there is a "Walk" */
export const freeName = (names: string[], base: string) => {
  let number = names.includes(base) ? 2 : 1;
  while (names.includes(`${base} ${number}`)) {
    number++;
  }
  return `${base} ${number}`;
};

/** the pivot moved by `shift`: the keyed places go with it, so all stays where it was (exact for groups not turned or scaled) */
export const shiftPlaces = (animation: ObjectAnimation, shift: Vec) => {
  for (const tracks of allTracks(animation)) {
    for (const [index, channel] of ['x', 'y', 'z'].entries()) {
      for (const key of tracks[channel]?.keys ?? []) {
        key.value += shift[index];
      }
    }
  }
};

/** the last frame with a key – 0: there is none */
export const lastKey = (all: Tracks[]) =>
  all.reduce(
    (last, tracks) =>
      Object.values(tracks).reduce((latest, track) => (track?.keys ?? []).reduce((frame, key) => Math.max(frame, key.frame), latest), last),
    0,
  );

/** where the timeline ends once the last key moved: with it if it ended there, a longer one only grows */
export const endAfter = ({ start, end }: Pick<SceneAnimation, 'start' | 'end'>, before: number, after: number) =>
  after <= start ? end : end > before ? Math.max(end, after) : after;
