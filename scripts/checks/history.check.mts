// Undo steps share the texts that stay the same and keep to their budget; deleted groups leave the model, and pasting
// brings back what it needs.
// Run: node --experimental-strip-types scripts/checks/history.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import { packSnapshot, stepsToDrop, unpackSnapshot, type PackedSnapshot } from '../../src/engine/history.ts';
import type * as DocumentModule from '../../src/core/document.ts';
import type * as ModelModule from '../../src/core/model.ts';

// ------------------------------------------------------------ texts
const snapshot = (name: string, ...contents: string[]) => ({
  name,
  definitions: contents.map((content, index) => ({ id: index + 1, content })),
  root: { faces: [] },
  materials: [{ name: 'Brick' }],
});
/** the same texts as other strings, as after a reload */
const reloaded = (step: PackedSnapshot): PackedSnapshot => JSON.parse(JSON.stringify(step));
const big = 'x'.repeat(10_000);

const first = packSnapshot(snapshot('a', big, 'small'));
const second = packSnapshot(snapshot('a', big, 'changed'), reloaded(first));
assert.deepEqual(unpackSnapshot(second), { ...snapshot('a', big, 'changed') });
assert.ok(first.bytes > 10_000 && second.bytes < 200, `only the change counts: ${second.bytes}`);
// undone: the step between two others takes from both, and only what the one before does not have counts
const between = packSnapshot(snapshot('a', big, 'changed', big), first, packSnapshot(snapshot('a', big, 'x', big)));
assert.ok(between.bytes > 10_000);
assert.deepEqual(unpackSnapshot(between).definitions.length, 3);

// ------------------------------------------------------------ budget
const steps = [first];
for (let i = 0; i < 9; i++) {
  steps.push(packSnapshot(snapshot('a', big, `step ${i}`), steps[steps.length - 1]));
}
assert.equal(stepsToDrop(steps, 100, 20_000), 0, 'ten steps that share the big part fit');
assert.equal(stepsToDrop(steps, 4, 20_000), 6, 'too many steps');
// without the big part's first step the others still hold it: dropping does not help, the newest stays
assert.equal(stepsToDrop(steps, 100, 5000), 9);
const different = [1, 2, 3, 4].map((digit) => packSnapshot(snapshot('a', String(digit).repeat(10_000))));
assert.equal(stepsToDrop(different, 100, 25_000), 2);
assert.equal(stepsToDrop([], 100), 0);

// ------------------------------------------------------------ groups that are gone
const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
try {
  const { Model } = (await server.ssrLoadModule('/src/core/document.ts')) as typeof DocumentModule;
  const { Entities } = (await server.ssrLoadModule('/src/core/model.ts')) as typeof ModelModule;
  const THREE = await server.ssrLoadModule('three');
  const place = (into: ModelModule.Entities, definition: ModelModule.Definition) => into.addInstance(definition, new THREE.Matrix4(), '');
  const names = (model: DocumentModule.Model) => [...model.definitions.values()].map((definition) => definition.name).sort();

  const model = new Model();
  const screw = model.newDefinition('screw', true);
  const inScrew = model.newDefinition('thread', false);
  place(screw.entities, inScrew);
  const shelf = model.newDefinition('shelf', false);
  place(shelf.entities, screw);
  place(shelf.entities, model.newDefinition('board', false));
  const placed = place(model.root, shelf);
  model.purge(true);
  assert.deepEqual(names(model), ['board', 'screw', 'shelf', 'thread'], 'all in use');
  model.root.instances.delete(placed.id);
  model.purge(true);
  assert.deepEqual(names(model), ['screw', 'thread'], 'the component stays, with the group inside it');
  model.purge();
  assert.deepEqual(names(model), []);

  // the shelf was copied before: its screw comes back with it
  const clip = new Entities();
  place(clip, shelf);
  const paste = (into: DocumentModule.Model) => {
    into.adopt(clip);
    into.root.merge(clip, new THREE.Matrix4(), into, undefined, true);
    const saved = into.toJSON();
    const ids = new Set(saved.definitions.map((definition: { id: number }) => definition.id));
    for (const { entities } of [{ entities: saved.root }, ...saved.definitions]) {
      assert.ok(
        entities.instances.every((instance: { definition: number }) => ids.has(instance.definition)),
        'nothing placed is missing',
      );
    }
    const again = new Model();
    again.load(saved);
    const copy = [...again.root.instances.values()].pop()!;
    assert.deepEqual(
      [...copy.definition.entities.instances.values()].map((instance) => instance.definition.name).sort(),
      ['board', 'screw'],
      'complete after saving',
    );
  };
  paste(model);
  paste(model);
  assert.equal(names(model).filter((name) => name === 'screw').length, 1, 'one screw, shared');
  // in another model whose component has the same id
  const other = new Model();
  const nut = other.newDefinition('nut', true);
  other.definitions.delete(nut.id);
  nut.id = screw.id;
  other.definitions.set(nut.id, nut);
  paste(other);
  assert.ok(names(other).includes('nut') && names(other).includes('screw'));
} finally {
  await server.close();
}
console.log('history: all checks passed');
