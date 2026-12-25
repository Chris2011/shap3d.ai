// Puts what bends and moves into the plain three.js scene of the model, for exporters that write three.js' own bones,
// skinned meshes, morph targets and clips (glTF).
import * as THREE from 'three';
import type { Instance } from '../core/model';
import { nearestCopy, type ExportMotion, type ExportSkin } from './exportMotion.ts';

type Vec3 = [number, number, number];
const ORIGIN: Vec3 = [0, 0, 0];
/** nearer than this to its rest in every frame a channel gets no keys: metres, share */
const STILL = 1e-6;

const moveBy = ([x, y, z]: Vec3, sign: 1 | -1) => new THREE.Matrix4().makeTranslation(x * sign, y * sign, z * sign);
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

/** a mesh with the shapes and the bones of its skin; three.js holds four bones a corner, the strongest */
const bentMesh = (mesh: THREE.Mesh, instance: Instance, { weights, shapes }: ExportSkin, skeleton: THREE.Skeleton | null) => {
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
    geometry.morphTargetsRelative = true;
  }
  if (skeleton) {
    const joints = new THREE.BufferAttribute(new Uint16Array(count * 4), 4);
    const shares = new THREE.BufferAttribute(new Float32Array(count * 4), 4);
    cornersOf(instance, geometry, weights.keys()).forEach((id, corner) => {
      const strongest = [...(weights.get(id!) ?? [[0, 1]])].sort((left, right) => right[1] - left[1]).slice(0, 4);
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

/** makes the groups of `scene` that are bones into bones, bends its meshes with them; returns the motion, if anything moves */
export const addFigures = (
  scene: THREE.Object3D,
  motion: ExportMotion,
  instanceOf: (group: THREE.Object3D) => Instance | undefined,
): THREE.AnimationClip[] => {
  const times = Array.from({ length: motion.frames }, (_, frame) => frame / motion.fps);
  const tracks: THREE.KeyframeTrack[] = [];
  const nodes = new Map<Instance, THREE.Object3D[]>();
  const figures: { instance: Instance; holder: THREE.Object3D }[] = [];

  const keyPlaces = (node: THREE.Object3D, frames: THREE.Matrix4[]) => {
    const [place, turn, scale] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    const before = node.quaternion.clone();
    const values = { position: [] as number[], quaternion: [] as number[], scale: [] as number[] };
    for (const matrix of frames) {
      matrix.decompose(place, turn, scale);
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
      const rest = node[channel].toArray();
      if (values[channel].some((part, k) => Math.abs(part - rest[k % rest.length]) > STILL)) {
        const Track = channel === 'quaternion' ? THREE.QuaternionKeyframeTrack : THREE.VectorKeyframeTrack;
        tracks.push(new Track(`${node.uuid}.${channel}`, times, values[channel]));
      }
    }
  };

  const walk = (group: THREE.Object3D, jointAround: Vec3) => {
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
        const meshes = meshesIn(group);
        node.add(...group.children.filter((child) => !(child as THREE.Mesh).isMesh));
        if (meshes.length) {
          holder = new THREE.Group();
          holder.name = group.name;
          holder.position.set(-joint[0], -joint[1], -joint[2]);
          holder.add(...meshes);
        }
      }
      group.updateMatrix();
      seen(group.matrix).decompose(node.position, node.quaternion, node.scale);
      nodes.set(instance, [...(nodes.get(instance) ?? []), node]);
      const frames = motion.places.get(instance);
      if (frames) {
        keyPlaces(node, frames.map(seen));
      }
      if (motion.skins.has(instance)) {
        figures.push({ instance, holder });
      }
      [...node.children].forEach((child) => (child as THREE.Mesh).isMesh || walk(child, joint));
      if (holder !== group) {
        node.add(holder);
      }
      return;
    }
    [...node.children].forEach((child) => (child as THREE.Mesh).isMesh || walk(child, joint));
  };
  walk(scene, ORIGIN);
  scene.updateMatrixWorld(true);

  for (const { instance, holder } of figures) {
    const skin = motion.skins.get(instance)!;
    const bones = skin.bones.map((bone) => nearestCopy(nodes.get(bone) ?? [], holder));
    // without all its bones (one is hidden) it stays as it stands
    const skeleton = bones.length && bones.every((bone) => bone) ? new THREE.Skeleton(bones as THREE.Bone[]) : null;
    for (const mesh of meshesIn(holder)) {
      const bent = bentMesh(mesh, instance, skin, skeleton);
      holder.add(bent);
      mesh.removeFromParent();
      if (bent instanceof THREE.SkinnedMesh) {
        bent.updateMatrixWorld(true);
        bent.bind(skeleton!, bent.matrixWorld);
      }
      if (skin.shapes.some(({ strengths }) => strengths.some((strength) => Math.abs(strength - strengths[0]) > STILL))) {
        const values = times.flatMap((_, frame) => skin.shapes.map(({ strengths }) => strengths[frame]));
        tracks.push(new THREE.NumberKeyframeTrack(`${bent.uuid}.morphTargetInfluences`, times, values));
      }
    }
  }
  const name = scene.name || 'Animation'; // i18n-ignore – name in the file
  return tracks.length ? [new THREE.AnimationClip(name, times.at(-1), tracks)] : [];
};
