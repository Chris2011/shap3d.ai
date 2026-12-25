// The skeleton of an imported figure: its bones as groups inside each other and its meshes as skins with the weights of
// the file, in the data format of the animation plugin (animation.object) – the plugin poses and keys them, without it
// the figure stands as it is. Everything lies in the model's coordinates, the groups are not turned.
import * as THREE from 'three';
import type { Entities, Instance } from '../core/model';
import type { Model } from '../core/document';
import type { ImportedShapes } from './importShapes';
import { matrixParts } from './matrixParts.ts';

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
interface Key {
  frame: number;
  value: number;
  interp: 'linear' | 'constant';
}
/** a motion of the file that came in as keys */
export interface ImportedMotion {
  /** its own among the file's */
  name: string;
  /** the last frame with a key */
  end: number;
  /** per mesh with shapes (its uuid): how strong each one is, frame by frame */
  strengths: Map<string, number[][]>;
  /** the objects the motion hides, frame by frame – what lies in them goes with them */
  hidden: Map<THREE.Object3D, boolean[]>;
  /** the file's own */
  clip: THREE.AnimationClip;
}
type Tracks = Record<string, { keys: Key[] }>;
/** with keys per bone and channel (x, rx, sx …) */
type BoneMotion = ImportedMotion & { tracks: Tracks[] };
export interface ImportedRig {
  bones: RigBone[];
  /** the bones as the file's scene has them */
  nodes: THREE.Object3D[];
  /** its motions and the parts beside it that move */
  moving?: Omit<MovingParts, 'motions'> & { motions: BoneMotion[] };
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
    // motions and shapes find it as the mesh it was
    still.uuid = mesh.uuid;
    [...mesh.children].forEach((child) => still.add(child));
    mesh.parent!.add(still);
    mesh.removeFromParent();
    skins.set(still, skin);
  });
  return { bones, nodes, skins };
};

/** how far a channel may be off between two keys: metres, degrees, share – little, as it adds up from bone to bone */
const TOLERANCE = { place: 1e-4, turn: 0.01, scale: 2e-4 };

/** the values of the frames as few keys: only where a straight line between two keys would miss one by more than `off` */
export const keysOf = (values: number[], start: number, off: number): Key[] => {
  const kept = new Set([0, values.length - 1]);
  const spans = [[0, values.length - 1]];
  while (spans.length) {
    const [from, to] = spans.pop()!;
    let worst = off,
      at = -1;
    for (let k = from + 1; k < to; k++) {
      const miss = Math.abs(values[from] + ((values[to] - values[from]) * (k - from)) / (to - from) - values[k]);
      if (miss > worst) {
        [worst, at] = [miss, k];
      }
    }
    if (at > 0) {
      kept.add(at);
      spans.push([from, at], [at, to]);
    }
  }
  return [...kept]
    .sort((left, right) => left - right)
    .map((k) => ({ frame: start + k, value: Math.round(values[k] * 1e5) / 1e5, interp: 'linear' }));
};

/** the same turn (Euler XYZ, degrees) written as near as possible to the one before, so no channel jumps by 180° or 360° */
const nearestTurn = (turn: number[], before: number[]) => {
  const ways = [turn, [turn[0] + 180, 180 - turn[1], turn[2] + 180]].map((angles) =>
    angles.map((angle, k) => angle + 360 * Math.round((before[k] - angle) / 360)),
  );
  const [first, second] = ways.map((angles) => angles.reduce((sum, angle, k) => sum + Math.abs(angle - before[k]), 0));
  return first <= second ? ways[0] : ways[1];
};

export type Timeline = { fps: number; start: number };

/**
 * The motions of the file that move some of `nodes` or change a shape, one by one: per frame and node what takes it from
 * where it rests to where the motion has it, in the model's coordinates. `movers` are the objects whose tracks count.
 */
