// The exploded view's numbers: how far each part of an assembly moves out – plain numbers only, tested in
// test/explode.test.ts; exploding.ts shows the parts there (display.place, the model stays as it is).

import { evaluate, setKey } from './curves.ts';
import type { Tracks } from './data.ts';

export type Vec = [number, number, number];

/** how far the parts move at 100 %: their distance from the assembly's middle, this many times over */
export const SPREAD = 1.5;

/** the exploded view a scene keeps: how far apart (0–1), and the ids of the parts */
export interface SceneExplode {
  amount: number;
  parts: number[];
}

/** what a scene says about the exploded view – undefined when it says nothing, or nothing that makes sense */
export const sceneExplode = (value: unknown): SceneExplode | undefined => {
  const { amount, parts } = (value ?? {}) as Partial<SceneExplode>;
  if (typeof amount !== 'number' || !(amount > 0) || !Array.isArray(parts)) {
    return undefined;
  }
  return { amount: Math.min(1, amount), parts: parts.filter((id) => Number.isInteger(id)) };
};

/**
 * Each part's offset at `amount` (0 – together, 1 – fully apart): away from the middle of all parts' middles, in
 * proportion to its distance. A part right in the middle moves up, so it still comes out of the others.
 */
export const explodeOffsets = (centres: Vec[], amount: number, lift = 0): Vec[] => {
  if (!centres.length) {
    return [];
  }
  const middle = centres.reduce((sum, centre) => sum.map((value, axis) => value + centre[axis] / centres.length) as Vec, [0, 0, 0] as Vec);
  const share = Math.min(1, Math.max(0, amount)) * SPREAD;
  return centres.map((centre) => {
    const away = centre.map((value, axis) => value - middle[axis]) as Vec;
    if (Math.hypot(...away) < 1e-9) {
      return [0, 0, lift * share];
    }
    return away.map((value) => value * share) as Vec;
  });
};

/**
 * Keys a part's move: from where its keys put it at `frame` (without any: where it rests) to `offset` away from its
 * rest at `end`. Keys between the two go, they would bend the move.
 */
export const keyOffset = (tracks: Tracks, rest: Vec, offset: Vec, frame: number, end: number) => {
  (['x', 'y', 'z'] as const).forEach((channel, axis) => {
    const track = (tracks[channel] ??= { keys: [] });
    const from = track.keys.length ? evaluate(track, frame, channel) : rest[axis];
    track.keys = track.keys.filter((key) => key.frame <= frame || key.frame >= end);
    setKey(track, frame, from, channel);
    setKey(track, end, Math.round((rest[axis] + offset[axis]) * 1e6) / 1e6, channel);
  });
};

/** eased 0 → 1 over a move (slow start and end) */
export const ease = (time: number) => {
  const clamped = Math.min(1, Math.max(0, time));
  return clamped * clamped * (3 - 2 * clamped);
};
