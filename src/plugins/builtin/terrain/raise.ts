// Raising or lowering a terrain by an exact amount (as SketchUp's Sandbox "Smoove" with a typed value): the grid point
// in the middle moves by the amount, the ground around it follows with a smooth bell out to the radius. Plain numbers,
// so scripts/checks/terrainRaise.check.mts runs it in node.

/** smooth bell-shaped falloff: 1 in the centre, 0 at the radius */
export const falloff = (distance: number, radius: number) => (distance >= radius ? 0 : 0.5 * (1 + Math.cos((Math.PI * distance) / radius)));

/** the grid's heights (row by row, from the grid's own origin) with x, y raised by `amount` (negative lowers) – a new array */
export const raiseHeights = (
  heights: number[],
  grid: { columns: number; rows: number; cellX: number; cellY: number },
  x: number,
  y: number,
  radius: number,
  amount: number,
) =>
  heights.map((height, index) => {
    const i = index % (grid.columns + 1),
      j = Math.floor(index / (grid.columns + 1));
    return height + amount * falloff(Math.hypot(i * grid.cellX - x, j * grid.cellY - y), radius);
  });

// ------------------------------------------------------------------ random ground
const hash = (i: number, j: number, seed: number) => {
  const wave = Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453;
  return wave - Math.floor(wave);
};
/** smooth noise, 0 … 1, with bumps one apart */
export const valueNoise = (x: number, y: number, seed: number) => {
  const i = Math.floor(x),
    j = Math.floor(y),
    fracX = x - i,
    fracY = y - j;
  const smoothX = fracX * fracX * (3 - 2 * fracX),
    smoothY = fracY * fracY * (3 - 2 * fracY);
  const corner00 = hash(i, j, seed),
    corner10 = hash(i + 1, j, seed),
    corner01 = hash(i, j + 1, seed),
    corner11 = hash(i + 1, j + 1, seed);
  return (corner00 * (1 - smoothX) + corner10 * smoothX) * (1 - smoothY) + (corner01 * (1 - smoothX) + corner11 * smoothX) * smoothY;
};

/** the grid's heights moved up and down at random, by `amount` where it is most, with bumps about `spread` apart – a new array */
export const quakeHeights = (
  heights: number[],
  grid: { columns: number; cellX: number; cellY: number },
  amount: number,
  spread: number,
  seed: number,
) => {
  const moves = heights.map((_, index) => {
    const x = ((index % (grid.columns + 1)) * grid.cellX) / spread,
      y = (Math.floor(index / (grid.columns + 1)) * grid.cellY) / spread;
    return [1, 2, 4].reduce((sum, octave) => sum + (valueNoise(x * octave, y * octave, seed + octave * 13) - 0.5) / octave, 0);
  });
  const most = moves.reduce((max, move) => Math.max(max, Math.abs(move)), 0) || 1;
  return heights.map((height, index) => height + (moves[index] / most) * amount);
};
