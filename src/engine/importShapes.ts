// The morph targets (blend shapes) of an imported scene as shapes of the groups their meshes become, in the data format of
// the animation plugin (animation.object): it has a slider and keys for each – without it the meshes stay at rest.
import * as THREE from 'three';
import type { Instance } from '../core/model';
import { addTracks, base64, keepAnimation, keysOf, type ImportedMotion } from './importRig.ts';

/** a mesh's points and how far each shape moves them at full strength, in the model's coordinates */
interface MeshShapes {
  points: Float32Array;
  list: { name: string; amount: number; offsets: Float32Array }[];
}
/** by the uuid of the mesh */
export type ImportedShapes = Map<string, MeshShapes>;

/** a point moved by less does not count, metres */
const LEAST_MOVE = 1e-6;
const STRENGTH_OFF = 1e-3;

/** The shapes of all meshes, as they look where the bones hold them. The scene is left without them, at rest. */
export const readShapes = (scene: THREE.Object3D, conv: THREE.Matrix4): ImportedShapes => {
  const shapes: ImportedShapes = new Map();
  const geometries = new Set<THREE.BufferGeometry>();
  scene.traverse((object) => {
    const mesh = object as THREE.Mesh;
    const targets = mesh.isMesh ? mesh.geometry.morphAttributes.position : undefined;
    const influences = mesh.morphTargetInfluences;
    if (!targets?.length || !influences) {
      return;
    }
    geometries.add(mesh.geometry);
    const toModel = conv.clone().multiply(mesh.matrixWorld);
    const position = mesh.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    const placeOf = (vertex: number) => mesh.getVertexPosition(vertex, point).applyMatrix4(toModel);
    mesh.geometry.morphAttributes.position = [];
    const points = new Float32Array(position.count * 3);
    for (let vertex = 0; vertex < position.count; vertex++) {
      placeOf(vertex).toArray(points, vertex * 3);
    }
    const names = new Map(Object.entries(mesh.morphTargetDictionary ?? {}).map(([name, target]) => [target, name]));
    mesh.morphTargetInfluences = [1];
    const list = targets.map((moved, target) => {
      // one shape at a time and only the points it moves: a face has 50 of them, three.js would go through all for each point
      mesh.geometry.morphAttributes.position = [moved as THREE.BufferAttribute];
      const offsets = new Float32Array(points.length);
      for (let vertex = 0; vertex < position.count; vertex++) {
        const still = [0, 1, 2].every(
          (k) => moved.getComponent(vertex, k) === (mesh.geometry.morphTargetsRelative ? 0 : position.getComponent(vertex, k)),
        );
        if (!still) {
          placeOf(vertex).toArray(offsets, vertex * 3);
          for (let k = vertex * 3; k < vertex * 3 + 3; k++) {
            offsets[k] -= points[k];
          }
        }
      }
      const name = names.get(target) ?? '';
      // three.js numbers those without a name
      return { name: name && name !== String(target) ? name : `Shape ${target + 1}`, amount: influences[target], offsets };
    });
    // another mesh may use the same geometry
    mesh.geometry.morphAttributes.position = targets;
    mesh.morphTargetInfluences = influences;
    shapes.set(mesh.uuid, { points, list });
  });
  geometries.forEach((geometry) => (geometry.morphAttributes = {}));
  return shapes;
};

/** gives the group of some meshes their shapes, equal names as one; `frame` says where it lies in the model */
export const keepShapes = (
  instance: Instance,
  meshes: THREE.Mesh[],
  shapes: ImportedShapes,
  frame: THREE.Matrix4,
  motions: ImportedMotion[],
  start: number,
) => {
  const into = frame.clone().invert();
  const turn = new THREE.Matrix3().setFromMatrix4(into);
  const numbers = new Map<string, number>();
  const points: number[] = [];
  const found = new Map<string, { amount: number; at: Map<number, number[]>; strengths: (number[] | undefined)[] }>();
  const vector = new THREE.Vector3();
  for (const mesh of meshes) {
    const own = shapes.get(mesh.uuid);
    /** the number of the point at a corner – seams have a point once per side */
    const known = new Map<number, number>();
    const numberOf = (corner: number) => {
      let number = known.get(corner);
      if (number === undefined) {
        const place = vector.fromArray(own!.points, corner).applyMatrix4(into).toArray();
        const key = place.map((part) => Math.round(part * 1e6)).join();
        number = numbers.get(key) ?? points.push(...place) / 3 - 1;
        numbers.set(key, number);
        known.set(corner, number);
      }
      return number;
    };
    own?.list.forEach(({ name, amount, offsets }, target) => {
      const shape = found.get(name) ?? {
        amount,
        at: new Map(),
        strengths: motions.map((motion) => motion.strengths.get(mesh.uuid)?.map((all) => all[target])),
      };
      for (let k = 0; k < offsets.length; k += 3) {
        if (vector.fromArray(offsets, k).length() < LEAST_MOVE) {
          continue;
        }
        const offset = vector.applyMatrix3(turn).toArray();
        shape.at.set(numberOf(k), offset);
      }
      if (shape.at.size) {
        found.set(name, shape);
      }
    });
  }
  if (!found.size) {
    return;
  }
  keepAnimation(instance, {
    ...(instance.pluginData?.animation as object | undefined),
    shapes: {
      points: base64(Float32Array.from(points)),
      list: [...found].map(([name, { amount, at }]) => ({
        name,
        amount,
        at: base64(Uint32Array.from(at.keys())),
        offsets: base64(Float32Array.from([...at.values()].flat())),
      })),
    },
  });
  const keysIn = motions.map((_, number) =>
    Object.fromEntries(
      [...found].flatMap(([name, { amount, strengths }]) =>
        strengths[number]?.some((strength) => Math.abs(strength - amount) > STRENGTH_OFF)
          ? [[`shape.${name}`, { keys: keysOf(strengths[number], start, STRENGTH_OFF) }]]
          : [],
      ),
    ),
  );
  addTracks(instance, motions, keysIn);
};
