// Writing a three.js scene of the model (z up, metres) as FBX: every group a node with its name and place, its faces one
// mesh with a material per colour or picture. Read back by three.js' loader in scripts/checks/fbx.check.mts.
// shortcut: a component placed many times is written each time, and no cameras of scenes – share the geometry of equal
// definitions when files get too big.
import type * as THREE from 'three';
import { CM, createFbx, eulerOf } from '../../../engine/fbxFile.ts';

type Vec3 = [number, number, number];
const turned = (x: number, y: number, z: number): Vec3 => [x, z, -y];

/** the scene's `root` as a file; `pictureOf` gives a texture as a data URL (PNG or JPEG) */
export const fbxOfScene = (root: THREE.Object3D, pictureOf: (texture: THREE.Texture) => string | undefined) => {
  const fbx = createFbx();
  const materials = new Map<THREE.Material, bigint>();
  const materialOf = (material: THREE.MeshStandardMaterial) => {
    let id = materials.get(material);
    if (id === undefined) {
      id = fbx.material({
        name: material.name,
        color: `#${material.color.getHexString()}`,
        opacity: material.opacity,
        roughness: material.roughness,
        metalness: material.metalness,
        image: material.map ? pictureOf(material.map) : undefined,
      });
      materials.set(material, id);
    }
    return id;
  };

  /** the group's own meshes – one per material – as one, equal points joined */
  const geometryOf = (name: string, meshes: THREE.Mesh[]) => {
    const numbers = new Map<string, number>();
    const vertices: number[] = [];
    const normals: number[] = [];
    const faces: number[][] = [];
    const faceUvs: (number[] | null)[] = [];
    const faceMaterials: number[] = [];
    meshes.forEach(({ geometry }, material) => {
      const { position, normal, uv } = geometry.attributes;
      for (let corner = 0; corner < position.count; corner += 3) {
        const corners = [corner, corner + 1, corner + 2];
        faces.push(
          corners.map((k) => {
            const point = turned(position.getX(k), position.getY(k), position.getZ(k));
            const key = point.join(' ');
            let number = numbers.get(key);
            if (number === undefined) {
              number = numbers.size;
              numbers.set(key, number);
              vertices.push(...point.map((part) => part * CM));
            }
            normals.push(...turned(normal.getX(k), normal.getY(k), normal.getZ(k)));
            return number;
          }),
        );
        faceUvs.push(uv ? corners.flatMap((k) => [uv.getX(k), uv.getY(k)]) : null);
        faceMaterials.push(material);
      }
    });
    return fbx.geometry(name, { vertices, faces, normals, normalsBy: 'corner', faceUvs, faceMaterials });
  };

  const write = (group: THREE.Object3D, parent: bigint) => {
    const meshes = group.children.filter((child): child is THREE.Mesh => (child as THREE.Mesh).isMesh);
    const { position, quaternion, scale } = group;
    const id = fbx.model(group.name, meshes.length ? 'Mesh' : 'Null', {
      at: turned(position.x, position.y, position.z).map((part) => part * CM) as Vec3,
      turn: eulerOf([...turned(quaternion.x, quaternion.y, quaternion.z), quaternion.w]),
      scale: [scale.x, scale.z, scale.y],
    });
    fbx.connect(id, parent);
    if (meshes.length) {
      fbx.connect(geometryOf(group.name, meshes), id);
      // in the order of the faces' material numbers
      for (const mesh of meshes) {
        fbx.connect(materialOf(mesh.material as THREE.MeshStandardMaterial), id);
      }
    }
    for (const child of group.children) {
      if (!(child as THREE.Mesh).isMesh) {
        write(child, id);
      }
    }
  };
  write(root, 0n);
  return fbx.file();
};
