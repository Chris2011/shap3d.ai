// What plugins add to scenes: taken when a scene is made or updated, shown when it is chosen, kept while a plugin is off.
// Run: node --experimental-strip-types scripts/checks/scenes.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as DocumentModule from '../../src/core/document.ts';
import type * as ScenesModule from '../../src/engine/scenes.ts';
import type * as WorkerModule from '../../src/scripting/scriptWorker.ts';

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

  // scripts: in the worker, which has no view
  (globalThis as any).addEventListener ??= () => {};
  const { run } = (await server.ssrLoadModule('/src/scripting/scriptWorker.ts')) as typeof WorkerModule;
  const made = run({
    seed: undefined,
    code: `s3d.box([0, 0, 0], 2, 1, 1);
      s3d.tag('Roof', false);
      s3d.scene('Top', { view: 'top', ortho: true, hidden: [] });
      s3d.scene('Corner', { position: [4, -4, 3], target: [1, 0, 0], fov: 50 });
      s3d.scene('Gone');
      s3d.removeScene('Gone');
      return s3d.scenes().join();`,
  });
  assert.equal(made.error, undefined);
  assert.equal(made.logs[made.logs.length - 1].text, 'Top,Corner');
  const [top, corner] = made.model.scenes;
  assert.deepEqual(top.camera.target, [1, 0.5, 0.5]);
  assert.ok(top.camera.ortho && top.camera.position[2] > 3 && Math.abs(top.camera.position[0] - 1) < 0.01);
  assert.deepEqual([corner.camera.position, corner.camera.target, corner.camera.fov], [[4, -4, 3], [1, 0, 0], 50]);
  assert.deepEqual([top.hiddenTags, corner.hiddenTags], [[], ['Roof']]);

  // again: the scene of that name changes and keeps its camera and what plugins put there
  corner.pluginData = { demo: 1 };
  const again = run({ seed: made.model, code: "s3d.style({ xray: true }); s3d.scene('Corner')" }).model.scenes;
  assert.equal(again.length, 2);
  assert.deepEqual([again[1].id, again[1].camera, again[1].pluginData], [corner.id, corner.camera, { demo: 1 }]);
  assert.equal(again[1].style.xray, true);
  assert.equal(run({ seed: undefined, code: "s3d.scene('x', { position: [1, 1, 1] })" }).ok, false);
} finally {
  await server.close();
}
console.log('scenes ok');
