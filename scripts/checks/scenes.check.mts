// What plugins add to scenes: taken when a scene is made or updated, shown when it is chosen, kept while a plugin is off.
// Run: node --experimental-strip-types scripts/checks/scenes.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as DocumentModule from '../../src/core/document.ts';
import type * as ScenesModule from '../../src/engine/scenes.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
try {
  const { Model } = (await server.ssrLoadModule('/src/core/document.ts')) as typeof DocumentModule;
  const { addScene, applyScene, captureScene, sceneExtras } = (await server.ssrLoadModule('/src/engine/scenes.ts')) as typeof ScenesModule;
  const camera = { position: [1, 2, 3], target: [0, 0, 0], fov: 35, ortho: false };
  const model = new Model();
  // only what scenes ask of the editor; without a canvas there is no preview image
  const editor = {
    model,
    ui: {},
    viewer: { rig: { getState: () => camera, applyState: () => {} } },
    commit: (_label: string, change: () => void) => change(),
    invalidate: () => {},
  } as any;

  let shows: unknown = { amount: 0.5 };
  sceneExtras.set('demo', { capture: () => shows, apply: (value) => (shows = value) });
  const apart = addScene(editor);
  shows = undefined;
  const plain = addScene(editor);
  assert.deepEqual(apart.pluginData, { demo: { amount: 0.5 } });
  assert.equal(plain.pluginData, undefined);

  applyScene(editor, apart);
  assert.deepEqual(shows, { amount: 0.5 });
  applyScene(editor, plain);
  assert.equal(shows, undefined, 'a scene without it says so');

  // in the file and back
  const loaded = Model.fromJSON(JSON.parse(JSON.stringify(model.toJSON())));
  assert.deepEqual(loaded.scenes[0].pluginData, { demo: { amount: 0.5 } });

  // updating: nothing shown any more takes it out, a plugin that is off keeps its data
  assert.equal(captureScene(editor, apart).pluginData, undefined);
  sceneExtras.clear();
  assert.deepEqual(captureScene(editor, apart).pluginData, { demo: { amount: 0.5 } });
} finally {
  await server.close();
}
console.log('scenes ok');
