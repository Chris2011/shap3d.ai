// Self-check of figures in the FBX and glTF exports: bones, weights, shapes and keys written and read back have to put
// every point where the view shows it, in every frame. Run with: node scripts/checks/exportFigure.check.mts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import type { Instance } from '../../src/core/model.ts';
import type { ExportMotion } from '../../src/engine/exportMotion.ts';
import type { MaterialTracks } from '../../src/engine/importLooks.ts';
import { addFigures } from '../../src/engine/exportFigure.ts';
import { pointerWriter, readPointers } from '../../src/engine/gltfPointers.ts';
import { fbxOfScene } from '../../src/plugins/builtin/imports/fbxExport.ts';
import { readFbx, ufbxFrom } from '../../src/plugins/builtin/imports/ufbxScene.ts';

const ufbx = await ufbxFrom(readFileSync(new URL('../../src/plugins/builtin/imports/ufbx/ufbx.wasm', import.meta.url)));
const FRAMES = 13;
const FPS = 24;
const look = new THREE.MeshStandardMaterial();
look.name = 'Skin';

const instances = new Map<THREE.Object3D, Instance>();
/** a group of the model (z up, metres) with some points of its own, three per face */
const group = (name: string, parent: THREE.Object3D, matrix: THREE.Matrix4, geometry?: THREE.BufferGeometry) => {
  const made = new THREE.Group();
  made.name = name;
  matrix.decompose(made.position, made.quaternion, made.scale);
  made.updateMatrix();
  parent.add(made);
  if (geometry) {
    made.add(new THREE.Mesh(geometry, look));
  }
  const positionOf = (id: number) => new THREE.Vector3().fromBufferAttribute(geometry!.attributes.position, id);
  const instance = { name, matrix: made.matrix.clone(), definition: { entities: { positionOf } } } as unknown as Instance;
  instances.set(made, instance);
  return instance;
};
const turn = (x: number, y: number, z: number) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z));
const move = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);
/** a turn about a point */
const about = (point: [number, number, number], by: THREE.Matrix4) =>
  move(...point)
    .multiply(by)
    .multiply(move(-point[0], -point[1], -point[2]));

const root = new THREE.Group();
root.name = 'Scene';
const objects = new Map<Instance, THREE.Object3D>();
const add = (...args: Parameters<typeof group>) => {
  const instance = group(...args);
  objects.set(instance, args[1].children.at(-1)!);
  return instance;
};
// the figure stands turned and doubled; the bones' groups are not turned, as an import makes them – the forearm's is, too
const figure = add(
  'Figure',
  root,
  move(3, 1, 0)
    .multiply(turn(0.2, 0, 0.7))
    .scale(new THREE.Vector3(2, 2, 2)),
);
const inFigure = objects.get(figure)!;
const upper = add('arm.L', inFigure, new THREE.Matrix4());
const fore = add('forearm.L', objects.get(upper)!, move(0.1, 0, 0).multiply(turn(0, 0.3, 0)));
const hand = add('hand.L', objects.get(fore)!, new THREE.Matrix4());
const ring = add('Ring', objects.get(hand)!, move(0.4, 0, 0), new THREE.TorusGeometry(0.1, 0.03, 4, 6).toNonIndexed());
const sleeveShape = new THREE.PlaneGeometry(2, 0.3, 8, 2).translate(1, 0, 1).toNonIndexed();
const sleeve = add('Sleeve', inFigure, move(0, 0.1, 0).multiply(turn(0, 0, 0.1)), sleeveShape);
// a bone with faces of its own, and a door without any bone
const plate = new THREE.BoxGeometry(0.2, 0.1, 0.1).toNonIndexed();
objects.get(fore)!.add(new THREE.Mesh(plate, look));
const door = add('Door', root, move(-2, 0, 0), new THREE.BoxGeometry(1, 0.1, 2).translate(0.5, 0, 1).toNonIndexed());
const bump = add('Bump', root, move(-4, 0, 0), new THREE.PlaneGeometry(1, 1, 2, 2).toNonIndexed());
add('Still', root, move(0, 5, 0), new THREE.BoxGeometry(1, 1, 1).toNonIndexed());

