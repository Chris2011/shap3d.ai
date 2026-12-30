// An imported scene keeps its tree: groups in groups as the file nests them, the nodes' own values as attributes, every
// face where it was. Run: node --experimental-strip-types scripts/checks/importTree.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as ImportModule from '../../src/engine/importMesh.ts';
import type * as CamerasModule from '../../src/engine/importCameras.ts';
import type * as LightsModule from '../../src/engine/importLights.ts';
import type * as TextureModule from '../../src/engine/importTexture.ts';
import type * as LinesModule from '../../src/engine/importLines.ts';
import type * as ObjModule from 'three/examples/jsm/loaders/OBJLoader.js';
import type * as LooksModule from '../../src/engine/importLooks.ts';
import type * as DocumentModule from '../../src/core/document.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { sceneToEntities } = await load<typeof ImportModule>('/src/engine/importMesh.ts');
  const { lookTracks } = await load<typeof LooksModule>('/src/engine/importLooks.ts');
  const { cameraTracks } = await load<typeof CamerasModule>('/src/engine/importCameras.ts');
  const { lightTracks } = await load<typeof LightsModule>('/src/engine/importLights.ts');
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
  // a part turned in the file: a plank in a group turned by 30° about z, standing at (10, 0, 0)
  const tilted = group('Tilted', {}, box('Plank', 1, 0.5), box('Board', -1, 0.5));
  tilted.position.set(10, 0, 0);
  tilted.rotation.z = Math.PI / 6;
  scene.add(tilted);
  // a camera 10 m in front of the house, looking at it
  const camera = new THREE.PerspectiveCamera(30);
  camera.name = 'Front';
  camera.position.set(5, -10, 1.5);
  camera.up.set(0, 0, 1);
  camera.lookAt(5, 0, 1.5);
  scene.add(camera);
  // a lamp above it that shines down, a weaker one without an end; a sun is no lamp
  const spot = new THREE.SpotLight('#ff8000', 60, 7, Math.PI / 4);
  spot.name = 'Spot';
  spot.position.set(5, 0, 8);
  const bulb = new THREE.PointLight('#ffffff', 30);
  bulb.position.set(1, 2, 3);
  scene.add(bulb, spot, new THREE.DirectionalLight());
  scene.updateMatrixWorld(true);
  const model = new Model();
  const result = await sceneToEntities(scene, model, new THREE.Matrix4(), 'test');
  const root = result.build();

  const names = (entities: InstanceType<typeof Model>['entities']) =>
    [...entities.instances.values()].map((instance) => instance.name).sort();
  assert.deepEqual(names(root), ['House', 'Table', 'Tilted'], 'the wrapper around the table is no group of its own');
  // the turned group keeps its turn and its origin; the plank lies in it as in the file
  const turned = [...root.instances.values()].find((instance) => instance.name === 'Tilted')!;
  const at = new THREE.Vector3(),
    turn = new THREE.Quaternion();
  turned.matrix.decompose(at, turn, new THREE.Vector3());
  assert.ok(at.distanceTo(new THREE.Vector3(10, 0, 0)) < 1e-9, `turned group at ${at.toArray()}`);
  assert.ok(Math.abs(new THREE.Euler().setFromQuaternion(turn).z - Math.PI / 6) < 1e-9, 'turned by 30°');
  const plank = [...turned.definition.entities.instances.values()].find((instance) => instance.name === 'Plank')!;
  assert.ok(new THREE.Vector3().setFromMatrixPosition(plank.matrix).distanceTo(new THREE.Vector3(1, 0, 0.5)) < 1e-9);
  const plankBox = plank.definition.entities.bounds();
  assert.ok(
    plankBox.getSize(new THREE.Vector3()).distanceTo(new THREE.Vector3(1, 1, 1)) < 1e-9,
    'the plank is not slanted in its own axes',
  );
  const house = [...root.instances.values()].find((instance) => instance.name === 'House')!;
  assert.deepEqual(names(house.definition.entities), ['Roof', 'Wall']);
  const roof = [...house.definition.entities.instances.values()].find((instance) => instance.name === 'Roof')!;
  assert.deepEqual(names(roof.definition.entities), ['Ridge', 'Tiles']);
  assert.deepEqual(house.definition.attributes, { built: '1990', listed: 'true' }, 'plain values only');
  assert.equal(result.groups, 9);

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
  assert.equal(result.lights.length, 2);
  const [down, point] = result.lights;
  assert.deepEqual([down.name, down.kind, down.states[0].range, down.states.length], ['Spot', 'spot', 7, 1]);
  const [hangs] = down.states;
  assert.ok(Math.abs(hangs.angle - 45) < 1e-9 && Math.abs(hangs.color[1] - 128 / 255) < 1e-4 && hangs.intensity === 2);
  assert.deepEqual(
    [hangs.position, hangs.target],
    [
      [5, 0, 8],
      [5, 0, 7],
    ],
  );
  assert.deepEqual([point.kind, point.states[0].intensity, point.states[0].position], ['point', 1, [1, 2, 3]]);
  assert.ok(point.states[0].range >= 10, 'one without an end reaches over the model');
  // lamps far too bright here get darker together, and only the strongest come in
  spot.intensity = 60_000;
  const glaring = new THREE.Group().add(scene, ...Array.from({ length: 20 }, () => new THREE.PointLight('#ffffff', 6000)));
  const { lights: dimmed } = await sceneToEntities(glaring, new Model(), new THREE.Matrix4(), 'glaring');
  assert.deepEqual([dimmed.length, dimmed[0].states[0].intensity, dimmed[1].states[0].intensity], [16, 10, 1]);
  // a lamp that swings and flares up on its own: keys where it moves, one where it rests, over the length of the clip
  const lit = new THREE.Group();
  const swinging = new THREE.PointLight('#ffffff', 0);
  swinging.name = 'Swinging';
  lit.add(group('Hall', {}, box('A', 0, 0)), swinging);
  lit.animations = [
    new THREE.AnimationClip('Swing', 1, [
      new THREE.VectorKeyframeTrack('Swinging.position', [0, 0.5, 1], [0, 0, 2, 1, 0, 2, 0, 0, 2]),
      new THREE.NumberKeyframeTrack('Swinging.intensity', [0, 1], [0, 30]),
      new THREE.NumberKeyframeTrack('Swinging.distance', [0, 1], [2, 8]),
    ]),
  ];
  const { lights: swingingLights, motions: unmoved } = await sceneToEntities(lit, new Model(), new THREE.Matrix4(), 'hall');
  assert.deepEqual([swingingLights.length, unmoved.length, swingingLights[0].states.length], [1, 0, 25]);
  const keyed = lightTracks(swingingLights[0], new THREE.Vector3(10, 0, 0), 1);
  assert.deepEqual(
    keyed.x.keys.map(({ frame, value }) => [frame, value]),
    [
      [1, 10],
      [13, 11],
      [25, 10],
    ],
  );
  assert.deepEqual([keyed.z.keys.length, keyed.intensity.keys.length, keyed.intensity.keys[1].value], [1, 2, 1]);
  assert.deepEqual(
    keyed.range?.keys.map(({ value }) => value),
    [2, 8],
  );
  assert.equal(keyed.angle, undefined, 'no keys for a cone that rests');
  assert.equal(swinging.intensity, 0, 'it rests again');
  // a camera on a moving dolly that zooms in: frame by frame, looking as far ahead as at rest; one beside it rests
  const stage = new THREE.Group().add(group('Set', {}, box('A', 0, 0)));
  const dolly = new THREE.Group();
  dolly.name = 'Dolly';
  const filming = new THREE.PerspectiveCamera(40);
  filming.name = 'Filming';
  filming.position.set(0, 0, 20);
  const still = new THREE.PerspectiveCamera(30);
  still.position.set(0, 0, 5);
  stage.add(dolly.add(filming), still);
  stage.animations = [
    new THREE.AnimationClip('Elsewhere', 1, [new THREE.VectorKeyframeTrack('Set.position', [0, 1], [0, 0, 0, 1, 0, 0])]),
    new THREE.AnimationClip('Flight', 1, [
      new THREE.VectorKeyframeTrack('Dolly.position', [0, 1], [0, 0, 0, 5, 0, 0]),
      new THREE.NumberKeyframeTrack('Filming.fov', [0, 1], [40, 20]),
    ]),
  ];
  const { cameras: filmed } = await sceneToEntities(stage, new Model(), new THREE.Matrix4(), 'stage');
  assert.deepEqual(
    filmed.map(({ name, states }) => [name, states?.length]),
    [
      ['Filming', 25],
      ['', undefined],
    ],
  );
  const flight = cameraTracks(filmed[0].states!, new THREE.Vector3(0, 1, 0), 1);
  assert.deepEqual(
    [flight.x, flight.tx, flight.y].map(({ keys }) => keys.map(({ frame, value }) => [frame, value])),
    [
      [
        [1, 0],
        [25, 5],
      ],
      [
        [1, 0],
        [25, 5],
      ],
      [[1, 1]],
    ],
  );
  const zoom = flight.lens.keys.at(-1)!;
  assert.ok(Math.abs(zoom.value - 12 / Math.tan(Math.PI / 18)) < 1e-3, `lens ${zoom.value}`);
  assert.equal(filming.fov, 40, 'it rests again');
  // a material that changes over time: its own one in the model, with keys where it changes
  const varnish = new THREE.MeshStandardMaterial({ name: 'Paint', color: '#ff0000' });
  const wall = new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), varnish));
  const glow = new THREE.AnimationClip('Glow', 1, []);
  const linear = new THREE.Color('#0000ff').toArray();
  glow.userData.materials = [
    { uuid: varnish.uuid, color: new THREE.ColorKeyframeTrack('.color', [0, 1], [1, 0, 0, ...linear]) },
    { uuid: 'of nothing drawn', opacity: new THREE.NumberKeyframeTrack('.opacity', [0, 1], [0, 1]) },
  ];
  wall.animations = [glow];
  const dwelling = new Model();
  dwelling.materials.push({ name: 'Paint', color: '#ff0000', opacity: 1 });
  const painted = await sceneToEntities(wall, dwelling, new THREE.Matrix4(), 'wall');
  painted.build();
  assert.deepEqual([...painted.looks.keys()], ['Paint 2'], 'what is painted already stays as it is');
  assert.ok(dwelling.materials.some(({ name }) => name === 'Paint 2'));
  const colours = lookTracks(painted.looks.get('Paint 2')!, 1);
  assert.deepEqual(Object.keys(colours), ['r', 'g', 'b']);
  assert.deepEqual(
    [colours.g.keys.length, colours.r.keys[0].value, colours.r.keys.at(-1)],
    [1, 1, { frame: 25, value: 0, interp: 'linear' }],
  );
  // a y-up file (glTF): a turn about its y is one about our z
  const yUp = new THREE.Group();
  const swung = group('Swung', {}, box('A', 0, 0), box('B', 1, 0));
  swung.rotation.y = Math.PI / 6;
  yUp.add(swung);
  yUp.updateMatrixWorld(true);
  const upright = (await sceneToEntities(yUp, new Model(), new THREE.Matrix4().makeRotationX(Math.PI / 2), 'y')).build();
  const swungTurn = new THREE.Quaternion();
  [...upright.instances.values()][0].matrix.decompose(new THREE.Vector3(), swungTurn, new THREE.Vector3());
  const swungEuler = new THREE.Euler().setFromQuaternion(swungTurn);
  assert.ok(Math.abs(swungEuler.x) < 1e-9 && Math.abs(swungEuler.y) < 1e-9, `turned only about z: ${swungEuler.toArray()}`);
  assert.ok(Math.abs(swungEuler.z - Math.PI / 6) < 1e-9);
  // each group stands on its own origin
  assert.ok(Math.abs(roof.definition.entities.bounds().min.z) < 1e-9);

  // copies become one component: four chairs – seat and leg – moved, turned, mirrored and half as big; the file writes
  // the leg's mesh again for each. A fifth in another colour is one of its own
  const wood = new THREE.MeshStandardMaterial({ name: 'Wood', color: '#885522' });
  const paint = new THREE.MeshStandardMaterial({ name: 'Paint', color: '#2255aa' });
  const seat = new THREE.BoxGeometry(1, 1, 0.1).toNonIndexed();
  const chairs = new THREE.Group();
  const chair = (number: number, look: ThreeModule.Material, place: (chair: ThreeModule.Group) => void) => {
    const made = new THREE.Group();
    // as glTF's loader hands out "Chair 1"
    made.name = `Chair_${number}`;
    made.userData = { name: `Chair ${number}` };
    for (const [name, geometry, x] of [
      ['Seat', seat, 0],
      ['Leg', new THREE.BoxGeometry(0.1, 0.1, 1).toNonIndexed(), 0.4],
    ] as const) {
      const part = new THREE.Mesh(geometry, look);
      part.name = `mesh_${name === 'Seat' ? 0 : 1}_instance_${number}`;
      part.position.set(x, 0, name === 'Leg' ? -0.5 : 0);
      // glTF's loader numbers the file's unnamed meshes: the node around them has the name
      const holder = new THREE.Group();
      holder.name = `${name}_${number}`;
      holder.add(part);
      made.add(holder);
    }
    place(made);
    chairs.add(made);
  };
  chair(1, wood, () => {});
  chair(2, wood, (made) => made.position.set(3, 0, 0));
  chair(3, wood, (made) => (made.position.set(6, 0, 0), made.rotation.set(0.3, 0, 1)));
  chair(4, wood, (made) => (made.position.set(9, 0, 0), made.scale.set(-0.5, 0.5, 0.5)));
  chair(5, paint, (made) => made.position.set(12, 0, 0));
  chairs.updateMatrixWorld(true);
  // y up in centimetres, as files come
  const turnedUp = new THREE.Matrix4().makeRotationX(Math.PI / 2).multiply(new THREE.Matrix4().makeScale(0.01, 0.01, 0.01));
  const hall = new Model();
  const copies = await sceneToEntities(chairs, hall, turnedUp, 'hall');
  const placed = [...copies.build().instances.values()];
  assert.deepEqual(
    placed.map(({ name }) => name),
    [1, 2, 3, 4, 5].map((number) => `Chair ${number}`),
    'names as the file has them',
  );
  const [chair1, ...others] = placed.map(({ definition }) => definition);
  assert.deepEqual(
    others.map((definition) => definition === chair1),
    [true, true, true, false],
  );
  assert.equal(chair1.attributes, undefined, 'the name is no value of its own');
  assert.ok(chair1.isComponent && !others[3].isComponent);
  assert.deepEqual(names(chair1.entities), ['Leg_1', 'Seat_1']);
  assert.equal(copies.triangles, 5 * 24);
  assert.equal(copies.groups, 15);
  assert.equal(hall.definitions.size, 6, 'chair, seat and leg, once per colour');
  // each corner where the file has it
  chairs.children.forEach((node, number) => {
    const wanted = new Set<string>();
    const keyOf = (corner: ThreeModule.Vector3) =>
      corner
        .toArray()
        .map((part) => Math.round(part * 1e6) + 0)
        .join();
    const corner = new THREE.Vector3();
    for (const mesh of node.children.map((holder) => holder.children[0] as ThreeModule.Mesh)) {
      const { position } = mesh.geometry.attributes;
      for (let k = 0; k < position.count; k++) {
        wanted.add(keyOf(corner.fromBufferAttribute(position, k).applyMatrix4(mesh.matrixWorld).applyMatrix4(turnedUp)));
      }
    }
    const got = new Set<string>();
    for (const part of placed[number].definition.entities.instances.values()) {
      for (const vertex of part.definition.entities.vertices.values()) {
        got.add(keyOf(corner.copy(vertex.position).applyMatrix4(part.matrix).applyMatrix4(placed[number].matrix)));
      }
    }
    assert.deepEqual([...got].sort(), [...wanted].sort(), `chair ${number + 1}`);
  });

  // levels of detail on each other: the finest stays; side by side, alone or under another name they all do
  const forest = new THREE.Group();
  const plant = (name: string, x: number) => {
    const holder = new THREE.Group();
    holder.name = name;
    holder.position.x = x;
    holder.add(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1)));
    forest.add(holder);
    return holder;
  };
  const swaying = plant('Tree_LOD1', 0);
  plant('Tree_LOD0', 0);
  plant('Tree_LOD2', 0.2);
  plant('Bush_LOD1', 0);
  plant('Melod 1', 0);
  plant('Melod 2', 0);
  plant('Rock_LOD0', 10);
  plant('Rock_LOD1', 20);
  // what is left out may move in the file
  forest.animations = [
    new THREE.AnimationClip('sway', 1, [new THREE.VectorKeyframeTrack(`${swaying.uuid}.position`, [0, 1], [0, 0, 0, 1, 0, 0])]),
  ];
  const grown = await sceneToEntities(forest, new Model(), new THREE.Matrix4(), 'forest');
  assert.equal(grown.coarser, 2);
  assert.deepEqual([...grown.build().instances.values()].map(({ name }) => name).sort(), [
    'Bush_LOD1',
    'Melod 1',
    'Melod 2',
    'Rock_LOD0',
    'Rock_LOD1',
    'Tree_LOD0',
  ]);

  // collision bodies: out where the file holds the mesh they are named after, else they stay
  const bodiesOf = async (...titles: string[]) => {
    const level = new THREE.Group();
    titles.forEach((name, k) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
      mesh.name = name;
      mesh.position.x = 3 * k;
      level.add(mesh);
    });
    const { collision, build } = await sceneToEntities(level, new Model(), new THREE.Matrix4(), 'level');
    return [collision, ...[...build().instances.values()].map(({ name }) => name).sort()];
  };
  assert.deepEqual(
    await bodiesOf('Crate_01', 'UCX_Crate_01', 'ubx_crate_01_02', 'UCX_Barrel_01', 'Wall-col', 'Ramp-convcolonly', 'Pit-colonly.001'),
    [4, 'Crate_01', 'UCX_Barrel_01', 'Wall-col'],
  );
  assert.deepEqual(await bodiesOf('SM_Crate_LOD0', 'UCX_SM_Crate', 'UCX_SM_Crate_LOD0_01', 'UCX_SM_Crate_02', 'UCX_SM_Barrel'), [
    3,
    'SM_Crate_LOD0',
    'UCX_SM_Barrel',
  ]);
  assert.deepEqual(await bodiesOf('LOD0', 'UCX_LOD1'), [0, 'LOD0', 'UCX_LOD1'], 'a level without a name of its own');
  assert.deepEqual(await bodiesOf('UCX_Crate_01', 'Pit-colonly'), [0, 'Pit-colonly', 'UCX_Crate_01']);

  // lines: one along a face's edge is that edge, the others are edges of their own, in the group they lie in
  const { OBJLoader } = await load<typeof ObjModule>('three/examples/jsm/loaders/OBJLoader.js');
  const { joinLines, partLines } = await load<typeof LinesModule>('/src/engine/importLines.ts');
  const drawing = joinLines(
    new OBJLoader().parse(
      partLines(
        [
          'o Plate',
          'v 0 0 0',
          'v 1 0 0',
          'v 1 1 0',
          'l 1 2',
          'v 0 1 0',
          'f 1 2 3 4',
          'l -4/1 -2/1',
          'o Axis',
          'v 5 0 0',
          'v 5 0 3',
          'v 5 2 3',
          'l 5 6 \\',
          '7',
        ].join('\n'),
      ),
    ),
  );
  const drawn = await sceneToEntities(drawing, new Model(), new THREE.Matrix4(), 'drawing');
  const sheets = [...drawn.build().instances.values()].map(({ name, definition: { entities } }) => [
    name,
    entities.faces.size,
    entities.edges.size,
  ]);
  assert.deepEqual(sheets, [
    ['Plate', 1, 5],
    ['Axis', 0, 2],
  ]);
  assert.equal(drawn.lines, 3);
  // Collada's loader names a node null when the file does not
  const nameless = group('', {}, box('Lid', 0, 0));
  Object.assign(nameless, { name: null });
  assert.equal((await sceneToEntities(nameless, new Model(), new THREE.Matrix4(), 'nameless')).build().faces.size, 6);
  const loop = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([0, 1, 2].map((k) => new THREE.Vector3(k, k * k, 0))));
  const ring = await sceneToEntities(new THREE.Group().add(loop), new Model(), new THREE.Matrix4(), 'ring');
  assert.deepEqual([ring.build().edges.size, ring.lines, ring.linesSkipped], [3, 3, 0]);

  // a picture's tint multiplies in linear light: half the light of white is 188, not 128
  const { tintedValues } = await load<typeof TextureModule>('/src/engine/importTexture.ts');
  assert.deepEqual(
    [0, 128, 255].map((value) => tintedValues(0.5)[value]),
    [0, 92, 188],
  );
  assert.deepEqual(
    [0, 77, 255].map((value) => tintedValues(1)[value]),
    [0, 77, 255],
  );

  // metal and gloss come in as values, plain looks and glTF's "nothing said" (both 1) stay plain
  const shiny = new THREE.Group();
  for (const [name, roughness, metalness] of [
    ['Chrome', 0.1, 1],
    ['Varnish', 0.2, 0],
    ['Plaster', 0.9, 0],
    ['Unsaid', 1, 1],
  ] as const) {
    const part = box(name, shiny.children.length * 2, 0);
    part.material = new THREE.MeshStandardMaterial({ name, color: '#808080', roughness, metalness });
    shiny.add(part);
  }
  shiny.updateMatrixWorld(true);
  const showroom = new Model();
  (await sceneToEntities(shiny, showroom, new THREE.Matrix4(), 'shiny')).build();
  const shine = showroom.materials
    .filter(({ name }) => ['Chrome', 'Varnish', 'Plaster', 'Unsaid'].includes(name))
    .map(({ name, roughness, metalness }) => [name, roughness, metalness]);
  assert.deepEqual(shine, [
    ['Chrome', 0.1, 1],
    ['Varnish', 0.2, 0],
    ['Plaster', undefined, undefined],
    ['Unsaid', undefined, undefined],
  ]);

  // two blue ones called like a red one the model has: one new material, on the next import too
  const repainted = new Model();
  repainted.materials.push({ name: 'Paint', color: '#ff0000', opacity: 1 });
  for (let round = 0; round < 2; round++) {
    const blues = new THREE.Group();
    for (const x of [0, 3]) {
      const part = box(`Blue ${x}`, x, 0);
      part.material = new THREE.MeshStandardMaterial({ name: 'Paint', color: '#0000ff' });
      blues.add(part);
    }
    blues.updateMatrixWorld(true);
    (await sceneToEntities(blues, repainted, new THREE.Matrix4(), 'blues')).build();
  }
  assert.deepEqual(
    repainted.materials.filter(({ name }) => name.startsWith('Paint')).map(({ name }) => name),
    ['Paint', 'Paint 2'],
  );

  // a picture that lies otherwise than the leading one: by other coordinates, or repeated otherwise
  const { secondMap } = await load<typeof TextureModule>('/src/engine/importTexture.ts');
  const veneer = new THREE.Texture();
  const [shade, relief, same] = [veneer.clone(), veneer.clone(), veneer.clone()];
  shade.channel = 1;
  relief.repeat.set(4, 4);
  const second = (maps: object) => secondMap(new THREE.MeshStandardMaterial({ map: veneer, ...maps }));
  assert.equal(second({ normalMap: same }), null);
  assert.equal(second({ normalMap: same, aoMap: shade }), shade);
  assert.equal(second({ normalMap: relief }), relief);
  assert.equal(secondMap(new THREE.MeshStandardMaterial({ aoMap: shade })), null, 'it leads itself');

  // what glows: in its own colour, another one, brighter than white, in the picture it shows, not at all
  const { importedGlow } = await load<typeof TextureModule>('/src/engine/importTexture.ts');
  const glowOf = (look: ConstructorParameters<typeof THREE.MeshStandardMaterial>[0], kept = {}) =>
    importedGlow(new THREE.MeshStandardMaterial(look), kept);
  assert.deepEqual(glowOf({ color: '#ff0000', emissive: '#ff0000', emissiveIntensity: 0.5 }), { glow: 0.5 });
  assert.deepEqual(glowOf({ color: '#ffffff', emissive: '#ff8000' }), { glow: 1, glowColor: '#ff8000' });
  assert.deepEqual(glowOf({ color: '#000000', emissive: new THREE.Color(4, 0, 0) }), { glow: 4, glowColor: '#ff0000' });
  assert.deepEqual(glowOf({ color: '#ff0000' }), {});
  assert.deepEqual(glowOf({ emissive: '#ffffff', emissiveIntensity: 0 }), {});
  const shownMap = new THREE.Texture();
  assert.deepEqual(glowOf({ map: shownMap, emissiveMap: shownMap, emissive: '#ffffff' }, { image: 'data:' }), { glow: 1 });
  assert.deepEqual(glowOf({ map: shownMap, emissive: '#ffffff' }, { image: 'data:' }), { glow: 1, glowColor: '#ffffff' });
  assert.deepEqual(glowOf({ emissiveMap: shownMap, emissive: '#ffffff' }), {}, 'a picture that is not readable');
  assert.deepEqual(glowOf({ emissiveMap: shownMap, emissive: '#ffffff' }, { maps: { glow: 'data:' } }), { glow: 1 });
} finally {
  await server.close();
}
console.log('import tree ok');
