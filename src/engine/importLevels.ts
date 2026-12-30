// Levels of detail that files keep side by side under names like Tree_LOD0, Tree_LOD1 (Unity, Unreal and asset packs).
import * as THREE from 'three';

/** what they are levels of, and which one: 0 is the finest */
export const LEVEL = /^(?:(.*)[\s_.-])?LOD[\s_-]*(\d+)$/i;

/** takes the coarser levels out of the scene where they lie on a finer one; returns how many. Its matrices must be up to date. */
export const dropCoarserLevels = (scene: THREE.Object3D, titleOf: (node: THREE.Object3D) => string) => {
  const coarser: THREE.Object3D[] = [];
  scene.traverse(({ children }) => {
    const families = new Map<string, { node: THREE.Object3D; level: number }[]>();
    for (const node of children) {
      const [, stem = '', level] = LEVEL.exec(titleOf(node)) ?? [];
      if (level !== undefined) {
        families.set(stem, [...(families.get(stem) ?? []), { node, level: Number(level) }]);
      }
    }
    for (const family of families.values()) {
      if (family.length < 2) {
        continue;
      }
      const boxes = family.map(({ node }) => new THREE.Box3().setFromObject(node));
      family.forEach(({ node, level }, at) => {
        // laid out side by side they are there to be seen
        if (family.some((other, k) => other.level < level && boxes[k].intersectsBox(boxes[at]))) {
          coarser.push(node);
        }
      });
    }
  });
  coarser.forEach((node) => node.removeFromParent());
  return coarser.length;
};
