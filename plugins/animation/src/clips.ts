import type { ObjectAnimation, SceneAnimation, Tracks, Vec } from './data';

/**
 * The clips of a group – the motions an imported file has, of which one plays. That one's keys are the group's tracks, so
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
