// Writing a three.js scene of the model (z up, metres) as FBX: every group a node with its name, place and attributes, its faces one
// mesh with a material per colour or picture. Read back by three.js' loader in scripts/checks/fbx.check.mts.
// Scenes become cameras. Groups with the same geometries (a component placed many times) share one mesh in the file.
import * as THREE from 'three';
import { CM, createFbx, eulerOf } from '../../../engine/fbxFile.ts';
import type { CameraState } from '../../../core/document.ts';

type Vec3 = [number, number, number];
const turned = (x: number, y: number, z: number): Vec3 => [x, z, -y];
/** an FBX camera looks along its +x, a three.js one along its −z: a quarter turn about y between them */
const FBX_CAMERA = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

/** the scene's `root` as a file; `pictureOf` gives a texture as a data URL (PNG or JPEG); `cameras` (z up, metres) become cameras; `polygonsOf` gives a geometry's faces as corner numbers – without it they are its triangles */
export const fbxOfScene = (
  root: THREE.Object3D,
  pictureOf: (texture: THREE.Texture) => string | undefined,
  cameras: (CameraState & { name: string })[] = [],
  polygonsOf: (geometry: THREE.BufferGeometry) => number[][] | undefined = () => undefined,
) => {
  const fbx = createFbx();
  for (const { name, position, target, fov, ortho } of cameras) {
    const eye = new THREE.Vector3(...turned(position[0], position[1], position[2])).multiplyScalar(CM);
    const look = new THREE.Vector3(...turned(target[0], target[1], target[2])).multiplyScalar(CM);
    // up is y – straight down or up a view needs another one
    const up = Math.abs(look.clone().sub(eye).normalize().y) > 0.999 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    const turn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, look, up)).multiply(FBX_CAMERA);
    fbx.connect(fbx.camera(name, { at: eye.toArray(), turn: eulerOf([turn.x, turn.y, turn.z, turn.w]) }, fov, ortho), 0n);
  }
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
      const triangles = () => Array.from({ length: position.count / 3 }, (_, at) => [at * 3, at * 3 + 1, at * 3 + 2]);
      for (const corners of polygonsOf(geometry) ?? triangles()) {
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

  const geometries = new Map<string, bigint>();
  const write = (group: THREE.Object3D, parent: bigint) => {
    const meshes = group.children.filter((child): child is THREE.Mesh => (child as THREE.Mesh).isMesh);
    const { position, quaternion, scale } = group;
    const place = {
      at: turned(position.x, position.y, position.z).map((part) => part * CM) as Vec3,
      turn: eulerOf([...turned(quaternion.x, quaternion.y, quaternion.z), quaternion.w]),
      scale: [scale.x, scale.z, scale.y] as Vec3,
    };
    const id = fbx.model(group.name, meshes.length ? 'Mesh' : 'Null', place, group.userData as Record<string, string>);
    fbx.connect(id, parent);
    if (meshes.length) {
      const key = meshes.map(({ geometry }) => geometry.uuid).join();
      const geometry = geometries.get(key) ?? geometryOf(group.name, meshes);
      geometries.set(key, geometry);
      fbx.connect(geometry, id);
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
