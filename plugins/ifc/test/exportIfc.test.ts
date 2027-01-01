// The IFC writer: what it writes is read back with web-ifc.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as DocumentModule from '../../../src/core/document.ts';
import type * as ExportModule from '../src/exportIfc.ts';
import { readIfc, type ProductNode } from '../src/ifcRead.ts';
import type * as CopiesModule from '../src/ifcCopies.ts';
import type * as RuntimeModule from '../src/runtime.ts';

const server = await createServer({
  configFile: false,
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  server: { middlewareMode: true },
  logLevel: 'error',
  appType: 'custom',
  optimizeDeps: { noDiscovery: true },
});
const load = <T>(path: string) => server.ssrLoadModule(path) as Promise<T>;
const THREE = await load<typeof ThreeModule>('three');
const { Model } = await load<typeof DocumentModule>('/src/core/document.ts');
const { useRuntime } = await load<typeof RuntimeModule>('/plugins/ifc/src/runtime.ts');
const { exportIfc } = await load<typeof ExportModule>('/plugins/ifc/src/exportIfc.ts');
const { findCopies } = await load<typeof CopiesModule>('/plugins/ifc/src/ifcCopies.ts');
after(() => server.close());
useRuntime({ THREE } as never);

const webIfc = (name: string) => new URL(`../node_modules/web-ifc/${name}`, import.meta.url);
const urls = { api: webIfc('web-ifc-api-node.js').href, wasm: fileURLToPath(webIfc('web-ifc-node.wasm')) };

/** a model with a pyramid that is not the same from any side */
const pyramid = () => {
  const model = new Model();
  const definition = model.newDefinition('Post', true);
  const corners = [
    [0, 0, 0],
    [2, 0, 0],
    [0, 1, 0],
    [0, 0, 3],
  ].map(([x, y, z]) => definition.entities.addVertex(new THREE.Vector3(x, y, z)));
  for (const face of [
    [0, 2, 1],
    [0, 1, 3],
    [1, 2, 3],
    [2, 0, 3],
  ]) {
    definition.entities.createFaceRaw(
      face.map((corner) => corners[corner]),
      [],
    );
  }
  return { model, definition };
};
const write = (model: InstanceType<typeof Model>) => exportIfc({ model } as never, 'test');
const read = async (text: string) => {
  const nodes: ProductNode[] = [];
  const collect = (node: ProductNode) => {
    if (node.mesh) {
      nodes.push(node);
    }
    node.children.forEach(collect);
  };
  collect((await readIfc(urls, new TextEncoder().encode(text))).project);
  return nodes;
};
const count = (text: string, entity: string) => text.split(`=${entity}(`).length - 1;
/** the volume inside – below zero when the triangles are inside out */
const volume = ({ mesh }: ProductNode) =>
  mesh!.faces.reduce((sum, face) => {
    const [a, b, c] = face.map((index) => new THREE.Vector3(...mesh!.vertices[index]));
    return sum + a.dot(b.cross(c)) / 6;
  }, 0);

test('copies share their geometry and stand where they are in the model', async () => {
  const { model, definition } = pyramid();
  const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.5, 1.2));
  const places = [
    new THREE.Matrix4(),
    new THREE.Matrix4().compose(new THREE.Vector3(10, 2, 1), turn, new THREE.Vector3(1, 1, 1)),
    new THREE.Matrix4().compose(new THREE.Vector3(0, 20, 0), turn, new THREE.Vector3(2, 2, 2)),
    // these cannot be said as a mapping and keep triangles of their own
    new THREE.Matrix4().makeScale(1, 1, 2).setPosition(30, 0, 0),
    new THREE.Matrix4().makeScale(-1, 1, 1).setPosition(40, 0, 0),
  ];
  places.forEach((place, index) => model.root.addInstance(definition, place, `Post ${index}`));
  const text = write(model);
  assert.equal(count(text, 'IFCMAPPEDITEM'), 3);
  assert.equal(count(text, 'IFCREPRESENTATIONMAP'), 1);
  assert.equal(count(text, 'IFCTRIANGULATEDFACESET'), 3);

  const nodes = await read(text);
  assert.equal(nodes.length, places.length);
  const box = (points: ThreeModule.Vector3[]) => {
    const { min, max } = new THREE.Box3().setFromPoints(points);
    return [...min.toArray(), ...max.toArray()];
  };
  const corners = [...definition.entities.vertices.keys()].map((id) => definition.entities.positionOf(id));
  // web-ifc moves the whole model to its first corner
  const boxes = places.map((place) => box(corners.map((corner) => corner.clone().applyMatrix4(place))));
  const found = places.map((_, index) =>
    box(nodes.find((node) => node.name === `Post ${index}`)!.mesh!.vertices.map((point) => new THREE.Vector3(...point))),
  );
  const shift = found[0].map((value, axis) => value - boxes[0][axis]);
  found.forEach((values, index) =>
    values.forEach((value, axis) =>
      assert.ok(Math.abs(value - shift[axis] - boxes[index][axis]) < 1e-3, `Post ${index}: ${values} / ${boxes[index]}`),
    ),
  );
  // read back, the three that share their geometry are copies again
  const copies = findCopies(nodes);
  assert.equal(copies.size, 2);
  for (const [node, { source, matrix }] of copies) {
    source.mesh!.vertices.forEach((point, index) => {
      const away = new THREE.Vector3(...point).applyMatrix4(matrix).distanceTo(new THREE.Vector3(...node.mesh!.vertices[index]));
      assert.ok(away < 1e-3, `${node.name}: ${away}`);
    });
  }
  for (const node of nodes) {
    assert.ok(volume(node) > 0, `${node.name} is not inside out`);
  }
});

