/** what Ted notices: a step taken, undone or redone (by its label, e.g. "tools.move"), or a tool taken */
export interface TedEvent {
  kind: 'step' | 'undo' | 'redo' | 'tool';
  name: string;
}

/** the tips Ted can give – `ted.tip.<id>` is the text; `tool` the tool his button takes */
export const TIPS = [
  // moved and undone again and again: the arrow keys hold the direction
  { id: 'moveUndone', tool: null },
  // rectangles drawn line by line
  { id: 'linesToRectangle', tool: 'rectangle' },
  // one copy after the other: "5x" after the first copies the rest at once
  { id: 'copyOneByOne', tool: null },
  // the orbit tool taken again and again: the middle mouse button turns the view in every tool
  { id: 'orbitTool', tool: null },
] as const;
export type TipId = (typeof TIPS)[number]['id'];

/** how far back Ted looks */
export const WINDOW = 40;

const isStep = (event: TedEvent | undefined, name: string) => event?.kind === 'step' && event.name === name;

/** runs of steps of one label in a row (other events end a run) – their lengths */
const runs = (events: TedEvent[], name: string) => {
  const lengths: number[] = [];
  let length = 0;
  for (const event of events) {
    if (isStep(event, name)) {
      length++;
    } else if (length) {
      lengths.push(length);
      length = 0;
    }
  }
  if (length) {
    lengths.push(length);
  }
  return lengths;
};

/** the first tip the last events call for that was not given yet – null when none */
export const tipFor = (events: TedEvent[], given: readonly string[]): TipId | null => {
  const recent = events.slice(-WINDOW);
  const wanted: Record<TipId, () => boolean> = {
    moveUndone: () => recent.filter((event, index) => isStep(event, 'tools.move') && recent[index + 1]?.kind === 'undo').length >= 3,
    // four lines in a row, twice – without the rectangle tool in between
    linesToRectangle: () =>
      !recent.some((event) => event.kind === 'tool' && event.name === 'rectangle') &&
      runs(recent, 'tools.line').filter((length) => length >= 4).length >= 2,
    copyOneByOne: () => runs(recent, 'commands.copy').some((length) => length >= 3),
    orbitTool: () => recent.filter((event) => event.kind === 'tool' && event.name === 'orbit').length >= 3,
  };
  return TIPS.find((tip) => !given.includes(tip.id) && wanted[tip.id]())?.id ?? null;
};