const sampleMotions = function* (
  scene: THREE.Object3D,
  conv: THREE.Matrix4,
  nodes: THREE.Object3D[],
  movers: Set<THREE.Object3D>,
  shapes: ImportedShapes,
  timeline: Timeline,
) {
  const taken = new Set<string>();
  const shaped: THREE.Mesh[] = [];
  scene.traverse((object) => shapes.has(object.uuid) && shaped.push(object as THREE.Mesh));
  const shapedNames = new Set(shaped.flatMap(({ name, uuid }) => [name, uuid]));
  const names = new Set([...movers].flatMap(({ name, uuid }) => [name, uuid]));
  const objects = new Map<string, THREE.Object3D>();
  scene.traverse((object) => objects.set(object.uuid, object).set(object.name, object));
  const restInverse = nodes.map((node) => conv.clone().multiply(node.matrixWorld).invert());
  for (const clip of scene.animations) {
    const { name, duration, tracks } = clip;
    const used = tracks.filter((track) => {
      const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
      if (propertyName === 'visible') {
        return objects.has(nodeName);
      }
      return propertyName === 'morphTargetInfluences'
        ? shapedNames.has(nodeName)
        : names.has(nodeName) && ['position', 'quaternion', 'scale', 'rotation'].includes(propertyName);
    });
    if (!used.length || !(duration > 0)) {
      continue;
    }
    const mixer = new THREE.AnimationMixer(scene);
    const action = mixer.clipAction(new THREE.AnimationClip(name, duration, used)).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    const frames = Math.max(1, Math.round(duration * timeline.fps));
    const moves = nodes.map((): THREE.Matrix4[] => []);
    const strengths = new Map(shaped.map(({ uuid }): [string, number[][]] => [uuid, []]));
    const blinking = used.flatMap((track) => {
      const { nodeName, propertyName } = THREE.PropertyBinding.parseTrackName(track.name);
      return propertyName === 'visible' ? [objects.get(nodeName)!] : [];
    });
    const hidden = new Map(blinking.map((object): [THREE.Object3D, boolean[]] => [object, []]));
    for (let frame = 0; frame <= frames; frame++) {
      // as exact as tracks store their times, else a step comes a frame late
      mixer.setTime(Math.min(duration, Math.fround(frame / timeline.fps)));
      scene.updateMatrixWorld(true);
      nodes.forEach((node, number) => moves[number].push(conv.clone().multiply(node.matrixWorld).multiply(restInverse[number])));
      hidden.forEach((list, object) => list.push(!object.visible));
      shaped.forEach(({ uuid, morphTargetInfluences }) => strengths.get(uuid)!.push([...morphTargetInfluences!]));
    }
    // back to the rest pose, the import goes on with it
    mixer.stopAllAction();
    mixer.uncacheRoot(scene);
    scene.updateMatrixWorld(true);
    const changing = [...strengths].some(([uuid, list]) =>
      list.some((all) => all.some((strength, target) => Math.abs(strength - shapes.get(uuid)!.list[target].amount) > 1e-3)),
    );
    hidden.forEach((list, object) => list.includes(true) || hidden.delete(object));
    if (
      changing ||
      hidden.size ||
      moves.some((list) => list.some(({ elements }) => elements.some((part, k) => Math.abs(part - (k % 5 ? 0 : 1)) > 1e-5)))
    ) {
      const title = name || `Clip ${taken.size + 1}`; // i18n-ignore – name in the model
      let own = title;
      for (let number = 2; taken.has(own); number++) {
        own = `${title} ${number}`;
      }
      taken.add(own);
      yield { name: own, clip, end: timeline.start + frames, moves, strengths, hidden };
    }
  }
};

/** the channels of a matrix as the animation plugin has them: where the pivot is, the turn in degrees, the scale */
const channelsOf = (matrix: THREE.Matrix4, pivot: Vec, before: number[]) => {
  const { place, turn, scale } = matrixParts(matrix);
  // nothing left of it (files hide things so): it stays where it was
  if (scale.length() < 1e-6) {
    return [...before.slice(0, 6), 0, 0, 0];
  }
  place.fromArray(pivot).applyMatrix4(matrix);
  const euler = new THREE.Euler().setFromQuaternion(turn, 'XYZ');
  return [
    ...place.toArray(),
    ...nearestTurn([euler.x, euler.y, euler.z].map(THREE.MathUtils.radToDeg), before.slice(3, 6)),
    ...scale.toArray(),
  ];
};

/** the keys of a group that rests at `rest` in its parent and is at `locals` frame by frame; a channel that rests has none */
const tracksOf = (rest: THREE.Matrix4, locals: THREE.Matrix4[], pivot: Vec, start: number) => {
  const resting = channelsOf(rest, pivot, [0, 0, 0, 0, 0, 0]);
  let before = resting;
  const frames = locals.map((local) => (before = channelsOf(local, pivot, before)));
  const tracks: Tracks = {};
  ['x', 'y', 'z', 'rx', 'ry', 'rz', 'sx', 'sy', 'sz'].forEach((channel, k) => {
    const off = k < 3 ? TOLERANCE.place : k < 6 ? TOLERANCE.turn : TOLERANCE.scale;
    const values = frames.map((frame) => frame[k]);
    if (values.some((value) => Math.abs(value - resting[k]) > off)) {
      tracks[channel] = { keys: keysOf(values, start, off) };
    }
  });
  return tracks;
};

