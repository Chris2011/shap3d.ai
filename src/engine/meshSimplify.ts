import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/**
 * Meshes too fine to import (a scan, a generated model of millions of triangles) are made coarser as a whole with
 * meshoptimizer – the whole shape comes in with less detail, instead of only the part up to the limit.
 */

const triangleCount = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;

/**
 * A geometry's corners as plain floats (quantised files keep them as normalised integers) and its triangles with
 * corners at the same place made one – they differ in UV or normal only, and seams would keep the simplifier from
 * collapsing across them. Each corner keeps its UV; the triangles use the first corner of each place.
 */
const weld = (geometry: THREE.BufferGeometry) => {
  const position = geometry.getAttribute('position');
  const points = new Float32Array(position.count * 3);
  for (let vertex = 0; vertex < position.count; vertex++) {
    points[vertex * 3] = position.getX(vertex);
    points[vertex * 3 + 1] = position.getY(vertex);
    points[vertex * 3 + 2] = position.getZ(vertex);
  }
  const remap = MeshoptSimplifier.generatePositionRemap(points, 3);
  const index = geometry.getIndex();
  const corners = index ? index.count : position.count;
  const indices = new Uint32Array(corners);
  for (let corner = 0; corner < corners; corner++) {
    indices[corner] = remap[index ? index.getX(corner) : corner];
  }
  return { points, indices };
};

/** one mesh simplified in a worker – on the main thread where workers cannot start */
const simplifyMesh = (points: Float32Array, indices: Uint32Array, target: number) =>
  new Promise<Uint32Array>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./meshSimplifyWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(MeshoptSimplifier.simplify(indices, points, 3, target, 0.05, [])[0]);
      return;
    }
    worker.onmessage = (event: MessageEvent<Uint32Array>) => {
      worker.terminate();
      resolve(event.data);
    };
    worker.onerror = (event) => {
      worker.terminate();
      reject(new Error(event.message));
    };
    // the points stay here: the new geometry uses them
    worker.postMessage({ points, indices, target }, [indices.buffer]);
  });

/**
 * Makes the meshes coarser by the same share until all of them together have at most `limit` triangles. Meshes with
 * several materials in one geometry are left as they are. Returns the triangles there were (0: nothing was done).
 */
export const simplifyToLimit = async (meshes: THREE.Mesh[], limit: number) => {
  const total = meshes.reduce((sum, mesh) => sum + triangleCount(mesh.geometry), 0);
  if (total <= limit) {
    return 0;
  }
  await MeshoptSimplifier.ready;
  // a little below the limit: the simplifier may stop a bit above its target
  const share = (limit * 0.9) / total;
  for (const mesh of meshes) {
    const geometry = mesh.geometry;
    // shortcut: a geometry with several materials keeps its detail – simplify each group on its own when such files show up
    if (geometry.groups.length > 1) {
      continue;
    }
    const { points, indices } = weld(geometry);
    const target = Math.max(3, Math.floor((indices.length / 3) * share) * 3);
    const simplified = await simplifyMesh(points, indices, target);
    const coarse = new THREE.BufferGeometry();
    coarse.setAttribute('position', new THREE.BufferAttribute(points, 3));
    const uv = geometry.getAttribute('uv');
    if (uv) {
      coarse.setAttribute('uv', uv);
    }
    coarse.setIndex(new THREE.BufferAttribute(simplified, 1));
    mesh.geometry = coarse;
  }
  return total;
};