const wave = (frame: number) => Math.sin((frame / (FRAMES - 1)) * Math.PI);
const joints = new Map<Instance, [number, number, number]>([
  [upper, [0, 0, 1]],
  [fore, [0.9, 0, 1.2]],
  [hand, [1.6, 0, 1.1]],
]);
const frames = (instance: Instance, of: (frame: number) => THREE.Matrix4): [Instance, THREE.Matrix4[]] => [
  instance,
  Array.from({ length: FRAMES }, (_, frame) => of(frame)),
];
const places = new Map([
  frames(upper, (frame) => about(joints.get(upper)!, turn(0.4 * wave(frame), -1.2 * wave(frame), 0))),
  frames(fore, (frame) => fore.matrix.clone().multiply(about(joints.get(fore)!, turn(0, -1.9 * wave(frame), 0.5 * wave(frame))))),
  // all the way round: no channel may jump; it grows out of nothing
  frames(door, (frame) =>
    door.matrix
      .clone()
      .multiply(turn(0, 0, (frame / (FRAMES - 1)) * 2 * Math.PI))
      .scale(new THREE.Vector3().setScalar(Math.min(1, frame / 2))),
  ),
]);
const weights = new Map<number, [number, number][]>();
const bulge = new Map<number, [number, number, number]>();
const { position } = sleeveShape.attributes;
for (let id = 0; id < position.count; id++) {
  const share = THREE.MathUtils.smoothstep(position.getX(id), 0.6, 1.2);
  // its rim hangs on no bone: it stays where the mesh is
  if (position.getX(id) > 0.05) {
    weights.set(id, [
      [0, 1 - share],
      [1, share],
    ]);
  }
  if (position.getX(id) < 1) {
    bulge.set(id, [0, 0.1, 0.2]);
  }
}
const skins: ExportMotion['skins'] = new Map([
  [
    sleeve,
    {
      bones: [upper, fore],
      weights,
      shapes: [
        { name: 'Bulge', offsets: bulge, strengths: Array.from({ length: FRAMES }, (_, frame) => wave(frame)) },
        { name: 'Resting', offsets: new Map([[3, [0, 0, 0.5]]]), strengths: Array.from({ length: FRAMES }, () => 0.25) },
        { name: 'Empty', offsets: new Map(), strengths: Array.from({ length: FRAMES }, () => 0) },
      ],
    },
  ],
  [
    bump,
    {
      bones: [],
      weights: new Map(),
      shapes: [
        {
          name: 'Up',
          offsets: new Map([[1, [0, 0, 1]]]),
          strengths: Array.from({ length: FRAMES }, (_, frame) => frame / 12),
        },
      ],
    },
  ],
]);
// the door is gone for three frames, then the arm with all that hangs on it – the sleeve, which it only bends, stays
const gone = (from: number, to: number) => Array.from({ length: FRAMES }, (_, frame) => frame >= from && frame <= to);
const hidden = new Map([
  [door, gone(4, 6)],
  [upper, gone(7, 8)],
]);
const hiddenAt = new Map([
  [door, hidden.get(door)!],
  [fore, hidden.get(upper)!],
  [ring, hidden.get(upper)!],
]);
// the camera goes round, up and closes in
const states = Array.from({ length: FRAMES }, (_, frame) => ({
  position: [10 * Math.cos(frame / 3), 10 * Math.sin(frame / 3), 1 + frame / 4],
  target: [0, 0, 1],
  fov: 50 - frame,
  ortho: false,
}));
// the skin gets redder, the arm fades with the ring on it, which is blue meanwhile; a spot swings and goes on
const ramp = (frame: number) => Math.round((frame / (FRAMES - 1)) * 255);
const steps = Array.from({ length: FRAMES }, (_, frame) => frame);
const spots = steps.map((frame) => ({
  kind: 'spot' as const,
  position: [frame, 2, 5] as [number, number, number],
  direction: [Math.sin(frame / 4), 1, -1] as [number, number, number],
  color: '#ff8000',
  intensity: frame / 4,
  range: 4 + frame,
  angle: 40 - 2 * (FRAMES - 1 - frame),
  penumbra: 0.5,
}));
// the sun wanders over the sky and goes down
const suns = steps.map((frame) => ({
  direction: new THREE.Vector3(Math.cos(frame / 5), 0.3, Math.sin(frame / 5)).normalize(),
  strength: 1 - frame / 24,
}));
const first: ExportMotion = {
  fps: FPS,
  frames: FRAMES,
  clips: [{ from: 0, count: FRAMES }],
  joints,
  places,
  skins,
  hidden,
  camera: { name: 'Round', states },
  looks: new Map([
    [upper, steps.map((frame) => ({ opacity: 1 - frame / 24 }))],
    [ring, steps.map(() => ({ color: '#0000ff', opacity: 0.5 }))],
  ]),
  materials: new Map([['Skin', steps.map((frame) => ({ color: `rgb(255, ${255 - ramp(frame)}, 255)` }))]]),
  lights: [{ name: 'Lamp', states: spots }],
  sun: suns,
};
// a second clip behind it: the forearm nods, the bump stays up; all else rests, camera and lights have no part in it
const NOD = 7;
const nods = Array.from({ length: NOD }, (_, frame) =>
  fore.matrix.clone().multiply(about(joints.get(fore)!, turn(0, (frame / (NOD - 1)) * 0.8, 0))),
);
const rests = <T,>(value: T): T[] => new Array(NOD).fill(value);
const behind = <K, T>(lists: Map<K, T[]>, of: (key: K) => T[]) => new Map([...lists].map(([key, list]) => [key, [...list, ...of(key)]]));
const motion: ExportMotion = {
  ...first,
  frames: FRAMES + NOD,
  clips: [...first.clips, { name: 'Nod', from: FRAMES, count: NOD }],
  places: behind(places, (instance) => (instance === fore ? nods : rests(instance.matrix))),
  skins: new Map(
    [...skins].map(([instance, skin]) => [
      instance,
      {
        ...skin,
        shapes: skin.shapes.map((shape) => ({
          ...shape,
          strengths: [...shape.strengths, ...rests(shape.name === 'Up' ? 1 : shape.strengths[0])],
        })),
      },
    ]),
  ),
  hidden: behind(hidden, () => rests(false)),
  looks: behind(first.looks, () => rests({})),
  materials: behind(first.materials, () => rests({})),
};
root.updateMatrixWorld(true);

