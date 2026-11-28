// The history of a model's procedures: every procedural group (solid tools, Follow Me, rounded edges, mirror, pattern,
// Copy Along) as a step, in the order they were made – and rolling back to a step, after which the later ones show
// their inputs instead of their results until they are rolled forward again.
import type { Entities, Instance } from './model';

export interface ProcedureStep {
  instance: Instance;
  /** the groups it lies in, from the model down – the context to open to select it */
  path: Instance[];
  /** how many procedures it lies inside (as an input of theirs) */
  depth: number;
}

/**
 * Every procedural group of the model as a step, oldest first (definitions are numbered as they are made). A component
 * used several times is one step; procedures inside another one's inputs come before it.
 */
export const procedureSteps = (root: Entities): ProcedureStep[] => {
  const steps: ProcedureStep[] = [];
  const seen = new Set<unknown>();
  const walk = (entities: Entities, path: Instance[], depth: number) => {
    for (const instance of entities.instances.values()) {
      const definition = instance.definition;
      const inner = definition.procedure ? depth + 1 : depth;
      if (definition.procedure && !seen.has(definition)) {
        seen.add(definition);
        steps.push({ instance, path, depth });
      }
      walk(definition.entities, [...path, instance], inner);
    }
  };
  walk(root, [], 0);
  return steps.sort((a, b) => a.instance.definition.id - b.instance.definition.id);
};

/** the step the model is rolled back to: the last one not suppressed before the first suppressed one, or null (none rolled back) */
export const rolledBackTo = (steps: ProcedureStep[]) => {
  const first = steps.findIndex((step) => step.instance.definition.procedure?.suppressed);
  return first < 0 ? null : first - 1;
};

/** rolls back to step `index` (-1: before the first) – the later steps are suppressed; null rolls everything forward */
export const rollBack = (steps: ProcedureStep[], index: number | null) => {
  steps.forEach((step, position) => {
    const procedure = step.instance.definition.procedure!;
    if (index !== null && position > index) {
      procedure.suppressed = true;
    } else {
      delete procedure.suppressed;
    }
  });
};