test('copies in another material have their own geometry, single groups no mapping', async () => {
  const { model, definition } = pyramid();
  model.materials.push({ name: 'Oak', color: '#aa7744', opacity: 1 } as never);
  for (const [index, material] of [undefined, undefined, 'Oak', 'Oak'].entries()) {
    model.root.addInstance(definition, new THREE.Matrix4().setPosition(index * 5, 0, 0), `Post ${index}`).material = material;
  }
  const text = write(model);
  assert.equal(count(text, 'IFCREPRESENTATIONMAP'), 2);
  assert.equal(count(text, 'IFCMAPPEDITEM'), 4);
  const oak = (await read(text)).filter((node) => node.data.material === 'Oak');
  assert.deepEqual(oak.map((node) => node.name).sort(), ['Post 2', 'Post 3']);
  assert.deepEqual([...new Set(oak[0].mesh!.colors)], ['#aa7744|1.00']);

  const single = pyramid();
  single.model.root.addInstance(single.definition, new THREE.Matrix4(), 'Post');
  assert.equal(count(write(single.model), 'IFCMAPPEDITEM'), 0);
});

test('IFC data of a copy go before those of its component', async () => {
  const { model, definition } = pyramid();
  definition.pluginData = { ifc: { class: 'IfcColumn' } };
  const guids = ['0aaaaaaaaaaaaaaaaaaaa1', '0aaaaaaaaaaaaaaaaaaaa2'];
  guids.forEach((guid, index) => {
    const copy = model.root.addInstance(definition, new THREE.Matrix4().setPosition(index * 5, 0, 0), `Chair ${index}`);
    copy.pluginData = { ifc: { class: 'IfcFurniture', guid } };
  });
  model.root.addInstance(definition, new THREE.Matrix4().setPosition(20, 0, 0), 'Post');
  const nodes = await read(write(model));
  assert.deepEqual(nodes.map((node) => node.data.class.toUpperCase()).sort(), ['IFCCOLUMN', 'IFCFURNITURE', 'IFCFURNITURE']);
  assert.deepEqual(
    nodes
      .map((node) => node.data.guid)
      .filter((guid) => guids.includes(guid!))
      .sort(),
    guids,
  );
});

test('types go out and come back with their property sets, each element with its own', async () => {
  const { model, definition } = pyramid();
  const guid = '0aaaaaaaaaaaaaaaaaaaa3';
  const wall = { class: 'IfcWallType', name: 'Brick 240', guid, predefinedType: 'SOLIDWALL', description: 'outside' };
  const properties = {
    Pset_WallCommon: { FireRating: { value: 'F90', type: 'IFCLABEL' }, LoadBearing: { value: true, type: 'IFCBOOLEAN' } },
  };
  const quantities = { Base: { Width: { value: 0.24, type: 'IFCQUANTITYLENGTH' } } };
  model.pluginData = {
    ifc: {
      types: {
        [guid]: { ...wall, properties, quantities },
        door: { class: 'IfcDoorStyle', name: 'Single' },
        chair: { class: 'IfcFurnitureType', name: 'Chair', predefinedType: 'USERDEFINED' },
        unused: { class: 'IfcSlabType', name: 'Slab' },
      },
    },
  };
  // the last one got another class in the panel: a type of that class of its own
  const elements = [
    ['IfcWall', guid],
    ['IfcWall', guid],
    ['IfcDoor', 'door'],
    ['IfcFurniture', 'chair'],
    ['IfcSlab', guid],
  ];
  elements.forEach(([ifcClass, type], index) => {
    const copy = model.root.addInstance(definition, new THREE.Matrix4().setPosition(index * 5, 0, 0), `${index}`);
    copy.pluginData = { ifc: { class: ifcClass, type } };
  });
  const text = write(model);
  assert.equal(count(text, 'IFCWALLTYPE'), 1);
  assert.equal(count(text, 'IFCRELDEFINESBYTYPE'), 4);

  const { types } = await readIfc(urls, new TextEncoder().encode(text));
  const nodes = (await read(text)).sort((a, b) => Number(a.name) - Number(b.name));
  const [first, second, door, chair, slab] = nodes.map((node) => types[node.data.type!]);
  assert.equal(first, second);
  assert.deepEqual(first, { ...wall, properties, quantities });
  assert.deepEqual([door.class, door.name, door.predefinedType], ['IfcDoorType', 'Single', 'NOTDEFINED']);
  assert.deepEqual([chair.class, chair.predefinedType, chair.elementType], ['IfcFurnitureType', 'USERDEFINED', 'Chair']);
  assert.deepEqual([slab.class, slab.predefinedType, slab.guid === guid], ['IfcSlabType', 'NOTDEFINED', false]);
  assert.deepEqual(slab.properties, properties);
});
