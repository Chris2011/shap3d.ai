/** a loop that passes a corner more than once, cut there into loops that pass each corner once */
export const simpleLoops = (cycle: number[]): number[][] => {
  const loops: number[][] = [];
  const path: number[] = [];
  const at = new Map<number, number>();
  for (const vertex of cycle) {
    const seen = at.get(vertex);
    if (seen !== undefined) {
      // from its first visit to now is a loop of its own; the path goes on from that corner
      const loop = path.splice(seen);
      loop.forEach((corner) => at.delete(corner));
      if (loop.length >= 3) {
        loops.push(loop);
      }
    }
    at.set(vertex, path.length);
    path.push(vertex);
  }
  if (path.length >= 3) {
    loops.push(path);
  }
  return loops;
};
