// Self-check of the procedure history – run with: node scripts/checks/procedureHistory.check.mts
import assert from 'node:assert/strict';
import { procedureSteps, rollBack, rolledBackTo } from '../../src/core/procedureHistory.ts';
import type { Entities, Instance } from '../../src/core/model.ts';

// just what the history reads: instances with definitions (id, procedure, entities)
let nextId = 1;
const entities = (...instances: Instance[]) =>
  ({ instances: new Map(instances.map((instance) => [instance.id, instance])) }) as unknown as Entities;
const group = (definitionId: number, procedure: string | null, inside: Entities = entities()) =>
  ({
    id: nextId++,
    name: '',
    definition: { id: definitionId, entities: inside, procedure: procedure ? { kind: procedure, params: {} } : undefined },
  }) as unknown as Instance;

// a pattern (made last) of a mirror (made first); beside it a plain group holding rounded edges, and a second copy of the mirror's component
const mirror = group(10, 'mirror');
const pattern = group(30, 'pattern', entities(mirror));
const edges = group(20, 'edges');
const plain = group(5, null, entities(edges));
const mirrorAgain = { ...mirror, id: nextId++ } as Instance;
const steps = procedureSteps(entities(pattern, plain, mirrorAgain));

assert.deepEqual(
  steps.map((step) => step.instance.definition.id),
  [10, 20, 30],
  'oldest first, a component once',
);
assert.equal(steps[0].depth, 1, 'the mirror lies inside the pattern');
assert.deepEqual(
  steps[1].path.map((instance) => instance.definition.id),
  [5],
  'the context to open for the edges is the plain group',
);

assert.equal(rolledBackTo(steps), null);
rollBack(steps, 0);
assert.deepEqual(
  steps.map((step) => !!step.instance.definition.procedure!.suppressed),
  [false, true, true],
);
assert.equal(rolledBackTo(steps), 0);
rollBack(steps, -1);
assert.equal(rolledBackTo(steps), -1, 'before the first step');
rollBack(steps, null);
assert.ok(
  steps.every((step) => !('suppressed' in step.instance.definition.procedure!)),
  'rolled forward: nothing left behind',
);
console.log('procedureHistory: all checks passed');
