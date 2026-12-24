// The morph targets (blend shapes) of an imported scene as shapes of the groups their meshes become, in the data format of
// the animation plugin (animation.object): it has a slider and keys for each – without it the meshes stay at rest.
import * as THREE from 'three';
import type { Instance } from '../core/model';
import { base64, keepAnimation, keysOf, type ImportedMotion } from './importRig';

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
    const amounts = [...influences];
    const toModel = conv.clone().multiply(mesh.matrixWorld);
    const { count } = mesh.geometry.getAttribute('position');
    const point = new THREE.Vector3();
    const placed = () => {
      const places = new Float32Array(count * 3);
      for (let vertex = 0; vertex < count; vertex++) {
        mesh
          .getVertexPosition(vertex, point)
          .applyMatrix4(toModel)
          .toArray(places, vertex * 3);
      }
      return places;
    };
    influences.fill(0);
    const points = placed();
    const names = new Map(Object.entries(mesh.morphTargetDictionary ?? {}).map(([name, target]) => [target, name]));
    const list = targets.map((_, target) => {
      influences[target] = 1;
      const offsets = placed().map((part, k) => part - points[k]);
      influences[target] = 0;
      const name = names.get(target) ?? '';
      // three.js numbers those without a name
      return { name: name && name !== String(target) ? name : `Shape ${target + 1}`, amount: amounts[target], offsets };
    });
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
  motion: ImportedMotion | undefined,
  start: number,
) => {
  const into = frame.clone().invert();
  const turn = new THREE.Matrix3().setFromMatrix4(into);
  const numbers = new Map<string, number>();
  const points: number[] = [];
  const found = new Map<string, { amount: number; at: Map<number, number[]>; strengths?: number[] }>();
  const vector = new THREE.Vector3();
  for (const mesh of meshes) {
    const own = shapes.get(mesh.uuid);
    own?.list.forEach(({ name, amount, offsets }, target) => {
      const shape = found.get(name) ?? { amount, at: new Map(), strengths: motion?.strengths.get(mesh.uuid)?.map((all) => all[target]) };
      for (let k = 0; k < offsets.length; k += 3) {
        if (vector.fromArray(offsets, k).length() < LEAST_MOVE) {
          continue;
        }
        const offset = vector.applyMatrix3(turn).toArray();
        const place = vector.fromArray(own.points, k).applyMatrix4(into).toArray();
        // seams have a point once per side
        const key = place.map((part) => Math.round(part * 1e6)).join();
        let number = numbers.get(key);
        if (number === undefined) {
          number = points.push(...place) / 3 - 1;
          numbers.set(key, number);
        }
        shape.at.set(number, offset);
      }
      if (shape.at.size) {
        found.set(name, shape);
      }
    });
  }
  if (!found.size) {
    return;
  }
  const { tracks, ...data } = (instance.pluginData?.animation ?? {}) as { tracks?: object };
  const keyed = [...found].flatMap(([name, { amount, strengths }]) =>
    strengths?.some((strength) => Math.abs(strength - amount) > STRENGTH_OFF)
      ? [[`shape.${name}`, { keys: keysOf(strengths, start, STRENGTH_OFF) }]]
      : [],
  );
  keepAnimation(instance, {
    ...data,
    tracks: { ...tracks, ...Object.fromEntries(keyed) },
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
};