const bytes = fbxOfScene(
  root,
  () => undefined,
  [],
  undefined,
  motion,
  (object) => instances.get(object),
);
const fbx = readFbx(ufbx, bytes.buffer, new THREE.LoadingManager());
// no reader here knows these keys: they have to stand in the file
for (const [what, values] of Object.entries({
  'field of view': states.map(({ fov }) => fov),
  strength: spots.map(({ intensity }) => intensity * 100),
  'green of the skin': steps.map((frame) => (255 - ramp(frame)) / 255),
  'green of the ring': steps.map(() => 0),
  'arm fades': steps.map((frame) => frame / 24),
  'ring fades': steps.map((frame) => 1 - (1 - frame / 24) * 0.5),
})) {
  assert.ok(Buffer.from(bytes).includes(Buffer.from(Float32Array.from(values).buffer)), what);
}

// the same scene as glTF: it is changed on the way, so a copy of it, y up as the app hands it over
const copy = root.clone();
const originals: THREE.Object3D[] = [];
root.traverse((object) => originals.push(object));
const copied = new Map<THREE.Object3D, Instance | undefined>();
let number = 0;
copy.traverse((object) => copied.set(object, instances.get(originals[number++])));
const lying = new THREE.Group();
lying.rotation.x = -Math.PI / 2;
lying.add(copy);
const upright = new THREE.Group();
upright.name = 'Scene';
upright.add(lying);
const { animations, plugin } = pointerWriter(addFigures(upright, motion, (object) => copied.get(object)));
// node has no FileReader, the exporter asks for one
class Reader {
  result: ArrayBuffer | null = null;
  onloadend = () => {};
  readAsArrayBuffer(blob: Blob) {
    void blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend();
    });
  }
}
Object.assign(globalThis, { FileReader: Reader });
const glb = (await new GLTFExporter().register(plugin).parseAsync(upright, { binary: true, animations })) as ArrayBuffer;
const { scene: gltf, animations: played, parser } = await new GLTFLoader().parseAsync(glb, '');
await readPointers(parser, gltf, played);
gltf.animations = played;
gltf.updateMatrixWorld(true);

