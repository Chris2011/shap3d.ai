// Copies in an imported scene: nodes that hold the same meshes in the same materials and places – a chair standing in
// four spots – become one component. Pure.
import type * as THREE from 'three';

const SAMPLES = 32;

/** the arrays an import reads from a geometry; null when they lie interleaved in one buffer */
const arraysOf = (geometry: THREE.BufferGeometry) => {
  const names = Object.keys(geometry.attributes)
    .filter((name) => name === 'position' || name === 'color' || name.startsWith('uv'))
    .sort();
  const used = [geometry.index, ...names.map((name) => geometry.attributes[name])].filter((attribute) => attribute !== null);
  return used.some((attribute) => !(attribute as THREE.BufferAttribute).isBufferAttribute)
    ? null
    : { names: names.join(), arrays: used.map((attribute) => attribute.array) };
};

/** a name per geometry, the same for equal ones: files (FBX, ours of old) write a mesh again for each copy */
const geometryNames = () => {
  const names = new Map<string, string>();
  const alike = new Map<string, { name: string; arrays: ArrayLike<number>[] }[]>();
  return (geometry: THREE.BufferGeometry) => {
    let name = names.get(geometry.uuid);
    if (name === undefined) {
      name = geometry.uuid;
      const found = arraysOf(geometry);
      if (found) {
        const { arrays } = found;
        // a few values tell most apart, only those alike in them are compared in full
        const samples = arrays.map((array) =>
          Array.from({ length: SAMPLES }, (_, number) => array[Math.floor((number * array.length) / SAMPLES)]).join(),
        );
        const key = JSON.stringify([found.names, arrays.map(({ length }) => length), geometry.groups, samples]);
        const others = alike.get(key) ?? alike.set(key, []).get(key)!;
        const same = others.find((other) =>
          other.arrays.every((array, number) => {
            const mine = arrays[number];
            for (let at = 0; at < array.length; at++) {
              if (array[at] !== mine[at]) {
                return false;
              }
            }
            return true;
          }),
        );
        if (same) {
          name = same.name;
        } else {
          others.push({ name, arrays });
        }
      }
      names.set(geometry.uuid, name);
    }
    return name;
  };
};

/**
 * For each node the first one it is a copy of – itself when it is the first. `meshesOf` gives the meshes and lines a node owns,
 * `parentOf` the node above, `valuesOf` what else must be equal. Names may differ: files number their copies.
 */
export const firstOfCopies = (
  scene: THREE.Object3D,
  nodes: Set<THREE.Object3D>,
  meshesOf: (node: THREE.Object3D) => (THREE.Mesh | THREE.Line)[],
  parentOf: (node: THREE.Object3D) => THREE.Object3D | null,
  valuesOf: (node: THREE.Object3D) => unknown,
) => {
  const nameOf = geometryNames();
  const children = new Map<THREE.Object3D, THREE.Object3D[]>();
  // parents before children, in the order of the file: what lies in the first of some copies is itself the first
  const order: THREE.Object3D[] = [];
  scene.traverse((node) => {
    if (nodes.has(node)) {
      order.push(node);
      const above = parentOf(node);
      if (above) {
        (children.get(above) ?? children.set(above, []).get(above)!).push(node);
      }
    }
  });
  /** where `object` lies in `node`, a rounding apart is the same */
  const placeIn = (node: THREE.Object3D, object: THREE.Object3D) =>
    node.matrixWorld
      .clone()
      .invert()
      .multiply(object.matrixWorld)
      .elements.map((part) => Math.round(part * 1e5))
      .join();
  const kinds = new Map<string, number>();
  const kindOf = new Map<THREE.Object3D, number>();
  for (const node of [...order].reverse()) {
    const materialsOf = (mesh: THREE.Mesh | THREE.Line) => [mesh.material].flat().map((material) => material?.uuid);
    const key = JSON.stringify([
      // a node squashed flat cannot be turned back into its copy
      Math.abs(node.matrixWorld.determinant()) < 1e-15 ? node.uuid : '',
      valuesOf(node),
      meshesOf(node).map((mesh) => [mesh.type, nameOf(mesh.geometry), materialsOf(mesh), placeIn(node, mesh)]),
      (children.get(node) ?? []).map((child) => [kindOf.get(child), placeIn(node, child)]),
    ]);
    kindOf.set(node, kinds.get(key) ?? kinds.set(key, kinds.size).get(key)!);
  }
  const first = new Map<number, THREE.Object3D>();
  return new Map(
    order.map((node) => {
      const kind = kindOf.get(node)!;
      return [node, first.get(kind) ?? first.set(kind, node).get(kind)!] as const;
    }),
  );
};
