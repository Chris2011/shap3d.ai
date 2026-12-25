import { evaluate, STEPPED } from './curves.ts';
import type { Key, Track, Tracks } from './data.ts';
import { eulersOf, multiply, rotationOf, transpose, type Matrix3 } from './joint.ts';

// One motion that goes over into another: the first one's keys, some frames in which both are mixed, then the second one's.

const TURNS = ['rx', 'ry', 'rz'];

/** how far a channel may be off between two keys: metres, degrees, share */
const offOf = (channel: string) => (TURNS.includes(channel) ? 0.01 : ['x', 'y', 'z'].includes(channel) ? 1e-4 : 2e-4);

/** the values of the frames as few keys: only where a straight line between two keys would miss one by more than `off` */
const fewKeys = (values: number[], start: number, off: number): Key[] => {
  const kept = new Set([0, values.length - 1]);
  const spans = [[0, values.length - 1]];
  while (spans.length) {
    const [from, to] = spans.pop()!;
    let worst = off;
    let at = -1;
    for (let k = from + 1; k < to; k++) {
      const miss = Math.abs(values[from] + ((values[to] - values[from]) * (k - from)) / (to - from) - values[k]);
      if (miss > worst) {
        [worst, at] = [miss, k];
      }
    }
    if (at > 0) {
      kept.add(at);
      spans.push([from, at], [at, to]);
    }
  }
  return [...kept].sort((a, b) => a - b).map((k) => ({ frame: start + k, value: values[k], interp: 'linear' }));
};

/** the turn a share of the way from one to the other, the short way round about one axis */
const turnBetween = (from: Matrix3, to: Matrix3, share: number): Matrix3 => {
  const way = multiply(transpose(from), to);
  const angle = Math.acos(Math.max(-1, Math.min(1, (way[0][0] + way[1][1] + way[2][2] - 1) / 2)));
  if (angle < 1e-6) {
    return from;
  }
  let axis = [way[2][1] - way[1][2], way[0][2] - way[2][0], way[1][0] - way[0][1]];
  if (Math.PI - angle < 1e-3) {
    // half a turn: the axis stands in the part that is the same on both sides of the diagonal
    const k = [0, 1, 2].reduce((most, at) => (way[at][at] > way[most][most] ? at : most), 0);
    axis = [0, 1, 2].map((at) => way[at][k] + way[k][at] + (at === k ? 2 : 0));
  }
  const length = Math.hypot(...axis);
  const [x, y, z] = axis.map((part) => part / length);
  const [c, s] = [Math.cos(angle * share), Math.sin(angle * share)];
  const d = 1 - c;
  return multiply(from, [
    [c + x * x * d, x * y * d - z * s, x * z * d + y * s],
    [y * x * d + z * s, c + y * y * d, y * z * d - x * s],
    [z * x * d - y * s, z * y * d + x * s, c + z * z * d],
  ]);
};

export interface BlendRange {
  /** the first frame of both motions, and their last ones */
  start: number;
  fromEnd: number;
  toEnd: number;
  /** so many frames long both are mixed */
  frames: number;
}

/**
 * The keys of a group in the motion that goes over from one into the other. `restOf`: a channel's value without keys – it
 * goes from or to that if only one of the two has it.
 */
export const blendTracks = (from: Tracks, to: Tracks, restOf: (channel: string) => number, range: BlendRange): Tracks => {
  const { start, fromEnd, toEnd } = range;
  // a motion cannot be mixed for longer than it is
  const mixed = Math.max(0, Math.min(range.frames, fromEnd - start, toEnd - start));
  const join = fromEnd - mixed;
  const count = join + toEnd - 2 * start + 1;
  const valueOf = (tracks: Tracks, channel: string, frame: number) =>
    tracks[channel]?.keys.length ? evaluate(tracks[channel]!, frame, channel) : restOf(channel);
  const shares = Array.from({ length: count }, (_, k) => {
    const part = mixed ? Math.min(1, Math.max(0, (start + k - join) / mixed)) : start + k > join ? 1 : 0;
    return part * part * (3 - 2 * part);
  });
  /** what both have at a frame of the new motion */
  const both = (channel: string, k: number) => [valueOf(from, channel, start + k), valueOf(to, channel, start + k - (join - start))];
  const values: Record<string, number[]> = {};
  const used = (channel: string) => !!(from[channel]?.keys.length || to[channel]?.keys.length);
  for (const channel of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (used(channel) && !TURNS.includes(channel)) {
      values[channel] = shares.map((share, k) => {
        const [a, b] = both(channel, k);
        return STEPPED.has(channel) ? (share < 0.5 ? a : b) : a + (b - a) * share;
      });
    }
  }
  if (TURNS.some(used)) {
    let before: number[] | undefined;
    const turns = shares.map((share, k) => {
      const pairs = TURNS.map((channel) => both(channel, k));
      const [a, b] = [0, 1].map((side) => pairs.map((pair) => pair[side]) as [number, number, number]);
      const ways = share === 0 ? [a] : share === 1 ? [b] : eulersOf(turnBetween(rotationOf(...a), rotationOf(...b), share));
      // the reading nearest the frame before, so no channel jumps
      const near = ways
        .map((angles) => (before ? angles.map((angle, at) => angle + 360 * Math.round((before![at] - angle) / 360)) : angles))
        .map((angles) => ({ angles, far: angles.reduce((sum, angle, at) => sum + Math.abs(angle - (before?.[at] ?? angle)), 0) }))
        .reduce((best, way) => (way.far < best.far ? way : best)).angles;
      before = near;
      return near;
    });
    TURNS.forEach((channel, at) => {
      values[channel] = turns.map((angles) => angles[at]);
    });
  }
  return Object.fromEntries(
    Object.entries(values).map(([channel, list]): [string, Track] => [
      channel,
      {
        keys: STEPPED.has(channel)
          ? list.flatMap((value, k) => (k && value === list[k - 1] ? [] : [{ frame: start + k, value, interp: 'constant' as const }]))
          : fewKeys(list, start, offOf(channel)),
      },
    ]),
  );
};
