// The skeleton of an imported figure: its bones as groups inside each other and its meshes as skins with the weights of
// the file, in the data format of the animation plugin (animation.object) – the plugin poses and keys them, without it
// the figure stands as it is. Everything lies in the model's coordinates, the groups are not turned.
import * as THREE from 'three';
import type { Entities, Instance } from '../core/model';
import type { Model } from '../core/document';

type Vec = [number, number, number];

interface RigBone {
  name: string;
  parent: number;
  head: Vec;
  tail: Vec;
}
/** points and, for each, up to four bones and their shares (of 255) */
interface Skin {
  points: Float32Array;
  joints: Uint16Array;
  shares: Uint8Array;
}
export interface ImportedRig {
  bones: RigBone[];
  /** the meshes that move with bones */
  skins: Map<THREE.Mesh, Skin>;
}

/** a bone's head and its parent's further than this apart point somewhere */
const LEAST_LENGTH = 1e-5;
const LONE_LENGTH = 0.1;

/**
 * The skeleton of a scene with skinned meshes, else null. Their points are put where the bones hold them in the file –
 * its rest pose here. A mesh that only hangs on a bone (a sword in a hand) moves with that bone alone.
 */
export const readRig = (scene: THREE.Object3D, conv: THREE.Matrix4, titleOf: (node: THREE.Object3D) => string): ImportedRig | null => {
  const used = new Set<THREE.Object3D>();
  scene.traverse((object) => {
    if ((object as THREE.SkinnedMesh).isSkinnedMesh) {
      for (const bone of (object as THREE.SkinnedMesh).skeleton.bones) {
        for (let at: THREE.Object3D | null = bone; at && (at === bone || (at as THREE.Bone).isBone); at = at.parent) {
          used.add(at);
        }
      }
    }
  });
  if (!used.size) {
    return null;
  }
  // parents before children
  const nodes: THREE.Object3D[] = [];
  scene.traverse((object) => used.has(object) && nodes.push(object));
  const numbers = new Map(nodes.map((node, number) => [node, number]));
  /** the bone `node` hangs on, -1: none */
  const boneAbove = (node: THREE.Object3D) => {
    for (let at = node.parent; at; at = at.parent) {
      const number = numbers.get(at);
      if (number !== undefined) {
        return number;
      }
    }
    return -1;
  };
  const heads = nodes.map((node) => new THREE.Vector3().setFromMatrixPosition(node.matrixWorld).applyMatrix4(conv));
  const parents = nodes.map(boneAbove);
  const taken = new Set<string>();
  const bones = nodes.map((node, number): RigBone => {
    // poses find bones by their names: no two may share one – the loader's own names are numbered
    const title = titleOf(node);
    const name = [title, node.name].find((wanted) => wanted && !taken.has(wanted)) ?? `${title || 'Bone'} ${number + 1}`;
    taken.add(name);
    const head = heads[number];
    // files have no tails: a bone points at the middle of its children, the last ones go on as their parent did
    const children = heads.filter((_, other) => parents[other] === number);
    const tail = new THREE.Vector3();
    if (children.length) {
      children.forEach((child) => tail.addScaledVector(child, 1 / children.length));
    }
    if (!children.length || tail.distanceTo(head) < LEAST_LENGTH) {
      const along = parents[number] >= 0 ? head.clone().sub(heads[parents[number]]) : new THREE.Vector3();
      tail.copy(head).add(along.length() < LEAST_LENGTH ? along.set(0, 0, LONE_LENGTH) : along.multiplyScalar(0.5));
    }
    return { name, parent: parents[number], head: head.toArray(), tail: tail.toArray() };
  });

  const skins: ImportedRig['skins'] = new Map();
  const objects: THREE.Object3D[] = [];
  scene.traverse((object) => objects.push(object));
  objects.forEach((object) => {
    const mesh = object as THREE.SkinnedMesh;
    const position = mesh.isMesh && mesh.geometry.getAttribute('position');
    if (!position) {
      return;
    }
    const above = boneAbove(mesh);
    if (!mesh.isSkinnedMesh && above < 0) {
      return;
    }
    const toModel = conv.clone().multiply(mesh.matrixWorld);
    const skin: Skin = {
      points: new Float32Array(position.count * 3),
      joints: new Uint16Array(position.count * 4),
      shares: new Uint8Array(position.count * 4),
    };
    const posed = new Float32Array(position.count * 3);
    const { skinIndex, skinWeight } = mesh.geometry.attributes;
    const point = new THREE.Vector3();
    for (let vertex = 0; vertex < position.count; vertex++) {
      const weights = mesh.isSkinnedMesh ? [0, 1, 2, 3].map((k) => skinWeight.getComponent(vertex, k)) : [];
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      // a point no bone holds stays where the mesh has it
      if (total) {
        mesh.getVertexPosition(vertex, point);
      } else {
        point.fromBufferAttribute(position, vertex);
      }
      point.toArray(posed, vertex * 3);
      point.applyMatrix4(toModel).toArray(skin.points, vertex * 3);
      if (!mesh.isSkinnedMesh) {
        skin.joints[vertex * 4] = above;
        skin.shares[vertex * 4] = 255;
        continue;
      }
      weights.forEach((weight, k) => {
        skin.joints[vertex * 4 + k] = numbers.get(mesh.skeleton.bones[skinIndex.getComponent(vertex, k)]) ?? 0;
        skin.shares[vertex * 4 + k] = Math.round((255 * weight) / (total || 1));
      });
    }
    // the faces are made of the points as posed; another mesh may use the same geometry, so it gets one of its own
    const geometry = new THREE.BufferGeometry();
    for (const [name, attribute] of Object.entries(mesh.geometry.attributes)) {
      if (!name.startsWith('skin')) {
        geometry.setAttribute(name, attribute);
      }
    }
    geometry.setIndex(mesh.geometry.getIndex());
    mesh.geometry.groups.forEach(({ start, count, materialIndex }) => geometry.addGroup(start, count, materialIndex));
    geometry.setAttribute('position', new THREE.BufferAttribute(posed, 3));
    // posed for good: a plain mesh takes its place, three.js would bend a skinned one again
    const still = new THREE.Mesh().copy(mesh as THREE.Mesh, false);
    still.geometry = geometry;
    [...mesh.children].forEach((child) => still.add(child));
    mesh.parent!.add(still);
    mesh.removeFromParent();
    skins.set(still, skin);
  });
  return { bones, skins };
};

