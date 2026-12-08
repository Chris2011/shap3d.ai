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
