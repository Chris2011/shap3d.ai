// Puts what bends and moves into the plain three.js scene of the model, for exporters that write three.js' own bones,
// skinned meshes, morph targets and clips (glTF).
import * as THREE from 'three';
import type { Instance } from '../core/model';
import { cameraStand, lightStand, looksOver, nearestCopy, sunStand, type ExportMotion, type ExportSkin } from './exportMotion.ts';
import { CANDELA } from './pluginLighting.ts';
import { shapedNormals } from './shapedNormals.ts';
import { SUNLIGHT } from './sun.ts';
import { matrixParts } from './matrixParts.ts';
import type { DisplayLook } from './viewer';

type Vec3 = [number, number, number];
const ORIGIN: Vec3 = [0, 0, 0];
const ONE = new THREE.Vector3(1, 1, 1);
/** cameras and spots of three.js and glTF look along it */
const AHEAD = new THREE.Vector3(0, 0, -1);
/** nearer than this to its rest in every frame a channel gets no keys: metres, share */
const STILL = 1e-6;

const moveBy = ([x, y, z]: Vec3, sign: 1 | -1) => new THREE.Matrix4().makeTranslation(x * sign, y * sign, z * sign);
/** a mesh or lines, no group */
const isDrawn = (object: THREE.Object3D) => 'geometry' in object;
const meshesIn = (group: THREE.Object3D) => group.children.filter((child): child is THREE.Mesh => (child as THREE.Mesh).isMesh);

/** the corners of a mesh by the ids of the instance's vertices they lie at */
const cornersOf = (instance: Instance, geometry: THREE.BufferGeometry, ids: Iterable<number>) => {
  const { position } = geometry.attributes;
  const byPlace = new Map<string, number>();
  for (const id of ids) {
    const { x, y, z } = instance.definition.entities.positionOf(id);
    byPlace.set([Math.fround(x), Math.fround(y), Math.fround(z)].join(' '), id);
  }
  return Array.from({ length: position.count }, (_, corner) =>
    byPlace.get([position.getX(corner), position.getY(corner), position.getZ(corner)].join(' ')),
  );
};

/** a mesh with the shapes and the bones of its skin; three.js holds four bones a corner, the strongest; what none holds hangs on the one after those of the skin */
const bentMesh = (mesh: THREE.Mesh, instance: Instance, { bones, weights, shapes }: ExportSkin, skeleton: THREE.Skeleton | null) => {
  // copies share the geometry, its bones and shapes are its own
  const geometry = mesh.geometry.clone();
  const { count } = geometry.attributes.position;
  if (shapes.length) {
    // shortcut: every corner is written for every shape; write sparse accessors if faces with 50 shapes get too big
    geometry.morphAttributes.position = shapes.map(({ name, offsets }) => {
      const target = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
      target.name = name;
      cornersOf(instance, geometry, offsets.keys()).forEach((id, corner) => id !== undefined && target.setXYZ(corner, ...offsets.get(id)!));
      return target;
    });
    // shortcut: each mesh for itself; take those of a group together if seams between two materials show in other programs
    const { position, normal } = geometry.attributes;
    if (normal && !geometry.index) {
      const turned = shapedNormals([{ positions: position.array, normals: normal.array }]);
      geometry.morphAttributes.normal = geometry.morphAttributes.position.map(({ name, array }) => {
        const [normals] = turned([Float32Array.from(position.array, (value, k) => value + array[k])]);
        const target = new THREE.BufferAttribute(
          normals.map((value, k) => value - normal.array[k]),
          3,
        );
        target.name = name;
        return target;
      });
    }
    geometry.morphTargetsRelative = true;
  }
  if (skeleton) {
    const joints = new THREE.BufferAttribute(new Uint16Array(count * 4), 4);
    const shares = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
    cornersOf(instance, geometry, weights.keys()).forEach((id, corner) => {
      const strongest = [...(weights.get(id!) ?? [[bones.length, 1]])].sort((left, right) => right[1] - left[1]).slice(0, 4);
      const total = strongest.reduce((sum, [, share]) => sum + share, 0);
      strongest.forEach(([bone, share], k) => {
        joints.setComponent(corner, k, bone);
        shares.setComponent(corner, k, share / total);
      });
    });
    geometry.setAttribute('skinIndex', joints);
    geometry.setAttribute('skinWeight', shares);
  }
  const made = skeleton ? new THREE.SkinnedMesh(geometry, mesh.material) : new THREE.Mesh(geometry, mesh.material);
  made.name = mesh.name;
  if (shapes.length) {
    made.morphTargetInfluences = shapes.map(({ strengths }) => strengths[0]);
  }
  return made;
};

