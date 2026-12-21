// An imported scene keeps its tree: groups in groups as the file nests them, the nodes' own values as attributes, every
// face where it was. Run: node --experimental-strip-types scripts/checks/importTree.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as ImportModule from '../../src/engine/importMesh.ts';
import type * as DocumentModule from '../../src/core/document.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { sceneToEntities } = await load<typeof ImportModule>('/src/engine/importMesh.ts');
  const { Model } = await load<typeof DocumentModule>('/src/core/document.ts');

  const box = (name: string, x: number, z: number) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
      new THREE.MeshStandardMaterial({ name: 'Grey', color: '#808080' }),
    );
    mesh.name = name;
    mesh.position.set(x, 0, z);
    return mesh;
  };
  const group = (name: string, values: Record<string, unknown> = {}, ...children: ThreeModule.Object3D[]) => {
    const made = new THREE.Group();
    made.name = name;
    made.userData = values;
    made.add(...children);
    return made;
  };
  // a house with a wall and a roof of two parts; a table wrapped in a node of nothing else
  const scene = new THREE.Group();
  scene.add(
    group(
      'House',
      { name: 'House', built: 1990, listed: true, nested: { no: 1 } },
      box('Wall', 5, 0.5),
      group('Roof', {}, box('Tiles', 5, 3), box('Ridge', 6, 4)),
    ),
    group('Wrapper', {}, box('Table', -3, 0.5)),
  );
  // a camera 10 m in front of the house, looking at it
  const camera = new THREE.PerspectiveCamera(30);
  camera.name = 'Front';
  camera.position.set(5, -10, 1.5);
  camera.up.set(0, 0, 1);
  camera.lookAt(5, 0, 1.5);
  scene.add(camera);
  scene.updateMatrixWorld(true);
  const model = new Model();
  const result = await sceneToEntities(scene, model, new THREE.Matrix4(), 'test');
  const root = result.build();

  const names = (entities: InstanceType<typeof Model>['entities']) =>
    [...entities.instances.values()].map((instance) => instance.name).sort();
  assert.deepEqual(names(root), ['House', 'Table'], 'the wrapper around the table is no group of its own');
  const house = [...root.instances.values()].find((instance) => instance.name === 'House')!;
  assert.deepEqual(names(house.definition.entities), ['Roof', 'Wall']);
  const roof = [...house.definition.entities.instances.values()].find((instance) => instance.name === 'Roof')!;
  assert.deepEqual(names(roof.definition.entities), ['Ridge', 'Tiles']);
  assert.deepEqual(house.definition.attributes, { built: '1990', listed: 'true' }, 'plain values only');
  assert.equal(result.groups, 6);

  // every face where it was: the ridge's centre at (6, 0, 4)
  const ridge = [...roof.definition.entities.instances.values()].find((instance) => instance.name === 'Ridge')!;
  const world = house.matrix.clone().multiply(roof.matrix).multiply(ridge.matrix);
  const centre = ridge.definition.entities.bounds().getCenter(new THREE.Vector3()).applyMatrix4(world);
  assert.ok(centre.distanceTo(new THREE.Vector3(6, 0, 4)) < 1e-6, `ridge at ${centre.toArray()}`);
  // the camera comes along: where it stood, looking at the middle of the model
  assert.equal(result.cameras.length, 1);
  const [front] = result.cameras;
  assert.deepEqual([front.name, front.fov, front.ortho], ['Front', 30, false]);
  assert.ok(new THREE.Vector3().fromArray(front.position).distanceTo(new THREE.Vector3(5, -10, 1.5)) < 1e-9);
  const looking = new THREE.Vector3().fromArray(front.target).sub(new THREE.Vector3().fromArray(front.position));
  assert.ok(
    looking
      .clone()
      .normalize()
      .distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-9,
    `looks along ${looking.toArray()}`,
  );
  assert.ok(Math.abs(looking.length() - 10) < 1e-6, 'as far as the middle');
  // each group stands on its own origin
  assert.ok(Math.abs(roof.definition.entities.bounds().min.z) < 1e-9);
} finally {
  await server.close();
}
console.log('import tree ok');
