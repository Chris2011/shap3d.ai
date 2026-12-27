import * as THREE from 'three';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** the texture coordinates a map uses: a geometry may have several sets */
export const uvAttribute = (geometry: THREE.BufferGeometry, map: THREE.Texture) =>
  geometry.getAttribute(map.channel ? `uv${map.channel}` : 'uv') as THREE.BufferAttribute | undefined;

/** where a map's own move, turn and repeat put texture coordinates; a loader may have set the matrix itself */
export const uvMatrix = (map: THREE.Texture) => {
  if (map.matrixAutoUpdate) {
    map.updateMatrix();
  }
  return map.matrix;
};

/**
 * Meshes too fine to import (a scan, a generated model of millions of triangles) are made coarser as a whole with
 * meshoptimizer – the whole shape comes in with less detail, instead of only the part up to the limit.
 */

/** even triangles: slivers lean away from the surface and showed as hard edges scattered over curved parts */
const SIMPLIFY_FLAGS = ['Regularize'];

/** up to this many triangles a mesh is small */
const SMALL_MESH = 200;

export const triangleCount = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;

/**
 * A geometry's corners as plain floats (quantised files keep them as normalised integers) and its triangles with
 * corners at the same place made one. Seams keep the simplifier from collapsing across them: with `uv` only corners
 * at the same place of the picture become one, so the picture stays whole; without, all do, and the triangles use the
 * first corner of each place.
 */
const weld = (geometry: THREE.BufferGeometry, uv?: THREE.BufferAttribute) => {
  const position = geometry.getAttribute('position');
  const points = new Float32Array(position.count * 3);
  for (let vertex = 0; vertex < position.count; vertex++) {
    points[vertex * 3] = position.getX(vertex);
    points[vertex * 3 + 1] = position.getY(vertex);
    points[vertex * 3 + 2] = position.getZ(vertex);
  }
  // points a millionth of the size apart are one: seams that are a rounding apart would come open as cracks
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  const step = Math.max(size.x, size.y, size.z) * 1e-6 || 1;
  const remap = MeshoptSimplifier.generatePositionRemap(
    points.map((value) => Math.round(value / step) * step),
    3,
  );
  if (uv) {
    const places = new Float32Array(position.count * 3);
    for (let vertex = 0; vertex < position.count; vertex++) {
      places[vertex * 3] = uv.getX(vertex);
      places[vertex * 3 + 1] = uv.getY(vertex);
    }
    const samePlace = MeshoptSimplifier.generatePositionRemap(places, 3);
    const first = new Map<number, number>();
    for (let vertex = 0; vertex < position.count; vertex++) {
      const key = remap[vertex] * position.count + samePlace[vertex];
      if (!first.has(key)) {
        first.set(key, vertex);
      }
      remap[vertex] = first.get(key)!;
    }
  }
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
      resolve(MeshoptSimplifier.simplify(indices, points, 3, target, 0.05, SIMPLIFY_FLAGS)[0]);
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
    worker.postMessage({ points, indices, target, flags: SIMPLIFY_FLAGS }, [indices.buffer]);
  });

/**
 * Makes the meshes (but small ones) coarser by the same share until all of them together have at most `limit` triangles. Meshes with
 * several materials in one geometry are left as they are. Returns the triangles there were (0: nothing was done).
 */
export const simplifyToLimit = async (meshes: THREE.Mesh[], limit: number) => {
  const total = meshes.reduce((sum, mesh) => sum + triangleCount(mesh.geometry), 0);
  if (total <= limit) {
    return 0;
  }
  await MeshoptSimplifier.ready;
  // a box has nothing to spare: small meshes stay whole as long as they leave room for the others
  const small = meshes.filter((mesh) => triangleCount(mesh.geometry) <= SMALL_MESH);
  const smallTotal = small.reduce((sum, mesh) => sum + triangleCount(mesh.geometry), 0);
  const kept = smallTotal <= limit / 2 ? smallTotal : 0;
  // a little below the limit: the simplifier may stop a bit above its target
  const share = ((limit - kept) * 0.9) / (total - kept);
  for (const mesh of kept ? meshes.filter(({ geometry }) => triangleCount(geometry) > SMALL_MESH) : meshes) {
    const geometry = mesh.geometry;
    // shortcut: a geometry with several materials keeps its detail – simplify each group on its own when such files show up
    if (geometry.groups.length > 1) {
      continue;
    }
    const map = (mesh.material as THREE.MeshStandardMaterial).map;
    const { points, indices } = weld(geometry, (map && uvAttribute(geometry, map)) || undefined);
    const target = Math.max(3, Math.floor((indices.length / 3) * share) * 3);
    let simplified = await simplifyMesh(points, indices, target);
    if (map && simplified.length > target * 1.1) {
      // too many seams to get there: better a picture torn at them than a part of the model missing
      simplified = await simplifyMesh(points, weld(geometry).indices, target);
    }
    const coarse = new THREE.BufferGeometry();
    coarse.setAttribute('position', new THREE.BufferAttribute(points, 3));
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      // the corners keep their numbers, so pictures and vertex colours stay as they were
      if (name.startsWith('uv') || name === 'color') {
        coarse.setAttribute(name, attribute);
      }
    }
    coarse.setIndex(new THREE.BufferAttribute(simplified, 1));
    mesh.geometry = coarse;
  }
  return total;
};