/** the loader for glTF leaves out dots and numbers equal names */
const plainName = (name: string) => name.replace(/_\d+$/, '').replaceAll('.', '');
let compared = 0;
for (const [format, read] of [
  ['FBX', fbx],
  ['glTF', gltf],
] as const) {
  const node = (name: string) => {
    let found: THREE.Object3D | undefined;
    read.traverse((object) => (found ??= plainName(object.name) === plainName(name) ? object : undefined));
    return found!;
  };
  for (const [bone, above] of [
    ['forearm.L', 'arm.L'],
    ['hand.L', 'forearm.L'],
  ]) {
    // glTF knows bones only by the skins that use them, no skin holds the hand
    assert.equal(!!(node(bone) as THREE.Bone).isBone, format === 'FBX' || bone !== 'hand.L', `${format}: ${bone}`);
    assert.equal(node(bone).parent, node(above));
  }
  // a bone stands at its joint, y up
  const jointAt = new THREE.Vector3(...joints.get(hand)!).applyMatrix4(objects.get(hand)!.matrixWorld);
  assert.ok(
    new THREE.Vector3().setFromMatrixPosition(node('hand.L').matrixWorld).distanceTo(new THREE.Vector3(jointAt.x, jointAt.z, -jointAt.y)) <
      1e-5,
  );

  const [clip] = read.animations;
  assert.equal(clip.name, 'Scene');
  assert.ok(Math.abs(clip.duration - (FRAMES - 1) / FPS) < 1e-6);
  const mixer = new THREE.AnimationMixer(read);
  const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();

  const meshIn = (name: string) => {
    let found: THREE.Mesh | undefined;
    node(name).traverse((object) => {
      if ((object as THREE.Mesh).isMesh && plainName(object.parent!.name) === plainName(name)) {
        found ??= object as THREE.Mesh;
      }
    });
    return found!;
  };
  /** where the model's groups are shown in a frame */
  const shown = (object: THREE.Object3D, frame: number): THREE.Matrix4 => {
    const own = instances.get(object);
    const local = (own && places.get(own)?.[frame]) ?? object.matrix;
    return object.parent ? shown(object.parent, frame).multiply(local) : local.clone();
  };
  for (let frame = 0; frame < FRAMES; frame++) {
    // as exact as the keys are, else a step would come a frame late
    mixer.setTime(Math.fround(frame / FPS));
    read.updateMatrixWorld(true);
    let camera: THREE.PerspectiveCamera | undefined;
    read.traverse(
      (object) => (camera ??= (object as THREE.PerspectiveCamera).isPerspectiveCamera ? (object as THREE.PerspectiveCamera) : undefined),
    );
    const lamp = node('Lamp');
    const spot = spots[frame];
    const upwards = ([x, y, z]: [number, number, number]) => new THREE.Vector3(x, z, -y);
    assert.ok(new THREE.Vector3().setFromMatrixPosition(lamp.matrixWorld).distanceTo(upwards(spot.position)) < 2e-5, `${format} lamp`);
    const beam = new THREE.Vector3(0, 0, -1);
    assert.ok(beam.transformDirection(lamp.matrixWorld).distanceTo(upwards(spot.direction).normalize()) < 1e-5, `${format} lamp shines`);
    // 1 is 30 candela
    const { intensity, angle, distance } = [lamp, ...lamp.children].find((child) => (child as THREE.Light).isLight) as THREE.SpotLight;
    assert.ok(Math.abs(THREE.MathUtils.radToDeg(angle) - spot.angle) < 1e-3, `frame ${frame}, ${format} cone: ${angle}`);
    // FBX has no range
    assert.ok(Math.abs(distance - (format === 'FBX' ? 0 : spot.range)) < 1e-4, `frame ${frame}, ${format} range: ${distance}`);
    assert.ok(Math.abs(intensity - 30 * spot.intensity) < 1e-3, `frame ${frame}, ${format} lamp: ${intensity}`);
    const sunlit = new THREE.Vector3(0, 0, 1).transformDirection(node('Sun').matrixWorld);
    const { direction, strength } = suns[frame];
    assert.ok(sunlit.distanceTo(new THREE.Vector3(direction.x, direction.z, -direction.y)) < 1e-5, `frame ${frame}, sun stands`);
    // our FBX reader counts every light alike: 100 in the file are 30
    const full = format === 'FBX' ? 30 : 2.6;
    const sunlight = [node('Sun'), ...node('Sun').children].find((child) => (child as THREE.Light).isLight) as THREE.Light;
    assert.ok(Math.abs(sunlight.intensity - full * strength) < 1e-3, `frame ${frame}, sunlight: ${sunlight.intensity}`);
    const eye = new THREE.Vector3().setFromMatrixPosition(camera!.matrixWorld);
    const [x, y, z] = states[frame].position;
    const wantedEye = new THREE.Vector3(x, z, -y);
    assert.ok(eye.distanceTo(wantedEye) < 2e-5, `frame ${frame}, ${format} camera`);
    const along = new THREE.Vector3(0, 0, -1).transformDirection(camera!.matrixWorld);
    assert.ok(along.distanceTo(new THREE.Vector3(0, 1, 0).sub(wantedEye).normalize()) < 1e-5, `frame ${frame}, ${format} camera looks`);
    assert.ok(Math.abs(camera!.fov - states[frame].fov) < 1e-3, `${format}: ${camera!.fov}°`);
    for (const instance of [sleeve, ring, fore, door, bump]) {
      const object = objects.get(instance)!;
      const skin = skins.get(instance);
      const geometry = (object.children.find((child) => (child as THREE.Mesh).isMesh) as THREE.Mesh).geometry;
      const wanted = Array.from({ length: geometry.attributes.position.count }, (_, id) => {
        const point = new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, id);
        // an offset counts for all corners at its place, as that of a vertex of the model does
        const twin = Array.from({ length: geometry.attributes.position.count }, (__, other) => other).filter((other) =>
          new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, other).equals(point),
        );
        for (const { offsets, strengths } of skin?.shapes ?? []) {
          const key = twin.find((other) => offsets.has(other));
          if (key !== undefined) {
            point.addScaledVector(new THREE.Vector3(...offsets.get(key)!), strengths[frame]);
          }
        }
        if (!skin?.bones.length) {
          return point.applyMatrix4(shown(object, frame));
        }
        const bent = new THREE.Vector3();
        const held = skin.weights.get(id);
        if (!held) {
          return point.applyMatrix4(shown(object, frame));
        }
        for (const [bone, share] of held) {
          const at = objects.get(skin.bones[bone])!;
          bent.addScaledVector(
            point.clone().applyMatrix4(object.matrixWorld).applyMatrix4(at.matrixWorld.clone().invert()).applyMatrix4(shown(at, frame)),
            share,
          );
        }
        return bent;
      });
      const mesh = meshIn(object.name);
      const got = Array.from({ length: mesh.geometry.attributes.position.count }, (_, k) => {
        // in FBX a point may hang on no bone; it stays with the mesh then, as our import has it
        const isLoose = (mesh as THREE.SkinnedMesh).isSkinnedMesh && !mesh.geometry.attributes.skinWeight.getX(k);
        assert.ok(!isLoose || format === 'FBX', 'glTF wants a bone for every point');
        const from: THREE.Mesh = isLoose ? THREE.Mesh.prototype : mesh;
        const point = from.getVertexPosition.call(mesh, k, new THREE.Vector3()).applyMatrix4(mesh.matrixWorld);
        return new THREE.Vector3(point.x, -point.z, point.y);
      });
      assert.equal(got.length, wanted.length);
      if (format === 'FBX') {
        let seen = true;
        for (let at: THREE.Object3D | null = mesh; at; at = at.parent) {
          seen &&= at.visible;
        }
        assert.equal(seen, !hiddenAt.get(instance)?.[frame], `frame ${frame}, ${object.name} is hidden`);
      }
      if (format === 'glTF' && hiddenAt.get(instance)?.[frame]) {
        assert.ok(
          got.every((point) => point.distanceTo(got[0]) < 1e-6),
          `frame ${frame}, ${object.name} is hidden`,
        );
        continue;
      }
      got.forEach((point, k) => {
        const off = point.distanceTo(wanted[k]);
        assert.ok(off < 2e-5, `frame ${frame}, ${format} ${object.name}, corner ${k}: ${off} m off`);
        compared++;
      });
    }
  }
  action.stop();
  {
    // the colours over time: the skin turns from white to magenta, the upper arm fades
    const looks = clip.userData.materials as MaterialTracks[];
    const used = new Map<string, THREE.Material>();
    read.traverse((object) => [(object as THREE.Mesh).material ?? []].flat().forEach((material) => used.set(material.uuid, material)));
    const shades = looks.filter(({ color }) => color).map(({ color }) => color!.values);
    assert.ok(shades.length > 0 && shades.every(({ length }) => length === 3 * FRAMES), 'a colour per frame');
    const ends = shades.map((values) =>
      [0, FRAMES - 1].map((frame) => new THREE.Color().fromArray([...values], 3 * frame).getHexString()).join(),
    );
    // the ring is blue all the time, though it rests white
    assert.deepEqual(new Set(ends), new Set(['ffffff,ff00ff', '0000ff,0000ff']));
    const fading = looks.find(({ opacity }) => opacity)!;
    assert.ok(used.has(fading.uuid), 'they name a material of the scene');
    assert.ok(Math.abs(fading.opacity!.values[12] - (1 - 12 / 24)) < 1e-5, `fades: ${fading.opacity!.values[12]}`);
  }
  const [, nod, ...more] = read.animations;
  assert.equal((nod.userData.materials ?? []).length, 0, 'the materials rest in the other clip');
  assert.deepEqual([nod.name, more.length], ['Nod', 0], format);
  assert.ok(Math.abs(nod.duration - (NOD - 1) / FPS) < 1e-6);
  // only what leaves its rest in it: the forearm and the bump
  assert.equal(new Set(nod.tracks.map(({ name }) => name.split('.')[0])).size, 2, `${format}: ${nod.tracks.map(({ name }) => name)}`);
  const nodding = mixer.clipAction(nod).setLoop(THREE.LoopOnce, 1);
  nodding.clampWhenFinished = true;
  nodding.play();
  mixer.setTime(nod.duration);
  read.updateMatrixWorld(true);
  const wrist = new THREE.Vector3(...joints.get(hand)!)
    .applyMatrix4(objects.get(hand)!.matrix)
    .applyMatrix4(nods.at(-1)!)
    .applyMatrix4(objects.get(upper)!.matrixWorld);
  const off = new THREE.Vector3()
    .setFromMatrixPosition(node('hand.L').matrixWorld)
    .distanceTo(new THREE.Vector3(wrist.x, wrist.z, -wrist.y));
  assert.ok(off < 2e-5, `${format} nod: ${off} m off`);
  assert.ok(Math.abs(meshIn('Bump').morphTargetInfluences![0] - 1) < 1e-6, format);
  assert.ok(compared > 2000, format);
  // what rests has no keys: only the bones that turn, the door, the two meshes with shapes that change, lamp, sun and camera –
  // the strength of the lamp and of the sun and the lens, and in glTF the two things on the arm that are scaled away
  assert.deepEqual(new Set(clip.tracks.map(({ name }) => name.split('.')[0])).size, format === 'FBX' ? 11 : 13, format);
}
// another reader finds the same figure
// (it asks the window for a camera's shape)
Object.assign(globalThis, { window: { innerWidth: 16, innerHeight: 9 } });
const other = new FBXLoader().parse(bytes.buffer, '');
const skinned = other.getObjectByName('Sleeve') as THREE.SkinnedMesh;
assert.ok(skinned.isSkinnedMesh);
assert.deepEqual(
  skinned.skeleton.bones.map(({ name }) => name),
  ['armL', 'forearmL'],
);
assert.deepEqual(Object.keys(skinned.morphTargetDictionary!), ['Bulge', 'Resting', 'Empty']);
assert.deepEqual(
  other.animations.map(({ name }) => name),
  ['Scene', 'Nod'],
);
const glTFSleeve = gltf
  .getObjectByName('Sleeve')!
  .children.find((child): child is THREE.SkinnedMesh => (child as THREE.SkinnedMesh).isSkinnedMesh)!;
