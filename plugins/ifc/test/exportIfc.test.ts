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
import type * as ClassesModule from '../src/ifcClasses.ts';
import type * as DataModule from '../src/ifcData.ts';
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
const { sharedOrigin } = await load<typeof DataModule>('/plugins/ifc/src/ifcData.ts');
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
const write = (model: InstanceType<typeof Model>, schema?: ExportModule.IfcSchema) => exportIfc({ model } as never, 'test 1.0', schema);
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

test('a model goes back to its place in the file and on the map', async () => {
  const { model, definition } = pyramid();
  model.root.addInstance(definition, new THREE.Matrix4().setPosition(3, 0, 0), 'Post');
  const map = {
    eastings: 391234.5,
    northings: 5819876.25,
    height: 34.2,
    xAxis: [0.8, 0.6] as [number, number],
    scale: 0.9996,
    system: { name: 'EPSG:25833', geodeticDatum: 'ETRS89', projection: 'UTM', zone: '33N' },
  };
  const origin: [number, number, number] = [120, -45, 7];
  model.pluginData = { ifc: { place: { origin, map } } };
  const text = write(model);
  const corner = async (file: string) => {
    const result = await readIfc(urls, new TextEncoder().encode(file));
    const box = new THREE.Box3().setFromPoints((await read(file))[0].mesh!.vertices.map((point) => new THREE.Vector3(...point)));
    return { map: result.map, corner: box.min.toArray().map((value, axis) => Math.round((value + result.origin[axis]) * 1000) / 1000) };
  };
  assert.deepEqual(await corner(text), { map, corner: [123, -45, 7] });

  // the same in a file in millimetres, with a map in metres
  const inMillimetres = text
    .replace('.LENGTHUNIT.,$,', '.LENGTHUNIT.,.MILLI.,')
    .replace(/(IFCPROJECTEDCRS\(.*),\$\);/, '$1,#9000);\n#9000=IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.);')
    .replace('0.9996)', '0.0009996)');
  assert.deepEqual(await corner(inMillimetres), { map, corner: [0.123, -0.045, 0.007] });

  // without a place nothing moves
  model.pluginData = undefined;
  assert.deepEqual(await corner(write(model)), { map: undefined, corner: [3, 0, 0] });
});

test('a further file shares the origin only when it is close by on the same map', () => {
  const place = { origin: [1000, 0, 0] as [number, number, number] };
  assert.equal(sharedOrigin(place, undefined, [1030, 20, 3]), place.origin);
  assert.equal(sharedOrigin(place, undefined, [9000, 0, 0]), undefined);
  assert.equal(sharedOrigin(place, { eastings: 1 } as never, [1030, 20, 3]), undefined);
  assert.equal(sharedOrigin(undefined, undefined, [0, 0, 0]), undefined);
});

/** every line of a file against its schema: a known entity with as many attributes as it has there (but for the derived ones, *) */
const checkLines = async (text: string, schema: 'IFC4' | 'IFC2X3') => {
  const known = ((await import(urls.api)) as Record<string, Record<string, { length: number }>>)[schema];
  const entities = new Map(Object.entries(known).map(([name, entity]) => [name.toUpperCase(), entity.length]));
  for (const line of text.match(/^#\d+=.*$/gm)!) {
    const [, name, values] = /=(\w+)\((.*)\);$/.exec(line)!;
    let depth = 0;
    const attributes = [...values.replace(/'[^']*'/g, '').replaceAll('*,', '')].filter((character) => {
      depth += character === '(' ? 1 : character === ')' ? -1 : 0;
      return character === ',' && !depth;
    }).length;
    assert.equal(attributes + 1, entities.get(name), `${schema}: ${line}`);
  }
};

test('every class is written as the schema has it, with its type', async () => {
  const { CLASS_CHOICES } = await load<typeof ClassesModule>('/plugins/ifc/src/ifcClasses.ts');
  const { model, definition } = pyramid();
  const types: DataModule.IfcTypes = {};
  model.materials.push({ name: 'Oak', color: '#aa7744', opacity: 0.5 } as never);
  CLASS_CHOICES.forEach((ifcClass, index) => {
    const copy = model.root.addInstance(definition, new THREE.Matrix4().setPosition(index * 5, 0, 0), ifcClass);
    copy.material = 'Oak';
    types[ifcClass] = { class: `${ifcClass}Type`, name: ifcClass, predefinedType: 'USERDEFINED' };
    const quantities = { Base: { Width: { value: 1, type: 'IFCQUANTITYLENGTH' } } };
    const properties = { Own: { Loud: { value: 3, type: 'IFCSOUNDPOWERLEVELMEASURE' } } };
    copy.pluginData = { ifc: { class: ifcClass, type: ifcClass, quantities, properties } };
  });
  model.pluginData = { ifc: { types } };
  for (const schema of ['IFC4', 'IFC2X3'] as const) {
    const text = write(model, schema);
    await checkLines(text, schema);
    const names = (await read(text)).map((node) => node.name);
    assert.deepEqual(
      CLASS_CHOICES.filter((ifcClass) => !names.includes(ifcClass)),
      [],
      schema,
    );
  }
});