/** makes the groups of `scene` that are bones into bones, bends its meshes with them; returns the motions in which anything moves or changes – the tracks of lights, lenses and materials are for pointerWriter */
export const addFigures = (
  scene: THREE.Object3D,
  motion: ExportMotion,
  instanceOf: (group: THREE.Object3D) => Instance | undefined,
): THREE.AnimationClip[] => {
  const title = scene.name || 'Animation'; // i18n-ignore – name in the file
  const clips = motion.clips.map(({ name = title, from, count }) => ({
    name,
    from,
    count,
    times: Array.from({ length: count }, (_, frame) => frame / motion.fps),
    tracks: [] as THREE.KeyframeTrack[],
  }));
  /** keys a property in the clips in which it leaves its rest */
  const addKeys = (Track: typeof THREE.KeyframeTrack, property: string, rest: number[], values: number[], stepped = false) => {
    const size = rest.length;
    for (const { from, count, times, tracks } of clips) {
      const own = values.slice(from * size, (from + count) * size);
      if (own.some((part, k) => Math.abs(part - rest[k % size]) > STILL)) {
        const track = new Track(property, times, own);
        if (stepped) {
          track.setInterpolation(THREE.InterpolateDiscrete);
        }
        tracks.push(track);
      }
    }
  };
  const nodes = new Map<Instance, THREE.Object3D[]>();
  const figures: { instance: Instance; holder: THREE.Object3D }[] = [];

  /** keys of a node frame by frame; while it is `hidden` it is scaled to nothing – glTF itself cannot hide */
  const keyPlaces = (node: THREE.Object3D, frames: THREE.Matrix4[], hidden?: boolean[]) => {
    const before = node.quaternion.clone();
    const values = { position: [] as number[], quaternion: [] as number[], scale: [] as number[] };
    for (const [frame, matrix] of frames.entries()) {
      if (clips.some(({ from }) => from === frame)) {
        before.copy(node.quaternion);
      }
      const { place, turn, scale } = matrixParts(matrix, before);
      if (hidden?.[frame]) {
        scale.setScalar(0);
      }
      // the same turn written the other way round would spin between two keys
      if (turn.dot(before) < 0) {
        turn.set(-turn.x, -turn.y, -turn.z, -turn.w);
      }
      before.copy(turn);
      values.position.push(...place.toArray());
      values.quaternion.push(...turn.toArray());
      values.scale.push(...scale.toArray());
    }
    for (const channel of ['position', 'quaternion', 'scale'] as const) {
      const Track = channel === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
      addKeys(Track, `${node.uuid}.${channel}`, node[channel].toArray(), values[channel], !!hidden && channel === 'scale');
    }
  };

  /** `hiddenAround`: when a bone further out is hidden – it stays in the file as it is, what hangs on it goes */
  const walk = (group: THREE.Object3D, jointAround: Vec3, hiddenAround?: boolean[]) => {
    const instance = instanceOf(group);
    const ownJoint = instance && motion.joints.get(instance);
    const joint = ownJoint ?? ORIGIN;
    // a bone stands at its joint, other programs draw it there; the group's own origin may lie elsewhere
    const seen = (matrix: THREE.Matrix4) => moveBy(jointAround, -1).multiply(matrix).multiply(moveBy(joint, 1));
    let node = group;
    if (instance) {
      let holder = group;
      if (ownJoint) {
        node = new THREE.Bone();
        node.name = group.name;
        node.userData = group.userData;
        const siblings = group.parent!.children;
        siblings[siblings.indexOf(group)] = node;
        node.parent = group.parent;
        const drawn = group.children.filter(isDrawn);
        node.add(...group.children.filter((child) => !isDrawn(child)));
        if (drawn.length) {
          holder = new THREE.Group();
          holder.name = group.name;
          holder.position.set(-joint[0], -joint[1], -joint[2]);
          holder.add(...drawn);
        }
      }
      group.updateMatrix();
      seen(group.matrix).decompose(node.position, node.quaternion, node.scale);
      nodes.set(instance, [...(nodes.get(instance) ?? []), node]);
      const own = motion.hidden.get(instance);
      const hidden = own && hiddenAround ? own.map((gone, frame) => gone || hiddenAround[frame]) : (own ?? hiddenAround);
      const frames = motion.places.get(instance) ?? (hidden && hidden.map(() => group.matrix));
      if (frames) {
        // a bone scaled to nothing would pull the skin along
        keyPlaces(node, frames.map(seen), ownJoint ? undefined : hidden);
      }
      if (ownJoint && hidden && holder !== group) {
        holder.updateMatrix();
        keyPlaces(
          holder,
          hidden.map(() => holder.matrix),
          hidden,
        );
      }
      if (motion.skins.has(instance)) {
        figures.push({ instance, holder });
      }
      [...node.children].forEach((child) => isDrawn(child) || walk(child, joint, ownJoint && hidden));
      if (holder !== group) {
        node.add(holder);
      }
      return;
    }
    [...node.children].forEach((child) => isDrawn(child) || walk(child, joint));
  };
  /** the materials that change over time: a copy of each, one more for groups with looks of their own */
  const changing = new Map<string, THREE.MeshStandardMaterial>();
  const keyLooks = (group: THREE.Object3D, looksAround: DisplayLook[][]) => {
    const look = motion.looks.get(instanceOf(group)!);
    const looks = look ? [...looksAround, look] : looksAround;
    for (const mesh of meshesIn(group)) {
      const material = mesh.material as THREE.MeshStandardMaterial;
      const frames = looksOver(material, looks, motion);
      if (!frames.length) {
        continue;
      }
      const key = `${material.uuid} ${looks.length ? JSON.stringify(frames) : ''}`;
      let own = changing.get(key);
      if (!own) {
        own = material.clone();
        own.name = looks.length ? `${material.name} ${group.name}` : material.name;
        own.transparent ||= frames.some(({ opacity }) => opacity < 1);
        changing.set(key, own);
        const rest = material.color.toArray();
        addKeys(
          THREE.VectorKeyframeTrack,
          `${own.uuid}.baseColorFactor`,
          [...rest, material.opacity],
          // a picture takes the colour's place
          frames.flatMap(({ color, opacity }) => [...(material.map ? rest : new THREE.Color(color).toArray()), opacity]),
        );
      }
      mesh.material = own;
    }
    group.children.forEach((child) => isDrawn(child) || keyLooks(child, looks));
  };
  keyLooks(scene, []);
  walk(scene, ORIGIN);
  /** puts a camera or a light into the scene, with keys if it moves */
  const stand = (object: THREE.Object3D, name: string, stands: { eye: THREE.Vector3; turn: THREE.Quaternion }[]) => {
    object.name = name;
    object.position.copy(stands[0].eye);
    object.quaternion.copy(stands[0].turn);
    scene.add(object);
    keyPlaces(
      object,
      stands.map(({ eye, turn }) => new THREE.Matrix4().compose(eye, turn, ONE)),
    );
  };
  for (const { name, states } of motion.lights) {
    // programs that do not know the pointers show it as at its brightest
    const strongest = states.reduce((best, state) => ((state.intensity ?? 1) > (best.intensity ?? 1) ? state : best));
    const { kind, color = '#ffffff', intensity = 1, range = 10, angle = 30, penumbra = 0.3 } = strongest;
    const made =
      kind === 'spot'
        ? new THREE.SpotLight(color, intensity * CANDELA, range, THREE.MathUtils.degToRad(angle), penumbra)
        : new THREE.PointLight(color, intensity * CANDELA, range);
    if (made instanceof THREE.SpotLight) {
      made.target.position.copy(AHEAD);
      made.add(made.target);
    }
    stand(
      made,
      name,
      states.map((state) => lightStand(state, AHEAD)),
    );
    addKeys(
      THREE.NumberKeyframeTrack,
      `${made.uuid}.intensity`,
      [made.intensity],
      states.map((state) => (state.intensity ?? 1) * CANDELA),
    );
    addKeys(
      THREE.NumberKeyframeTrack,
      `${made.uuid}.distance`,
      [range],
      states.map((state) => state.range ?? 10),
    );
    if (made instanceof THREE.SpotLight) {
      const cones = states.map((state) => THREE.MathUtils.degToRad(state.angle ?? 30));
      addKeys(THREE.NumberKeyframeTrack, `${made.uuid}.angle`, [made.angle], cones);
      // the soft edge keeps its share, as the file has it at rest
      const inner = 1 - penumbra;
      addKeys(
        THREE.NumberKeyframeTrack,
        `${made.uuid}.innerAngle`,
        [made.angle * inner],
        cones.map((cone) => cone * inner),
      );
    }
    addKeys(
      THREE.ColorKeyframeTrack,
      `${made.uuid}.color`,
      made.color.toArray(),
      states.flatMap((state) => new THREE.Color(state.color ?? '#ffffff').toArray()),
    );
  }
  if (motion.sun) {
    const strengths = motion.sun.map(({ strength }) => strength * SUNLIGHT);
    const light = new THREE.DirectionalLight('#ffffff', Math.max(...strengths));
    light.target.position.copy(AHEAD);
    light.add(light.target);
    stand(
      light,
      'Sun', // i18n-ignore – name in the file
      motion.sun.map((state) => sunStand(state, AHEAD)),
    );
    addKeys(THREE.NumberKeyframeTrack, `${light.uuid}.intensity`, [light.intensity], strengths);
  }
  if (motion.camera) {
    const { name, states } = motion.camera;
    const camera = new THREE.PerspectiveCamera(states[0].fov);
    stand(camera, name, states.map(cameraStand));
    addKeys(
      THREE.NumberKeyframeTrack,
      `${camera.uuid}.fov`,
      [camera.fov],
      states.map(({ fov }) => fov),
    );
  }
  scene.updateMatrixWorld(true);

  for (const { instance, holder } of figures) {
    const skin = motion.skins.get(instance)!;
    const bones = skin.bones.map((bone) => nearestCopy(nodes.get(bone) ?? [], holder));
    // without all its bones (one is hidden) it stays as it stands
    const isWhole = bones.length > 0 && bones.every((bone) => bone);
    const meshes = meshesIn(holder);
    // glTF wants a bone for every point: those without one get one that rests with the group, called as Blender does
    if (isWhole && meshes.some(({ geometry }) => cornersOf(instance, geometry, skin.weights.keys()).includes(undefined))) {
      const resting = new THREE.Bone();
      resting.name = 'neutral_bone'; // i18n-ignore – name in the file
      holder.add(resting);
      resting.updateMatrixWorld(true);
      bones.push(resting);
    }
    const skeleton = isWhole ? new THREE.Skeleton(bones as THREE.Bone[]) : null;
    for (const mesh of meshes) {
      const bent = bentMesh(mesh, instance, skin, skeleton);
      holder.add(bent);
      mesh.removeFromParent();
      if (bent instanceof THREE.SkinnedMesh) {
        bent.updateMatrixWorld(true);
        bent.bind(skeleton!, bent.matrixWorld);
      }
      if (skin.shapes.length) {
        const values = Array.from({ length: motion.frames }, (_, frame) => skin.shapes.map(({ strengths }) => strengths[frame])).flat();
        addKeys(THREE.NumberKeyframeTrack, `${bent.uuid}.morphTargetInfluences`, bent.morphTargetInfluences!, values);
      }
    }
  }
  return clips.flatMap(({ name, times, tracks }) => (tracks.length ? [new THREE.AnimationClip(name, times.at(-1), tracks)] : []));
};