/** the meshes without a bone and the nodes they lie in, which can move them */
const nodesOfParts = (scene: THREE.Object3D, bent?: ImportedRig['skins']) => {
  const found = new Set<THREE.Object3D>();
  scene.traverse((object) => {
    const part = (object as THREE.Mesh).isMesh && !bent?.has(object as THREE.Mesh);
    for (let at: THREE.Object3D | null = part ? object : null; at && at !== scene; at = at.parent) {
      found.add(at);
    }
  });
  return found;
};

/** the motions of a skeleton: each bone's group moves as seen from its parent's; what is beside it moves by itself */
export const readMotions = (
  scene: THREE.Object3D,
  conv: THREE.Matrix4,
  { bones, nodes, skins }: ImportedRig,
  shapes: ImportedShapes,
  timeline: Timeline,
) => {
  const parts = nodesOfParts(scene, skins);
  const movers = new Set(parts);
  for (const node of nodes) {
    // the nodes above the bones move them too
    for (let at: THREE.Object3D | null = node; at; at = at.parent) {
      movers.add(at);
    }
  }
  const motions: BoneMotion[] = [];
  const movesIn: PartMoves[] = [];
  for (const { moves, ...about } of sampleMotions(scene, conv, [...nodes, ...parts], movers, shapes, timeline)) {
    const tracks = bones.map(({ parent, head }, bone) => {
      const locals = moves[bone].map((move, frame) => (parent < 0 ? move : moves[parent][frame].clone().invert().multiply(move)));
      return tracksOf(new THREE.Matrix4(), locals, head, timeline.start);
    });
    motions.push({ ...about, tracks });
    movesIn.push(new Map([...parts].map((node, number) => [node, moves[nodes.length + number]])));
  }
  return { ...movingParts(conv, motions, movesIn, timeline), motions };
};

/** the motions of a scene without a skeleton: a door that opens, a wheel that turns */
export interface MovingParts {
  motions: ImportedMotion[];
  /** the nodes that move by themselves */
  nodes: Set<THREE.Object3D>;
  /** keys for the group of one of them; `frame` and `frameAbove` say where its group and the one around it lie in the model */
  keep: (
    instance: Instance,
    node: THREE.Object3D,
    above: THREE.Object3D | null,
    frame: THREE.Matrix4,
    frameAbove: THREE.Matrix4 | undefined,
  ) => void;
}
/** by the node, frame by frame: what takes it from its rest to where the motion has it */
type PartMoves = Map<THREE.Object3D, THREE.Matrix4[]>;
const movingParts = (conv: THREE.Matrix4, motions: ImportedMotion[], movesIn: PartMoves[], timeline: Timeline): MovingParts => {
  // files key everything there is: a part counts only if it moves against what it lies in
  const still = (node: THREE.Object3D, movesOf: PartMoves) => {
    const around = movesOf.get(node.parent!);
    return movesOf
      .get(node)!
      .every(({ elements }, frame) =>
        elements.every((part, k) => Math.abs(part - (around ? around[frame].elements[k] : k % 5 ? 0 : 1)) < 1e-5),
      );
  };
  return {
    motions,
    nodes: new Set(
      [...(movesIn[0]?.keys() ?? [])].filter((node) =>
        motions.some(({ hidden }, number) => !still(node, movesIn[number]) || hidden.has(node)),
      ),
    ),
    keep: (instance, node, above, frame, frameAbove = new THREE.Matrix4()) => {
      if (!movesIn[0]?.has(node)) {
        return;
      }
      // it turns about the node's own origin: the hinge of a door, the hub of a wheel
      const pivot = new THREE.Vector3().setFromMatrixPosition(node.matrixWorld).applyMatrix4(conv).applyMatrix4(frame.clone().invert());
      const rest = frameAbove.clone().invert().multiply(frame);
      const tracks = movesIn.map((movesOf) => {
        const around = above && movesOf.get(above);
        const locals = movesOf
          .get(node)!
          .map((move, k) => (around ? around[k].clone().multiply(frameAbove) : frameAbove.clone()).invert().multiply(move).multiply(frame));
        return tracksOf(rest, locals, pivot.toArray(), timeline.start);
      });
      if (tracks.some((keyed) => Object.keys(keyed).length)) {
        keepAnimation(instance, { pivot: pivot.toArray() });
        addTracks(instance, motions, tracks);
      }
    },
  };
};
export const readMovingParts = (
  scene: THREE.Object3D,
  conv: THREE.Matrix4,
  shapes: ImportedShapes,
  timeline: Timeline,
): MovingParts | undefined => {
  if (!scene.animations.length) {
    return undefined;
  }
  const parts = nodesOfParts(scene);
  const motions = [...sampleMotions(scene, conv, [...parts], parts, shapes, timeline)];
  if (!motions.length) {
    return undefined;
  }
  const movesIn = motions.map(({ moves }) => new Map([...parts].map((node, number) => [node, moves[number]])));
  return movingParts(conv, motions, movesIn, timeline);
};