assert.equal(glTFSleeve.skeleton.bones.at(-1)!.name, 'neutral_bone');
assert.deepEqual(Object.keys(glTFSleeve.morphTargetDictionary!), ['Bulge', 'Resting', 'Empty']);
// the bulge ends in a slope: there the normals lean with it, where nothing moves they stay
const leans = glTFSleeve.geometry.morphAttributes.normal.map((normals) => Math.max(...normals.array.map(Math.abs)));
assert.ok(leans[0] > 0.2 && leans[2] === 0, `normals of the shapes: ${leans}`);
// a reader of its own finds the sun in the FBX file: shining along −y of its node, at full strength
const day = other.getObjectByProperty('isDirectionalLight', true) as THREE.DirectionalLight;
assert.ok(day?.name === 'Sun' && Math.abs(day.intensity - 1) < 1e-6, `FBX sun: ${day?.intensity}`);
other.updateMatrixWorld(true);
const [noon] = suns;
assert.ok(
  new THREE.Vector3(0, 1, 0)
    .transformDirection(day.matrixWorld)
    .distanceTo(new THREE.Vector3(noon.direction.x, noon.direction.z, -noon.direction.y)) < 1e-5,
  'FBX sun stands',
);
// at its brightest, in candela
const lamp = gltf.getObjectByProperty('isSpotLight', true) as THREE.SpotLight;
assert.deepEqual([lamp.intensity, lamp.color.getHexString()], [90, 'ff8000']);
assert.ok(Math.abs(THREE.MathUtils.radToDeg(lamp.angle) - 40) < 1e-3 && Math.abs(lamp.penumbra - 0.5) < 1e-6);
console.log(`figure exports: ok (${compared} corners)`);
