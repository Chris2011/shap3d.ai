// Collision bodies that game files keep beside what is seen: UCX_Crate_01 (Unreal), Crate-colonly (Godot).
import type * as THREE from 'three';
import { LEVEL } from './importLevels';

/** Unreal: boxes, capsules, spheres and convex bodies, named after the mesh they belong to */
const UNREAL = /^(?:UBX|UCP|USP|UCX)_(.+)$/i;
/** Godot: only there to be hit; `-col` alone is seen as well. Blender numbers copies: `.001` */
const GODOT = /[-$_](?:conv)?colonly(?:\.\d+)?$/i;
/** the numbers behind the mesh's name when it has several bodies */
const NUMBER = /[_.]\d+$/;

/** takes the collision bodies out of the scene, where it holds what they belong to; returns how many */
export const dropCollisionBodies = (scene: THREE.Object3D, titleOf: (node: THREE.Object3D) => string) => {
  const bodies: { node: THREE.Object3D; of?: string }[] = [];
  /** the names of the seen meshes and of the nodes around them, those of levels of detail also without the level: UCX_Crate goes with Crate_LOD0 */
  const seen = new Set<string>();
  const visit = (node: THREE.Object3D, around: string[]) => {
    const title = titleOf(node);
    const [, of] = UNREAL.exec(title) ?? [];
    if (of !== undefined || GODOT.test(title)) {
      bodies.push({ node, of: of?.toLowerCase() });
      return;
    }
    const names = [...around, title.toLowerCase()];
    if ((node as THREE.Mesh).isMesh) {
      names.forEach((name) => seen.add(name).add(LEVEL.exec(name)?.[1] ?? name));
    }
    node.children.forEach((child) => visit(child, names));
  };
  visit(scene, []);
  const belongs = (name: string): boolean => seen.has(name) || (NUMBER.test(name) && belongs(name.replace(NUMBER, '')));
  // a file of bodies alone is there to be looked at
  const dropped = bodies.filter(({ of }) => (of === undefined ? seen.size > 0 : belongs(of)));
  dropped.forEach(({ node }) => node.removeFromParent());
  return dropped.length;
};
