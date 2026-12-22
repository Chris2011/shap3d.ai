// Exports write a component placed many times once: its copies share the geometry, painted copies have their own.
// Run: node --experimental-strip-types scripts/checks/exportShared.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as ExportModule from '../../src/engine/commands/modelToThree.ts';
import type * as DocumentModule from '../../src/core/document.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { modelToThree } = await load<typeof ExportModule>('/src/engine/commands/modelToThree.ts');
  const { Model } = await load<typeof DocumentModule>('/src/core/document.ts');

  const model = new Model();
  const definition = model.newDefinition('Tile', true);
  const corners = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ].map(([x, y]) => definition.entities.addVertex(new THREE.Vector3(x, y, 0)));
  definition.entities.createFaceRaw(corners);
  const placed = [0, 2, 4].map((x) => model.root.addInstance(definition, new THREE.Matrix4().makeTranslation(x, 0, 0)));
  placed[2].material = '#ff0000';

  const meshes: ThreeModule.Mesh[] = [];
  modelToThree({ model } as never).traverse((object) => (object as ThreeModule.Mesh).isMesh && meshes.push(object as ThreeModule.Mesh));
  assert.equal(meshes.length, 3);
  const [first, second, red] = meshes;
  assert.equal(first.geometry, second.geometry, 'copies share the geometry');
  assert.equal(first.material, second.material);
  assert.notEqual(first.material, red.material, 'a painted copy keeps its paint');
  const places = meshes.map((mesh) => new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).x);
  assert.deepEqual(places, [0, 2, 4], 'each in its place');
} finally {
  await server.close();
}
console.log('export shared ok');
