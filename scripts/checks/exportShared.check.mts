// Exports write a component placed many times once: its copies share the geometry, painted copies have their own. Faces
// stay whole for formats that can (FBX), those with holes are triangles. Faces with colours per corner are one mesh.
// Run: node --experimental-strip-types scripts/checks/exportShared.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import { OBJExporter } from 'three/examples/jsm/exporters/OBJExporter.js';
import type * as ExportModule from '../../src/engine/commands/modelToThree.ts';
import type * as DocumentModule from '../../src/core/document.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { modelToThree, nameByGroup, polygonsOf, withColors } = await load<typeof ExportModule>('/src/engine/commands/modelToThree.ts');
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
  definition.attributes = { Hersteller: 'Muster' };

  const meshes: ThreeModule.Mesh[] = [];
  modelToThree({ model } as never).traverse((object) => (object as ThreeModule.Mesh).isMesh && meshes.push(object as ThreeModule.Mesh));
  assert.equal(meshes.length, 3);
  const [first, second, red] = meshes;
  assert.deepEqual(first.parent!.userData, { Hersteller: 'Muster' }, 'attributes come along');
  assert.equal(first.geometry, second.geometry, 'copies share the geometry');
  assert.equal(first.material, second.material);
  assert.notEqual(first.material, red.material, 'a painted copy keeps its paint');
  const places = meshes.map((mesh) => new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld).x);
  assert.deepEqual(places, [0, 2, 4], 'each in its place');

  // edges without faces: lines beside the meshes when asked for, hidden ones stay out; OBJ names objects after the groups
  const [low, high, far] = [0, 1, 2].map((z) => definition.entities.addVertex(new THREE.Vector3(0, 0, z)));
  definition.entities.createEdgeRaw(low, high);
  definition.entities.createEdgeRaw(high, far, { hidden: true });
  const linesIn = (scene: ThreeModule.Object3D) => {
    const found: ThreeModule.LineSegments[] = [];
    scene.traverse((object) => (object as ThreeModule.LineSegments).isLineSegments && found.push(object as ThreeModule.LineSegments));
    return found.map(({ geometry, parent }) => [parent!.name, ...geometry.attributes.position.array]);
  };
  assert.deepEqual(linesIn(modelToThree({ model } as never)), []);
  const withLines = modelToThree({ model } as never, { lines: true });
  assert.deepEqual(
    linesIn(withLines),
    Array.from({ length: 3 }, () => ['Tile', 0, 0, 0, 0, 0, 1]),
  );
  const written = new OBJExporter().parse(nameByGroup(withLines)).split('\n');
  assert.deepEqual(written.filter((line) => /^[ol] /.test(line)).slice(0, 5), ['o Tile', 'o Tile', 'l 7 8', 'o Tile#2', 'o Tile#2']);

  // an L of six corners stays one face, its corners in order; a square with a hole is triangles
  const plan = new Model();
  const loop = (points: number[][], x = 0) => points.map(([px, py]) => plan.root.addVertex(new THREE.Vector3(px + x, py, 0)));
  const square = (from: number, to: number) => [
    [from, from],
    [to, from],
    [to, to],
    [from, to],
  ];
  const corner = [
    [0, 0],
    [2, 0],
    [2, 1],
    [1, 1],
    [1, 2],
    [0, 2],
  ];
  plan.root.createFaceRaw(loop(corner));
  plan.root.createFaceRaw(loop(square(0, 3), 5), [loop(square(1, 2).reverse(), 5)]);
  let faces: number[][] = [];
  let points: number[][] = [];
  modelToThree({ model: plan } as never).traverse((object) => {
    const { geometry } = object as ThreeModule.Mesh;
    if (geometry) {
      const { position } = geometry.attributes;
      faces = polygonsOf.get(geometry)!;
      points = Array.from({ length: position.count }, (_, k) => [position.getX(k), position.getY(k)]);
    }
  });
  assert.deepEqual(
    faces.map(({ length }) => length),
    [6, ...Array(8).fill(3)],
  );
  assert.deepEqual(
    faces[0].map((k) => points[k]),
    corner,
  );

  // two faces with a gradient each and different plain colours share one white material, their corners have the colours
  const tinted = new Model();
  const triangle = (x: number, material: string, colors: number[]) =>
    tinted.root.createFaceRaw(
      [
        [0, 0],
        [1, 0],
        [0, 1],
      ].map(([px, py]) => tinted.root.addVertex(new THREE.Vector3(px + x, py, 0))),
      [],
      { material, colors },
    );
  const [left, right] = [
    [1, 0, 0, 0, 1, 0, 0, 0, 1],
    [0, 0, 0, 0.5, 0.5, 0.5, 1, 1, 1],
  ];
  triangle(0, '#606060', left);
  triangle(5, '#808080', right);
  const meshesOf = (gradients: boolean) => {
    const found: ThreeModule.Mesh<ThreeModule.BufferGeometry, ThreeModule.MeshStandardMaterial>[] = [];
    modelToThree({ model: tinted } as never, { gradients }).traverse((object) => 'geometry' in object && found.push(object as never));
    return found;
  };
  const [mesh, ...more] = meshesOf(true);
  assert.equal(more.length, 0);
  assert.ok(mesh.material.vertexColors && mesh.material.color.getHexString() === 'ffffff');
  const { position, color } = mesh.geometry.attributes;
  assert.equal(color.count, 6);
  for (let k = 0; k < 6; k++) {
    const [x, y, colors] =
      position.getX(k) < 5 ? [position.getX(k), position.getY(k), left] : [position.getX(k) - 5, position.getY(k), right];
    const from = (x ? 1 : y ? 2 : 0) * 3;
    assert.deepEqual([color.getX(k), color.getY(k), color.getZ(k)], colors.slice(from, from + 3), `corner ${k}`);
  }
  assert.deepEqual(
    meshesOf(false).map(({ geometry, material }) => [material.color.getHexString(), !!geometry.attributes.color]),
    [
      ['606060', false],
      ['808080', false],
    ],
  );
  // OBJ: the points of the first of two meshes get their colours, those of the plain one none
  tinted.root.addInstance(definition, new THREE.Matrix4());
  const scene = modelToThree({ model: tinted } as never);
  const lines = withColors(new OBJExporter().parse(scene), scene)
    .split('\n')
    .filter((line) => line.startsWith('v '));
  assert.deepEqual(
    lines.map((line) => line.split(' ').length),
    [...Array(6).fill(7), ...Array(6).fill(4)],
  );
  assert.ok(
    lines.some((line) => line.endsWith(' 0.7354 0.7354 0.7354')),
    'sRGB',
  );
  // saved with the model
  const stored = JSON.parse(JSON.stringify(tinted.toJSON()));
  assert.deepEqual(
    [...Model.fromJSON(stored).root.faces.values()].map(({ colors }) => colors),
    [left, right],
  );

  // a material's further pictures go along and lie as its colour picture would, times its values; a wet layer and a
  // picture's holes too
  Object.assign(globalThis, { Image: function Image() {} });
  const plated = new Model();
  const png = 'data:image/png;base64,';
  plated.materials.push(
    { name: 'Steel', color: '#808080', opacity: 1, textureSize: 2, metalness: 0.5, maps: { normal: `${png}n`, roughness: `${png}r` } },
    { name: 'Leaf', color: '#00ff00', opacity: 1, wet: 0.4, image: `${png}l` },
    { name: 'Photo', color: '#ffffff', opacity: 1, image: 'data:image/jpeg;base64,p', glow: 2 },
    { name: 'Lamp', color: '#ffffff', opacity: 1, glow: 3, glowColor: '#ff8000' },
    { name: 'Ember', color: '#ff0000', opacity: 1, glow: 0.5 },
    { name: 'Screen', color: '#000000', opacity: 1, maps: { glow: `${png}s` } },
  );
  plated.materials.slice(-6).forEach(({ name }, x) => {
    const ring = square(0, 1).map(([px, py]) => plated.root.addVertex(new THREE.Vector3(px + x * 3, py, 0)));
    plated.root.createFaceRaw(ring, [], { material: name });
  });
  const looks = new Map<string, ThreeModule.Mesh<ThreeModule.BufferGeometry, ThreeModule.MeshPhysicalMaterial>>();
  modelToThree({ model: plated } as never).traverse((object) => {
    const found = object as ThreeModule.Mesh<ThreeModule.BufferGeometry, ThreeModule.MeshPhysicalMaterial>;
    if (found.isMesh) {
      looks.set(found.material.name, found);
    }
  });
  const steel = looks.get('Steel')!;
  assert.ok(steel.material.normalMap && steel.material.roughnessMap && !steel.material.map && !steel.material.metalnessMap);
  assert.deepEqual([steel.material.roughness, steel.material.metalness, steel.material.alphaTest], [1, 0.5, 0]);
  assert.equal(steel.material.emissive.getHex(), 0, 'no glow');
  assert.equal(Math.max(...steel.geometry.attributes.uv.array), 0.5, 'a tile of 2 m on a side of 1 m');
  const leaf = looks.get('Leaf')!.material;
  assert.deepEqual([leaf.isMeshPhysicalMaterial, leaf.clearcoat, leaf.alphaTest], [true, 0.4, 0.5]);
  assert.equal(looks.get('Photo')!.material.alphaTest, 0, 'a JPEG has no holes');
  // a glow: as it looks, in a colour of its own, or as a picture says
  const glows = ['Photo', 'Lamp', 'Ember', 'Screen'].map((name) => {
    const { emissive, emissiveIntensity, emissiveMap, map } = looks.get(name)!.material;
    return [emissive.getHexString(), emissiveIntensity, emissiveMap ? (emissiveMap === map ? 'shown' : 'own') : null];
  });
  assert.deepEqual(glows, [
    ['ffffff', 2, 'shown'],
    ['ff8000', 3, null],
    ['ff0000', 0.5, null],
    ['ffffff', 1, 'own'],
  ]);

  // an ao picture on the second coordinates, where a face has them; else it lies like the others
  const shaded = new Model();
  shaded.materials.push({
    name: 'Shaded',
    color: '#ffffff',
    opacity: 1,
    image: `${png}w`,
    maps: { normal: `${png}n`, ao: `${png}a` },
    uv2Maps: ['ao'],
  });
  const uvOf = { uv: [0, 0, 1, 0, 1, 1, 0, 1] };
  [{ ...uvOf, uv2: [0, 0, 0.5, 0, 0.5, 0.5, 0, 0.5] }, uvOf].forEach((look, x) => {
    const ring = square(0, 1).map(([px, py]) => shaded.root.addVertex(new THREE.Vector3(px + x * 3, py, 0)));
    shaded.root.createFaceRaw(ring, [], { material: 'Shaded', ...look });
  });
  const reread = Model.fromJSON(JSON.parse(JSON.stringify(shaded.toJSON())));
  modelToThree({ model: reread } as never).traverse((object) => {
    const { isMesh, geometry, material } = object as ThreeModule.Mesh<ThreeModule.BufferGeometry, ThreeModule.MeshStandardMaterial>;
    if (isMesh) {
      const { uv, uv1 } = geometry.attributes;
      assert.deepEqual([material.normalMap!.channel, material.aoMap!.channel], [0, 1]);
      const half = uv1.array.length / 2;
      assert.equal(Math.max(...Array.from(uv1.array).slice(0, half)), 0.5);
      assert.deepEqual(Array.from(uv1.array).slice(half), Array.from(uv.array).slice(half));
    }
  });

  // colours per corner tint a picture laid on by the file: they go along beside white ones, not into OBJ files
  const overPicture = new Model();
  overPicture.materials.push({ name: 'Leaf', color: '#00ff00', opacity: 1, image: `${png}l` });
  const shades = [0.5, 0.5, 0.5, 1, 1, 1, 1, 0, 0];
  for (const [x, look] of [
    [0, { uv: [0, 0, 1, 0, 0, 1], colors: shades }],
    [5, { uv: [0, 0, 1, 0, 0, 1] }],
    [9, { colors: shades }],
  ] as const) {
    const ring = [
      [0, 0],
      [1, 0],
      [0, 1],
    ].map(([px, py]) => overPicture.root.addVertex(new THREE.Vector3(px + x, py, 0)));
    overPicture.root.createFaceRaw(ring, [], { material: 'Leaf', ...look } as never);
  }
  const pictured = modelToThree({ model: overPicture } as never);
  const tintedMeshes: ThreeModule.Mesh[] = [];
  pictured.traverse((object) => (object as ThreeModule.Mesh).isMesh && tintedMeshes.push(object as ThreeModule.Mesh));
  assert.equal(tintedMeshes.length, 1, 'one mesh, one material');
  const tones = Array.from(tintedMeshes[0].geometry.attributes.color.array);
  assert.deepEqual([tones.length, tones.filter((part) => part === 0.5).length, tones.filter((part) => part === 0).length], [27, 3, 2]);
  assert.ok(!/^v( \S+){6}$/m.test(withColors(new OBJExporter().parse(pictured), pictured)));
} finally {
  await server.close();
}
console.log('export shared ok');