test('IFC 2x3: bodies, colours, more general classes with their type', async () => {
  const { model, definition } = pyramid();
  model.materials.push({ name: 'Oak', color: '#aa7744', opacity: 0.5 } as never);
  // a pyramid without its bottom is no solid
  const open = model.newDefinition('Open', false);
  const corners = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)];
  open.entities.createFaceRaw(
    corners.map((corner) => open.entities.addVertex(corner)),
    [],
  );
  const map = { eastings: 1, northings: 2, height: 3, scale: 1, system: { name: 'EPSG:25833' } };
  model.pluginData = {
    ifc: {
      place: { origin: [0, 0, 0], map },
      types: {
        pump: { class: 'IfcPumpType', name: 'P1', predefinedType: 'CIRCULATOR' },
        wall: { class: 'IfcWallType', name: 'W1', predefinedType: 'SOLIDWALL' },
      },
    },
  };
  const elements = [
    { class: 'IfcPump', type: 'pump' },
    // as it is read from IFC 2x3
    { class: 'IfcFlowMovingDevice', type: 'pump' },
    { class: 'IfcWall', type: 'wall', predefinedType: 'SOLIDWALL' },
    { class: 'IfcSlab', predefinedType: 'ROOF' },
    { class: 'IfcRoof', predefinedType: 'FREEFORM' },
    { class: 'IfcChimney' },
  ];
  elements.forEach((data, index) => {
    const copy = model.root.addInstance(definition, new THREE.Matrix4().setPosition(index * 5, 0, 0), `${index}`);
    copy.pluginData = { ifc: data };
    copy.material = 'Oak';
  });
  model.root.addInstance(open, new THREE.Matrix4(), '6');
  const text = write(model, 'IFC2X3');
  await checkLines(text, 'IFC2X3');
  assert.match(text, /FILE_SCHEMA\(\('IFC2X3'\)\)/);
  assert.equal(count(text, 'IFCFACETEDBREP'), 1);
  assert.equal(count(text, 'IFCFACEBASEDSURFACEMODEL'), 1);
  assert.equal(count(text, 'IFCMAPCONVERSION'), 0);

  const { types } = await readIfc(urls, new TextEncoder().encode(text));
  const nodes = (await read(text)).sort((a, b) => Number(a.name) - Number(b.name));
  const upper = (node: ProductNode) => [node.data.class.toUpperCase(), node.data.objectType, node.data.predefinedType];
  assert.deepEqual(nodes.slice(0, 4).map(upper), [
    ['IFCFLOWMOVINGDEVICE', 'IfcPump', undefined],
    ['IFCFLOWMOVINGDEVICE', undefined, undefined],
    ['IFCWALL', 'SOLIDWALL', undefined],
    ['IFCSLAB', undefined, 'ROOF'],
  ]);
  assert.deepEqual(
    nodes
      .slice(4, 6)
      .map(upper)
      .map(([name, objectType]) => [name, objectType]),
    [
      ['IFCROOF', undefined],
      ['IFCBUILDINGELEMENTPROXY', 'IfcChimney'],
    ],
  );
  const [pump, same, wall] = nodes.map((node) => types[node.data.type!]);
  assert.equal(pump, same);
  assert.deepEqual([pump.class, pump.predefinedType], ['IfcPumpType', 'CIRCULATOR']);
  assert.deepEqual([wall.class, wall.predefinedType, wall.elementType], ['IfcWallType', 'USERDEFINED', 'SOLIDWALL']);
  assert.deepEqual([...new Set(nodes[0].mesh!.colors)], ['#aa7744|0.50']);
  for (const node of nodes.slice(0, 6)) {
    assert.ok(Math.abs(volume(node) - 1) < 1e-3, `${node.name}: ${volume(node)}`);
  }
});

test('spaces are read with their bodies, where they lie, and what is in them', async () => {
  const { model, definition } = pyramid();
  definition.pluginData = { ifc: { class: 'IfcSpace' } };
  const chair = model.newDefinition('Chair', false);
  chair.pluginData = { ifc: { class: 'IfcFurniture' } };
  const corners = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0)];
  chair.entities.createFaceRaw(
    corners.map((corner) => chair.entities.addVertex(corner)),
    [],
  );
  definition.entities.addInstance(chair, new THREE.Matrix4().setPosition(0.1, 0.1, 0), 'Chair');
  model.root.addInstance(definition, new THREE.Matrix4().setPosition(5, 0, 0), 'Room');
  for (const schema of ['IFC4', 'IFC2X3'] as const) {
    const nodes = await read(write(model, schema));
    const room = nodes.find((node) => node.name === 'Room')!;
    assert.ok(Math.abs(volume(room) - 1) < 1e-3, schema);
    assert.deepEqual(
      room.children.map((node) => node.name),
      ['Chair'],
    );
    const low = (node: ProductNode) => Math.min(...node.mesh!.vertices.map(([x]) => x));
    assert.ok(Math.abs(low(room.children[0]) - low(room) - 0.1) < 1e-3, schema);
  }
});
