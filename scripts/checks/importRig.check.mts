// A figure from a file: its bones become groups inside each other, its points lie where the bones hold them and keep the
// weights of the file. Run: node --experimental-strip-types scripts/checks/importRig.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as ImportModule from '../../src/engine/importMesh.ts';
import type * as ImportRigModule from '../../src/engine/importRig.ts';
import type * as DocumentModule from '../../src/core/document.ts';
import type * as WeightsModule from '../../plugins/animation/src/weights.ts';
import type { Instance } from '../../src/core/model.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { sceneToEntities } = await load<typeof ImportModule>('/src/engine/importMesh.ts');
  const { Model } = await load<typeof DocumentModule>('/src/core/document.ts');

  // y up, an armature scaled as Mixamo writes it: a flat arm along x with three bones, the forearm bent up by 90° in the
  // file; a ring hangs on the hand without weights
  const scene = new THREE.Group();
  const armature = new THREE.Group();
  armature.name = 'Armature';
  armature.scale.setScalar(0.01);
  const bone = (name: string, x: number) => {
    const made = new THREE.Bone();
    made.name = name;
    made.position.x = x;
    return made;
  };
  const upper = bone('LeftArm', 0);
  const fore = bone('LeftForeArm', 100);
  const hand = bone('LeftHand', 100);
  const other = bone('RightArm', -50);
  upper.add(fore, other);
  fore.add(hand);
  armature.add(upper);
  const geometry = new THREE.PlaneGeometry(200, 20, 4, 1).translate(100, 0, 0);
  const { position } = geometry.attributes;
  const index: number[] = [];
  const weight: number[] = [];
  for (let k = 0; k < position.count; k++) {
    const x = position.getX(k);
    index.push(0, 1, 0, 0);
    weight.push(...(x < 99 ? [1, 0] : x > 101 ? [0, 1] : [0.5, 0.5]), 0, 0);
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
  const skin = new THREE.SkinnedMesh(geometry, new THREE.MeshStandardMaterial({ name: 'Skin', color: '#cc9977' }));
  skin.name = 'Body';
  armature.add(skin);
  scene.add(armature);
  scene.updateMatrixWorld(true);
  skin.bind(new THREE.Skeleton([upper, fore, hand, other]));
  const ring = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), new THREE.MeshStandardMaterial({ name: 'Gold', color: '#ddaa22' }));
  ring.name = 'Ring';
  hand.add(ring);
  fore.rotation.z = Math.PI / 2;
  scene.updateMatrixWorld(true);

  const model = new Model();
  const result = await sceneToEntities(scene, model, new THREE.Matrix4().makeRotationX(Math.PI / 2), 'figure');
  assert.equal(result.bones, 4);
  const root = result.build();
  const inside = (instances: Iterable<Instance>, name: string) => [...instances].find((instance) => instance.name === name)!;
  const wood = new THREE.MeshStandardMaterial({ name: 'Wood' });
  const data = (instance: Instance) => instance.pluginData!.animation as Record<string, any>;
  const near = (point: number[], wanted: number[], what: string) =>
    assert.ok(new THREE.Vector3(...point).distanceTo(new THREE.Vector3(...wanted)) < 1e-6, `${what}: ${point}`);

  const figure = inside(root.instances.values(), 'figure');
  assert.deepEqual(data(figure).rig, { poses: [] });
  const parts = figure.definition.entities.instances;
  assert.deepEqual([...parts.values()].map(({ name }) => name).sort(), ['Body', 'LeftArm', 'Ring']);
  // the bones, in metres and z up: the arm bent at (1, 0, 0), the hand above it
  const arm = inside(parts.values(), 'LeftArm');
  near(data(arm).pivot, [0, 0, 0], 'arm');
  assert.deepEqual([data(arm).bone.side, data(arm).bone.mirror], ['L', 'RightArm']);
  const forearm = inside(arm.definition.entities.instances.values(), 'LeftForeArm');
  near(data(forearm).pivot, [1, 0, 0], 'elbow');
  near(data(forearm).bone.tail, [1, 0, 1], 'forearm points at the hand');
  assert.equal(data(forearm).bone.mirror, undefined, 'no partner in the skeleton');
  const palm = inside(forearm.definition.entities.instances.values(), 'LeftHand');
  near(data(palm).bone.tail, [1, 0, 1.5], 'the last bone goes on');
  // the points as posed: the forearm's end 1 m above the elbow – all of them, though the arm is flat
  const body = inside(parts.values(), 'Body');
  const points = [...body.definition.entities.vertices.values()].map((vertex) => vertex.position);
  assert.equal(points.length, 10, 'points inside a plane stay');
  assert.ok(Math.abs(Math.max(...points.map(({ z }) => z)) - 1) < 1e-6, 'bent up');
  // the weights
  const { weights } = data(body);
  assert.deepEqual(weights.bones, ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm']);
  const decode = (text: string) => Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0)).buffer;
  const places = new Float32Array(decode(weights.points));
  const shares = new Uint8Array(decode(weights.shares));
  for (let at = 0; at < 10; at++) {
    const [x, , z] = places.subarray(at * 3);
    const shareOfArm = shares[at * 4];
    const wanted = z > 0.3 ? 0 : x < 0.9 && Math.abs(z) < 0.11 ? 255 : 128;
    assert.equal(shareOfArm, wanted, `point at ${x}, ${z}`);
    assert.ok(points.some((point) => point.distanceTo(new THREE.Vector3(...places.subarray(at * 3, at * 3 + 3))) < 1e-6));
  }
  // the ring moves with the hand alone
  const held = data(inside(parts.values(), 'Ring')).weights;
  assert.equal(new Uint16Array(decode(held.joints))[0], 2);
  assert.equal(new Uint8Array(decode(held.shares))[0], 255);

  // its motion: the armature walks 1 m along x while the shoulder turns by 200° about z of the file (up is y there)
  const walker = new THREE.Group();
  const frameNode = new THREE.Group();
  frameNode.name = 'Rig';
  frameNode.scale.setScalar(0.01);
  const shoulder = bone('Shoulder', 100);
  const elbow = bone('Elbow', 100);
  shoulder.add(elbow);
  const strip = new THREE.PlaneGeometry(200, 20, 4, 1).translate(200, 0, 0);
  const corners = strip.attributes.position.count;
  strip.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(corners * 4), 4));
  strip.setAttribute('skinWeight', new THREE.Float32BufferAttribute(new Float32Array(corners * 4).fill(0.25), 4));
  const sleeve = new THREE.SkinnedMesh(strip, new THREE.MeshStandardMaterial({ name: 'Skin' }));
  frameNode.add(shoulder, sleeve);
  // beside the figure: a tray that slides, a disc on it that turns, a post that stands
  const tray = new THREE.Group();
  tray.name = 'Tray';
  tray.position.set(0, 0, 3);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 1), wood);
  plate.name = 'Plate';
  const disc = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.1), wood);
  disc.name = 'Disc';
  disc.position.set(0.5, 1, 0);
  tray.add(plate, disc);
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2, 0.1), wood);
  post.name = 'Post';
  post.position.set(-3, 1, 0);
  walker.add(frameNode, tray, post);
  walker.updateMatrixWorld(true);
  sleeve.bind(new THREE.Skeleton([shoulder, elbow]));
  const turnAt = (degrees: number) =>
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, THREE.MathUtils.degToRad(degrees))).toArray();
  walker.animations = [
    new THREE.AnimationClip('Nothing', 1, []),
    new THREE.AnimationClip('Walk', 2, [
      new THREE.VectorKeyframeTrack('Rig.position', [0, 2], [0, 0, 0, 1, 0, 0]),
      new THREE.VectorKeyframeTrack('Tray.position', [0, 2], [0, 0, 3, 0, 0, 5]),
      new THREE.QuaternionKeyframeTrack('Disc.quaternion', [0, 1, 2], [...turnAt(0), ...turnAt(90), ...turnAt(180)]),
      new THREE.QuaternionKeyframeTrack('Shoulder.quaternion', [0, 1, 2], [...turnAt(0), ...turnAt(100), ...turnAt(200)]),
    ]),
    new THREE.AnimationClip('Wave', 1, [new THREE.QuaternionKeyframeTrack('Elbow.quaternion', [0, 1], [...turnAt(0), ...turnAt(90)])]),
    new THREE.AnimationClip('Wave', 0.5, [new THREE.QuaternionKeyframeTrack('Elbow.quaternion', [0, 0.5], [...turnAt(0), ...turnAt(-90)])]),
  ];
  const upright = new THREE.Matrix4().makeRotationX(Math.PI / 2);
  const walked = await sceneToEntities(walker, new Model(), upright, 'walker');
  // each motion that moves something, under a name of its own
  assert.deepEqual(
    walked.motions.map(({ name, end }) => [name, end]),
    [
      ['Walk', 49],
      ['Wave', 25],
      ['Wave 2', 13],
    ],
  );
  const walkerIn = [...inside(walked.build().instances.values(), 'walker').definition.entities.instances.values()];
  const shoulderIn = inside(walkerIn, 'Shoulder');
  // the parts beside it move too: the disc turns about its own middle on the way (−z of the file is y here)
  const discIn = inside(walkerIn, 'Disc');
  assert.deepEqual(Object.keys(data(inside(walkerIn, 'Plate')).tracks), ['y']);
  assert.deepEqual(Object.keys(data(discIn).tracks).sort(), ['ry', 'y']);
  near(data(discIn).pivot, [0.5, -3, 1], 'middle of the disc');
  assert.ok(
    Math.abs(data(discIn).tracks.y.keys.at(-1).value + 5) < 1e-4 && Math.abs(data(discIn).tracks.ry.keys.at(-1).value + 180) < 0.01,
  );
  assert.deepEqual(data(discIn).clips[1], { name: 'Wave', tracks: {} });
  assert.equal(inside(walkerIn, 'Post').pluginData, undefined, 'the post stands');
  const { tracks, clip, clips } = data(shoulderIn);
  assert.equal(clip, 'Walk');
  // the one that plays has its keys in the tracks; a bone a clip leaves alone rests in it
  assert.deepEqual(clips, [
    { name: 'Walk', tracks: {} },
    { name: 'Wave', tracks: {} },
    { name: 'Wave 2', tracks: {} },
  ]);
  // z of the file is −y here; the turn goes on past 180° instead of jumping back
  assert.deepEqual(Object.keys(tracks).sort(), ['ry', 'x']);
  assert.deepEqual(tracks.x.keys, [
    { frame: 1, value: 1, interp: 'linear' },
    { frame: 49, value: 2, interp: 'linear' },
  ]);
  assert.ok(tracks.ry.keys.length <= 4, `${tracks.ry.keys.length} keys for an even turn`);
  assert.ok(Math.abs(tracks.ry.keys.at(-1).value + 200) < 0.01, `turned by ${tracks.ry.keys.at(-1).value}`);
  // what hangs on it does not move by itself, and the figure rests where the file has it
  const elbowIn = data(inside(shoulderIn.definition.entities.instances.values(), 'Elbow'));
  assert.deepEqual(elbowIn.tracks, {});
  // the motion before left nothing behind: each starts from the rest pose
  assert.deepEqual(
    elbowIn.clips.map(({ tracks: { ry } }: { tracks: Record<string, { keys: { frame: number; value: number }[] }> }) =>
      ry?.keys.map(({ frame, value }) => [frame, Math.round(value)]),
    ),
    [
      undefined,
      [
        [1, 0],
        [25, -90],
      ],
      [
        [1, 0],
        [13, 90],
      ],
    ],
  );
  near(data(shoulderIn).pivot, [1, 0, 0], 'shoulder at rest');

  // parts without a skeleton (y up): a cart that drives 2 m along x, its wheel turning twice about its hub, a door in it
  // that opens about its hinge; a lamp is keyed but rests, as Blender writes it
  const street = new THREE.Group();
  const part = (name: string, size: number[], at: number[], box = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(...(size as [number, number, number])).translate(...(box as [number, number, number])),
      wood,
    );
    mesh.name = name;
    mesh.position.fromArray(at);
    return mesh;
  };
  const cart = part('Cart', [2, 0.2, 1], [5, 1, 0]);
  const wheel = part('Wheel', [0.8, 0.8, 0.1], [0.5, -0.4, 0.6]);
  const door = part('Door', [0.9, 2, 0.05], [-0.5, 0.1, 0], [0.45, 1, 0]);
  // hung slanted: its group keeps the turn
  door.rotation.y = 0.5;
  const lamp = part('Lamp', [0.1, 0.1, 0.1], [0, 3, 0]);
  cart.add(wheel, door);
  street.add(cart, lamp);
  const about = (axis: 'y' | 'z', degrees: number) => {
    const turn = new THREE.Euler();
    turn[axis] = THREE.MathUtils.degToRad(degrees);
    return new THREE.Quaternion().setFromEuler(turn).toArray();
  };
  const HINGE = THREE.MathUtils.radToDeg(0.5);
  street.animations = [
    new THREE.AnimationClip('Drive', 1, [
      new THREE.VectorKeyframeTrack('Cart.position', [0, 1], [5, 1, 0, 7, 1, 0]),
      new THREE.QuaternionKeyframeTrack(
        'Wheel.quaternion',
        [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1],
        Array.from({ length: 9 }, (_, k) => about('z', -90 * k)).flat(),
      ),
      new THREE.QuaternionKeyframeTrack('Door.quaternion', [0, 1], [...about('y', HINGE), ...about('y', HINGE + 80)]),
      new THREE.VectorKeyframeTrack('Lamp.position', [0, 1], [0, 3, 0, 0, 3, 0]),
    ]),
    new THREE.AnimationClip('Close', 0.5, [
      new THREE.QuaternionKeyframeTrack('Door.quaternion', [0, 0.5], [...about('y', HINGE), ...about('y', HINGE - 20)]),
      new THREE.BooleanKeyframeTrack('Wheel.visible', [0, 0.25], [true, false]),
    ]),
  ];
  const driven = await sceneToEntities(street, new Model(), upright, 'street');
  assert.deepEqual([driven.motions[0].name, driven.motions[0].end, driven.motions[1].name, driven.bones], ['Drive', 25, 'Close', 0]);
  const streetIn = driven.build().instances.values().toArray();
  const cartIn = inside(streetIn, 'Cart');
  assert.deepEqual(Object.keys(data(cartIn).tracks), ['x']);
  assert.deepEqual(
    data(cartIn).tracks.x.keys.map(({ value }: { value: number }) => value),
    [5, 7],
  );
  assert.equal(inside(streetIn, 'Lamp').pluginData, undefined, 'the lamp rests');
  const wheelIn = inside(cartIn.definition.entities.instances.values(), 'Wheel');
  // it turns about its hub, so nothing but the turn has keys (z of the file is −y here)
  assert.deepEqual(Object.keys(data(wheelIn).tracks), ['ry']);
  assert.ok(Math.abs(data(wheelIn).tracks.ry.keys.at(-1).value - 720) < 0.01, 'twice round');
  near(
    new THREE.Vector3(...data(wheelIn).pivot).applyMatrix4(wheelIn.matrix).applyMatrix4(cartIn.matrix).toArray(),
    [5.5, -0.6, 0.6],
    'hub',
  );
  const doorIn = inside(cartIn.definition.entities.instances.values(), 'Door');
  assert.deepEqual(Object.keys(data(doorIn).tracks), ['rz']);
  const [shut, open] = [data(doorIn).tracks.rz.keys[0], data(doorIn).tracks.rz.keys.at(-1)];
  assert.ok(Math.abs(shut.value - HINGE) < 0.01 && Math.abs(open.value - HINGE - 80) < 0.01, `door ${shut.value} → ${open.value}`);
  // the second clip: the cart stands, the door shuts a little, the wheel is gone from a quarter second on
  const second = (instance: Instance) => data(instance).clips[1].tracks;
  assert.deepEqual([second(cartIn), Object.keys(second(doorIn)), Object.keys(second(wheelIn))], [{}, ['rz'], ['visible']]);
  assert.ok(Math.abs(second(doorIn).rz.keys.at(-1).value - HINGE + 20) < 0.01, `door ${second(doorIn).rz.keys.at(-1).value}`);
  assert.equal(second(wheelIn).visible.keys[1].frame, 7);
  // moved, all clips go along
  const { shiftKeys } = await load<typeof ImportRigModule>('/src/engine/importRig.ts');
  data(cartIn).clips[1].tracks.x = { keys: [{ frame: 1, value: 5, interp: 'linear' }] };
  shiftKeys(cartIn, new THREE.Vector3(1, 0, 0));
  assert.deepEqual([data(cartIn).tracks.x.keys[0].value, second(cartIn).x.keys[0].value], [6, 6]);
  // one part alone keeps its keys too
  const alone = new THREE.Group();
  const fan = part('Fan', [1, 0.1, 0.1], [0, 0, 0]);
  alone.add(fan);
  alone.animations = [
    new THREE.AnimationClip('Turn', 1, [
      new THREE.QuaternionKeyframeTrack('Fan.quaternion', [0, 1], [...about('y', 0), ...about('y', 90)]),
    ]),
  ];
  const fanIn = inside((await sceneToEntities(alone, new Model(), upright, 'fan')).build().instances.values(), 'Fan');
  assert.deepEqual(Object.keys(data(fanIn).tracks), ['rz']);
  // files hide a part by scaling it to nothing: it is gone from one frame to the next and keeps its turn meanwhile
  alone.animations = [
    new THREE.AnimationClip('Blink', 1, [
      new THREE.QuaternionKeyframeTrack('Fan.quaternion', [0, 1], [...about('y', 30), ...about('y', 30)]),
      new THREE.VectorKeyframeTrack('Fan.scale', [0, 8 / 24, 0.75], [1, 1, 1, 0, 0, 0, 1, 1, 1], THREE.InterpolateDiscrete),
    ]),
  ];
  fan.rotation.y = THREE.MathUtils.degToRad(30);
  const gone = (name: string) => new THREE.BooleanKeyframeTrack(`${name}.visible`, [0, 8 / 24, 0.75], [true, false, true]);
  const VISIBLE = [
    { frame: 1, value: 1, interp: 'constant' },
    { frame: 9, value: 0, interp: 'constant' },
    { frame: 19, value: 1, interp: 'constant' },
  ];
  const blinkIn = inside((await sceneToEntities(alone, new Model(), upright, 'blink')).build().instances.values(), 'Fan');
  assert.deepEqual(Object.keys(data(blinkIn).tracks).sort(), ['sx', 'sy', 'sz']);
  assert.deepEqual(
    data(blinkIn).tracks.sx.keys.map(({ frame, value }: { frame: number; value: number }) => [frame, value]),
    [
      [1, 1],
      [8, 1],
      [9, 0],
      [18, 0],
      [19, 1],
      [25, 1],
    ],
  );
  // others say so (FBX): a key that hides the part
  alone.animations = [new THREE.AnimationClip('Hide', 1, [gone('Fan')])];
  const hidIn = inside((await sceneToEntities(alone, new Model(), upright, 'hide')).build().instances.values(), 'Fan');
  assert.deepEqual(data(hidIn).tracks, { visible: { keys: VISIBLE } });
  // a figure's meshes lie beside its bones: one goes with whatever hides it in the file
  const ghost = new THREE.Group();
  const veil = new THREE.Group();
  veil.name = 'Veil';
  const spine = new THREE.Bone();
  spine.name = 'Spine';
  const cloth = new THREE.PlaneGeometry(1, 1);
  cloth.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(16), 4));
  cloth.setAttribute('skinWeight', new THREE.Float32BufferAttribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4));
  const sheet = new THREE.SkinnedMesh(cloth, wood);
  sheet.name = 'Sheet';
  veil.add(sheet);
  ghost.add(spine, veil);
  ghost.updateMatrixWorld(true);
  sheet.bind(new THREE.Skeleton([spine]));
  ghost.animations = [new THREE.AnimationClip('Haunt', 1, [gone('Veil')])];
  const ghostIn = await sceneToEntities(ghost, new Model(), upright, 'ghost');
  assert.equal(ghostIn.motions[0].name, 'Haunt');
  const sheetIn = inside(inside(ghostIn.build().instances.values(), 'ghost').definition.entities.instances.values(), 'Sheet');
  assert.deepEqual(data(sheetIn).tracks, { visible: { keys: VISIBLE } });
  assert.equal(data(sheetIn).skin, true);

  // shapes: a face scaled in its node, one shape on from the start and one keyed; a flat body on a bone turned by 90° that
  // bulges, its shape goes with the bone
  const { shapeOffsets } = await load<typeof WeightsModule>('/plugins/animation/src/weights.ts');
  const offsetsOf = (instance: Instance) => {
    const { vertices } = instance.definition.entities;
    const all = shapeOffsets(
      data(instance).shapes,
      [...vertices].map(([id, vertex]) => [id, vertex.position.toArray()]),
    );
    return all.map((moved) => [...moved].map(([id, offset]) => ({ at: vertices.get(id)!.position.toArray(), offset })));
  };
  const morphing = (shape: ThreeModule.BufferGeometry, moves: Record<string, (point: ThreeModule.Vector3) => number[]>) => {
    const { position: at } = shape.attributes;
    shape.morphTargetsRelative = true;
    shape.morphAttributes.position = Object.entries(moves).map(([name, move]) => {
      const list = Array.from({ length: at.count }, (_, k) => move(new THREE.Vector3().fromBufferAttribute(at, k))).flat();
      const attribute = new THREE.Float32BufferAttribute(list, 3);
      attribute.name = name;
      return attribute;
    });
    return shape;
  };
  const faces = new THREE.Group();
  const face = new THREE.Mesh(
    morphing(new THREE.PlaneGeometry(2, 2, 2, 2), {
      Smile: ({ x, y }) => [0, x === 0 && y === 0 ? 0.5 : 0, 0],
      Blink: ({ x }) => [0, 0, x > 0.5 ? 0.25 : 0],
    }),
    wood,
  );
  face.name = 'Face';
  face.scale.setScalar(2);
  face.position.x = 7;
  face.morphTargetInfluences![0] = 0.3;
  faces.add(face);
  faces.animations = [
    new THREE.AnimationClip('Talk', 1, [
      new THREE.NumberKeyframeTrack('Face.morphTargetInfluences', [0, 0.5, 1], [0.3, 0, 0.3, 1, 0.3, 0]),
    ]),
  ];
  const talking = await sceneToEntities(faces, new Model(), upright, 'face');
  assert.deepEqual([talking.motions[0].name, talking.motions[0].end], ['Talk', 25]);
  const faceIn = inside(talking.build().instances.values(), 'Face');
  assert.deepEqual(
    data(faceIn).shapes.list.map(({ name, amount }: { name: string; amount: number }) => [name, amount]),
    [
      ['Smile', 0.3],
      ['Blink', 0],
    ],
  );
  const [smile, blink] = offsetsOf(faceIn);
  assert.deepEqual([smile.length, blink.length], [1, 3], 'inner points of the flat face are kept');
  // up in the file (y) is up here (z), twice as far; its front (z) is −y
  near(smile[0].offset, [0, 0, 1], 'smile');
  blink.forEach(({ offset }) => near(offset, [0, -0.5, 0], 'blink'));
  near(
    new THREE.Vector3(...(smile[0].at as [number, number, number])).applyMatrix4(faceIn.matrix).toArray(),
    [7, 0, 0],
    'middle of the face',
  );
  assert.deepEqual(Object.keys(data(faceIn).tracks), ['shape.Blink']);
  assert.deepEqual(
    data(faceIn).tracks['shape.Blink'].keys.map(({ frame, value }: { frame: number; value: number }) => [frame, value]),
    [
      [1, 0],
      [13, 1],
      [25, 0],
    ],
  );

  const chest = new THREE.Bone();
  chest.name = 'Chest';
  const bodyGeometry = morphing(new THREE.PlaneGeometry(1, 1, 2, 2), { Bulge: ({ x, y }) => [0, x === 0 && y === 0 ? 0.1 : 0, 0] });
  const bodyPoints = bodyGeometry.attributes.position.count;
  bodyGeometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Array(bodyPoints * 4).fill(0), 4));
  bodyGeometry.setAttribute(
    'skinWeight',
    new THREE.Float32BufferAttribute(Array.from({ length: bodyPoints }, () => [1, 0, 0, 0]).flat(), 4),
  );
  const skinned = new THREE.SkinnedMesh(bodyGeometry, wood);
  skinned.name = 'Torso';
  const person = new THREE.Group();
  person.add(chest, skinned);
  person.updateMatrixWorld(true);
  skinned.bind(new THREE.Skeleton([chest]));
  chest.rotation.z = Math.PI / 2;
  person.animations = [
    new THREE.AnimationClip('Breathe', 1, [new THREE.NumberKeyframeTrack('Torso.morphTargetInfluences', [0, 1], [0, 1])]),
  ];
  const breathing = await sceneToEntities(person, new Model(), new THREE.Matrix4(), 'person');
  const torso = inside(inside(breathing.build().instances.values(), 'person').definition.entities.instances.values(), 'Torso');
  assert.ok(data(torso).skin && data(torso).weights, 'still a skin');
  const [bulge] = offsetsOf(torso);
  assert.equal(bulge.length, 1);
  near(bulge[0].offset, [-0.1, 0, 0], 'the bulge turned with the bone');
  assert.deepEqual(Object.keys(data(torso).tracks), ['shape.Bulge']);

  // a figure over the limit of triangles is made coarser, its points keep weights of the file
  const tube = new THREE.CylinderGeometry(0.1, 0.1, 2, 300, 400, true);
  const count = tube.attributes.position.count;
  tube.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(count * 4), 4));
  tube.setAttribute(
    'skinWeight',
    new THREE.Float32BufferAttribute(
      Float32Array.from({ length: count * 4 }, (_, k) => (k % 4 ? 0 : 1)),
      4,
    ),
  );
  const only = bone('Only', 0);
  const big = new THREE.Group();
  const heavy = new THREE.SkinnedMesh(tube, new THREE.MeshStandardMaterial({ name: 'Skin' }));
  heavy.name = 'Heavy';
  big.add(only, heavy);
  big.updateMatrixWorld(true);
  heavy.bind(new THREE.Skeleton([only]));
  const coarse = await sceneToEntities(big, new Model(), new THREE.Matrix4(), 'big');
  assert.equal(coarse.simplifiedFrom, 240_000);
  const heavyIn = inside(inside(coarse.build().instances.values(), 'big').definition.entities.instances.values(), 'Heavy');
  assert.ok(heavyIn.definition.entities.vertices.size > 1000);
  assert.equal(data(heavyIn).skin, true);
} finally {
  await server.close();
}
console.log('import rig ok');
