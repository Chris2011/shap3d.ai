import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readHumanData, readHumanMap, shapeVertices, unpack } from '../src/data.ts';
import { detailWeights, keepModifiers, toMhm } from '../src/details.ts';
import { DEFAULT_VALUES } from '../src/macro.ts';
import { LIBRARY_PREFIX, parseTarget, targetOn } from '../src/libraryTargets.ts';

const asset = async (name: string) => unpack(new Blob([readFileSync(new URL(`../assets/${name}`, import.meta.url))]));

test('a .target file: decimetres and Y up become metres and Z up, comments and broken lines left out', () => {
  const read = parseTarget('# basemesh hm08\n12 1 2 3\n\n40 -0.5 0 0.25\nnonsense line\n');
  assert.deepEqual([...read.keys()], [12, 40]);
  assert.deepEqual(read.get(12), [0.1, -0.3, 0.2]);
  assert.deepEqual(read.get(40), [-0.05, -0.025, 0]);
});

test('only the vertices a mesh has, by its own numbers', () => {
  const target = targetOn(parseTarget('7 1 0 0\n9 0 1 0\n'), [9, 3, 7]);
  assert.deepEqual([...target.indices], [0, 2]);
  assert.deepEqual(
    [...target.offsets].map((value) => Math.round(value * 1e6) / 1e6 + 0),
    [0, 0, 0.1, 0.1, 0, 0],
  );
});

test('a library target shapes the body like a detail slider, and stays out of the .mhm', async () => {
  const body = readHumanData(await asset('makehuman.s3dh'));
  const map = readHumanMap(await asset('map.s3dh'));
  const mod = `${LIBRARY_PREFIX}local-animals/snout.target`;
  // the body's 5th vertex 1 dm up (MakeHuman: Y)
  body.targets.set(mod, targetOn(parseTarget(`${map.body[4]} 0 1 0`), map.body));
  const modifiers = keepModifiers({ [mod]: 0.5, unknown: 1 }, new Set([mod]));
  assert.deepEqual(modifiers, { [mod]: 0.5 });
  const moved = shapeVertices(body, detailWeights(modifiers, DEFAULT_VALUES));
  assert.ok(Math.abs(moved[4 * 3 + 2] - body.positions[4 * 3 + 2] - 0.05) < 1e-6);
  assert.equal(moved[5 * 3 + 2], body.positions[5 * 3 + 2]);
  assert.ok(!toMhm('Fox', DEFAULT_VALUES, modifiers).includes('library/'));
});