const base64 = (array: Float32Array | Uint16Array | Uint8Array) => {
  const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
  let text = '';
  for (let at = 0; at < bytes.length; at += 0x8000) {
    text += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  }
  return btoa(text);
};

const SWAPPED: Record<string, string> = { left: 'right', Left: 'Right', LEFT: 'RIGHT', l: 'r', L: 'R' };
const OTHER_SIDE = { ...SWAPPED, ...Object.fromEntries(Object.entries(SWAPPED).map(([left, right]) => [right, left])) };
/** "LeftArm", "thigh_l", "hand.L.001": the side and the partner on the other one, if the skeleton has it */
const sideOf = (name: string, names: Set<string>) => {
  const match = /^(.*?)(left|Left|LEFT|right|Right|RIGHT)(.*)$/.exec(name) ?? /^(.*[ ._-])([lLrR])((?:[ ._-].*)?)$/.exec(name);
  const mirror = match && match[1] + OTHER_SIDE[match[2]] + match[3];
  return mirror && names.has(mirror) ? { side: /^l/i.test(match[2]) ? 'L' : 'R', mirror } : {};
};

const keepAnimation = (instance: Instance, data: Record<string, unknown>) => {
  instance.pluginData = { ...instance.pluginData, animation: { tracks: {}, ...data } };
};

/** the group of the figure: its bones, a group each inside its parent's; the skins are put into it with `markSkin` */
export const buildRig = (model: Model, into: Entities, rig: ImportedRig, name: string) => {
  const figure = model.newDefinition(model.uniqueDefName(name), false);
  const instance = into.addInstance(figure, new THREE.Matrix4(), name);
  keepAnimation(instance, { rig: { poses: [] } });
  const names = new Set(rig.bones.map((bone) => bone.name));
  const groups: Entities[] = [];
  for (const { name: bone, parent, head, tail } of rig.bones) {
    const definition = model.newDefinition(model.uniqueDefName(bone), false);
    groups.push(definition.entities);
    const placed = (groups[parent] ?? figure.entities).addInstance(definition, new THREE.Matrix4(), bone);
    keepAnimation(placed, { pivot: head, bone: { name: bone, tail, ...sideOf(bone, names) } });
  }
  return figure.entities;
};

/** the group of some meshes bends with the bones as the file weights them */
export const markSkin = (instance: Instance, rig: ImportedRig, meshes: THREE.Mesh[]) => {
  const skins = meshes.map((mesh) => rig.skins.get(mesh)).filter((skin) => !!skin);
  if (!skins.length) {
    return;
  }
  // seams have a point once per side
  const seen = new Set<string>();
  const points: number[] = [];
  const joints: number[] = [];
  const shares: number[] = [];
  for (const skin of skins) {
    for (let vertex = 0; vertex < skin.points.length / 3; vertex++) {
      const place = skin.points.subarray(vertex * 3, vertex * 3 + 3);
      const key = place.map((part) => Math.round(part * 1e6)).join();
      if (!seen.has(key)) {
        seen.add(key);
        points.push(...place);
        joints.push(...skin.joints.subarray(vertex * 4, vertex * 4 + 4));
        shares.push(...skin.shares.subarray(vertex * 4, vertex * 4 + 4));
      }
    }
  }
  keepAnimation(instance, {
    skin: true,
    weights: {
      bones: rig.bones.map((bone) => bone.name),
      points: base64(Float32Array.from(points)),
      joints: base64(Uint16Array.from(joints)),
      shares: base64(Uint8Array.from(shares)),
    },
  });
};
