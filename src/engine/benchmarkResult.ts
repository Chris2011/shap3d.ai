import type { ViewQuality } from './viewQuality';

/** how one quality level did */
export interface BenchmarkResult {
  quality: ViewQuality;
  /** milliseconds a frame takes in the middle … */
  frame: number;
  /** … and the slowest one in twenty */
  slow: number;
  /** pictures per second */
  rate: number;
  /** a small picture of it (data URL) */
  image: string;
}

/** the times of some frames (ms) summed up */
export const sumUp = (times: number[]) => {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
  const frame = at(0.5);
  return { frame, slow: at(0.95), rate: 1000 / frame };
};

/** 60 pictures per second, and the slow ones still at 40 */
const FLUID = { frame: 1000 / 60, slow: 1000 / 40 };
/** the best level that runs fluidly – "standard" when none does; results from the plainest to the finest */
export const bestQuality = (results: Pick<BenchmarkResult, 'quality' | 'frame' | 'slow'>[]): ViewQuality =>
  results.reduce<ViewQuality>(
    (best, { quality, frame, slow }) => (frame <= FLUID.frame && slow <= FLUID.slow ? quality : best),
    'standard',
  );