interface KeyedData {
  tracks?: Tracks;
  clips?: { name: string; tracks: Tracks }[];
}
const keyedData = (instance: Instance) => (instance.pluginData?.animation ?? {}) as KeyedData;

/** the keys of a group moved along with it */
export const shiftKeys = (instance: Instance, by: THREE.Vector3) => {
  const { tracks, clips = [] } = keyedData(instance);
  for (const moved of [tracks, ...clips.map((clip) => clip.tracks)]) {
    for (const channel of ['x', 'y', 'z'] as const) {
      for (const key of moved?.[channel]?.keys ?? []) {
        key.value += by[channel];
      }
    }
  }
};

export const base64 = (array: Float32Array | Uint32Array | Uint16Array | Uint8Array) => {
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

export const keepAnimation = (instance: Instance, data: Record<string, unknown>) => {
  instance.pluginData = { ...instance.pluginData, animation: { tracks: {}, ...data } };
};

/**
 * Adds a group's keys in each of the motions. The first motion is the one that plays; several are clips the animation plugin
 * switches between, the one that plays has its keys in `tracks` and none in its clip.
 */
export const addTracks = (instance: Instance, motions: ImportedMotion[], added: Tracks[]) => {
  const { tracks, clips, ...data } = keyedData(instance);
  keepAnimation(instance, {
    ...data,
    tracks: { ...tracks, ...added[0] },
    ...(motions.length > 1 && {
      clip: motions[0].name,
      clips: motions.map(({ name }, number) => ({ name, tracks: number ? { ...clips?.[number].tracks, ...added[number] } : {} })),
    }),
  });
};

/** the group of the figure: its bones, a group each inside its parent's; the skins are put into it with `markSkin` */
export const buildRig = (model: Model, into: Entities, rig: ImportedRig, name: string) => {
  const figure = model.newDefinition(model.uniqueDefName(name), false);
  const instance = into.addInstance(figure, new THREE.Matrix4(), name);
  keepAnimation(instance, { rig: { poses: [] } });
  const names = new Set(rig.bones.map((bone) => bone.name));
  const groups: Entities[] = [];
  for (const [number, { name: bone, parent, head, tail }] of rig.bones.entries()) {
    const definition = model.newDefinition(model.uniqueDefName(bone), false);
    groups.push(definition.entities);
    const placed = (groups[parent] ?? figure.entities).addInstance(definition, new THREE.Matrix4(), bone);
    keepAnimation(placed, { pivot: head, bone: { name: bone, tail, ...sideOf(bone, names) } });
    const motions = rig.moving?.motions ?? [];
    addTracks(
      placed,
      motions,
      motions.map(({ tracks }) => tracks[number]),
    );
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

/** keys that hide the group of `node` where a motion hides it; `upTo` is the group around it, which goes by itself */
export const keepHidden = (
  instance: Instance,
  node: THREE.Object3D,
  upTo: THREE.Object3D | null,
  motions: ImportedMotion[],
  start: number,
) => {
  const added = motions.map(({ hidden }): Tracks => {
    const lists: boolean[][] = [];
    for (let at: THREE.Object3D | null = node; at && at !== upTo; at = at.parent) {
      lists.push(...(hidden.has(at) ? [hidden.get(at)!] : []));
    }
    const gone = lists[0]?.map((_, frame) => lists.some((list) => list[frame])) ?? [];
    if (!gone.includes(true)) {
      return {};
    }
    const keys = gone.flatMap((away, frame): Key[] =>
      frame && away === gone[frame - 1] ? [] : [{ frame: start + frame, value: away ? 0 : 1, interp: 'constant' }],
    );
    return { visible: { keys } };
  });
  if (added.some(({ visible }) => visible)) {
    addTracks(instance, motions, added);
  }
};
