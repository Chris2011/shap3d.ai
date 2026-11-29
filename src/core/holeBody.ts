// The faces of a drilled hole's body (its mesh: holes.ts) – a closed solid that is taken away from a body.
import * as THREE from 'three';
import { Entities } from './model';
import { holeMesh } from './holes';

/** the hole's closed body around the z axis (the face at z = 0, going down), coplanar pieces joined, the round side soft */
export const holeBody = (profile: [number, number][], segments = 24): Entities => {
  const entities = new Entities();
  const mesh = holeMesh(profile, segments);
  const ids = mesh.points.map(([x, y, z]) => entities.addVertex(new THREE.Vector3(x, y, z)));
  for (const face of mesh.faces) {
    entities.createFaceRaw(face.map((index) => ids[index]));
  }
  entities.mergeCoplanar([...entities.edges.keys()]);
  entities.autoSoften([...entities.edges.keys()], 20);
  return entities;
};
