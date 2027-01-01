/**
 * Undo steps kept as text, which takes a fraction of the memory of the same snapshot as objects. Most steps
 * change little: a group that stayed the same shares one text with the steps before it.
 */
export interface PackedSnapshot {
  rest: string;
  /** materials and environment: can hold big pictures, and most steps leave them alone */
  pictures: string;
  root: string;
  definitions: string[];
  /** roughly the texts it does not share with the step before it */
  bytes: number;
}

/** older undo steps go when the history takes more than this */
export const HISTORY_BUDGET_BYTES = 256 * 1024 * 1024;

/** every definition's text starts with its id */
const idOf = (text: string) => /^\{"id":(\d+)/.exec(text)?.[1];

/**
 * Packs a snapshot, taking the texts that stayed the same from the steps next to it: `before`, which it follows, and
 * `after`. Both come from the history itself, so steps go on sharing after a reload or a change of tabs.
 */
export const packSnapshot = (snapshot: any, before?: PackedSnapshot, after?: PackedSnapshot): PackedSnapshot => {
  let bytes = 0;
  const shared = (text: string, earlier?: string, later?: string) => {
    if (text === earlier) {
      return earlier;
    }
    bytes += text.length;
    return text === later ? later : text;
  };
  const byId = (step?: PackedSnapshot) => new Map(step?.definitions.map((text) => [idOf(text), text]));
  const earlier = byId(before);
  const later = byId(after);
  const definitions = snapshot.definitions.map((definition: any) => {
    const id = String(definition.id);
    return shared(JSON.stringify(definition), earlier.get(id), later.get(id));
  });
  const root = shared(JSON.stringify(snapshot.root), before?.root, after?.root);
  const pictures = shared(
    JSON.stringify({ materials: snapshot.materials, environment: snapshot.environment }),
    before?.pictures,
    after?.pictures,
  );
  const rest = JSON.stringify({ ...snapshot, definitions: undefined, root: undefined, materials: undefined, environment: undefined });
  return { rest, pictures, root, definitions, bytes: bytes + rest.length };
};

/** all texts of a step, shared or not */
const fullSize = (step: PackedSnapshot) =>
  step.definitions.reduce((sum, text) => sum + text.length, step.rest.length + step.pictures.length + step.root.length);

/** how many of the oldest steps have to go for the rest to fit the budget – the newest always stays */
export const stepsToDrop = (steps: PackedSnapshot[], most: number, budget = HISTORY_BUDGET_BYTES) => {
  // the oldest step left holds all its texts alone, the ones after it only what they do not share
  let added = steps.slice(1).reduce((sum, step) => sum + step.bytes, 0);
  let drop = 0;
  while (drop < steps.length - 1 && (steps.length - drop > most || fullSize(steps[drop]) + added > budget)) {
    drop++;
    added -= steps[drop].bytes;
  }
  return drop;
};

export const unpackSnapshot = (packed: PackedSnapshot) => ({
  ...JSON.parse(packed.rest),
  ...JSON.parse(packed.pictures),
  root: JSON.parse(packed.root),
  definitions: packed.definitions.map((text) => JSON.parse(text)),
});
