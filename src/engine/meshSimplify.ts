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

/** normals this far apart (of 1) are two: finer ones are a file's rounding */
const NORMAL_STEP = 0.02;
/** with more corners than this for each point nearly every edge is hard (each face shaded flat): none could go then */
const MOST_HARD = 1.3;

export const triangleCount = (geometry: THREE.BufferGeometry) => (geometry.index?.count ?? geometry.getAttribute('position').count) / 3;

/**
 * A geometry's corners as plain floats (quantised files keep them as normalised integers) and its triangles with
 * corners at the same place made one. Seams keep the simplifier from collapsing across them: with `uv` only corners
 * at the same place of the picture become one, so the picture stays whole, with `normal` only those shaded alike, so
 * hard edges do; without, all do, and the triangles use the first corner of each place.
 */
const weld = (geometry: THREE.BufferGeometry, uv?: THREE.BufferAttribute, normal?: THREE.BufferAttribute) => {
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
  /** only corners with the same values stay one */
  const splitBy = (values: Float32Array) => {
    const same = MeshoptSimplifier.generatePositionRemap(values, 3);
    const first = new Map<number, number>();
    for (let vertex = 0; vertex < position.count; vertex++) {
      const key = remap[vertex] * position.count + same[vertex];
      if (!first.has(key)) {
        first.set(key, vertex);
      }
      remap[vertex] = first.get(key)!;
    }
  };
  if (uv) {
    const places = new Float32Array(position.count * 3);
    for (let vertex = 0; vertex < position.count; vertex++) {
      places[vertex * 3] = uv.getX(vertex);
      places[vertex * 3 + 1] = uv.getY(vertex);
    }
    splitBy(places);
  }
  if (normal) {
    const ways = new Float32Array(position.count * 3);
    for (let vertex = 0; vertex < position.count; vertex++) {
      // + 0: −0 would be another value than 0
      ways[vertex * 3] = Math.round(normal.getX(vertex) / NORMAL_STEP) + 0;
      ways[vertex * 3 + 1] = Math.round(normal.getY(vertex) / NORMAL_STEP) + 0;
      ways[vertex * 3 + 2] = Math.round(normal.getZ(vertex) / NORMAL_STEP) + 0;
    }
    splitBy(ways);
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
const simplifyMesh = (points: Float32Array, indices: Uint32Array, target: number, flags: string[]) =>
  new Promise<Uint32Array>((resolve, reject) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./meshSimplifyWorker.ts', import.meta.url), { type: 'module' });
    } catch {
      resolve(MeshoptSimplifier.simplify(indices, points, 3, target, 0.05, flags)[0]);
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
    // both were made for this call: they move, not copied
    worker.postMessage({ points, indices, target, flags }, [points.buffer, indices.buffer]);
  });

/** a mesh's normals if they tell its few hard edges; undefined where it has none or shades each face flat */
const hardEdgeNormals = (geometry: THREE.BufferGeometry, points: number) => {
  const normal = geometry.getAttribute('normal') as THREE.BufferAttribute | undefined;
  return normal && new Set(weld(geometry, undefined, normal).indices).size <= points * MOST_HARD ? normal : undefined;
};

/** the triangles of one material in a mesh */
interface Part {
  start: number;
  count: number;
  materialIndex: number;
  map: THREE.Texture | null;
}

const partsOf = (mesh: THREE.Mesh): Part[] => {
  const materials = [mesh.material].flat() as (THREE.MeshStandardMaterial | undefined)[];
  const all = triangleCount(mesh.geometry) * 3;
  const groups = mesh.geometry.groups.length ? mesh.geometry.groups : [{ start: 0, count: all }];
  return groups.map(({ start, count, materialIndex = 0 }) => ({
    start,
    count: Math.min(count, all - start),
    materialIndex,
    map: materials[materialIndex]?.map ?? null,
  }));
};

/**
 * One part of a mesh, made coarser with only the points it uses: copies of a point that no triangle uses would hold it
 * in its place – in a mesh without an index (STL) all of them –, and all points for each part would take long.
 */
const simplifyPart = async (points: Float32Array, indices: Uint32Array, target: number, flags: string[]) => {
  /** the new number of each point, from 1; 0: not used yet */
  const numbers = new Uint32Array(points.length / 3);
  const used: number[] = [];
  const own = indices.map((vertex) => (numbers[vertex] ||= used.push(vertex)) - 1);
  const places = new Float32Array(used.length * 3);
  used.forEach((vertex, number) => places.set(points.subarray(vertex * 3, vertex * 3 + 3), number * 3));
  return (await simplifyMesh(places, own, target, flags)).map((number) => used[number]);
};

/**
 * Makes the meshes (but small ones) coarser by the same share until all of them together have at most `limit` triangles,
 * the parts of each material on their own. Returns the triangles there were (0: nothing was done).
 */
export const simplifyToLimit = async (meshes: THREE.Mesh[], limit: number) => {
  const parts = new Map(meshes.map((mesh) => [mesh, partsOf(mesh)]));
  const counts = [...parts.values()].flat().map(({ count }) => count / 3);
  const total = counts.reduce((sum, count) => sum + count, 0);
  if (total <= limit) {
    return 0;
  }
  await MeshoptSimplifier.ready;
  // a box has nothing to spare: small parts stay whole as long as they leave room for the others
  const smallTotal = counts.reduce((sum, count) => sum + (count <= SMALL_MESH ? count : 0), 0);
  const kept = smallTotal <= limit / 2 ? smallTotal : 0;
  const stays = ({ count }: Part) => kept > 0 && count / 3 <= SMALL_MESH;
  // a little below the limit: the simplifier may stop a bit above its target
  const share = ((limit - kept) * 0.9) / (total - kept);
  for (const [mesh, own] of parts) {
    if (own.every(stays)) {
      continue;
    }
    const geometry = mesh.geometry;
    const plain = weld(geometry);
    const { points } = plain;
    let normal = hardEdgeNormals(geometry, new Set(plain.indices).size);
    const welded = new Map<THREE.BufferAttribute | undefined, Uint32Array>();
    const weldBy = (uv?: THREE.BufferAttribute) => welded.get(uv) ?? welded.set(uv, weld(geometry, uv, normal).indices).get(uv)!;
    const coarse = new THREE.BufferGeometry();
    const made: Uint32Array[] = [];
    let start = 0;
    for (const part of own) {
      const uv = (part.map && uvAttribute(geometry, part.map)) || undefined;
      const cut = (all: Uint32Array) => all.slice(part.start, part.start + part.count);
      let simplified: Uint32Array = cut(weldBy(uv));
      if (!stays(part)) {
        const target = Math.max(3, Math.floor((part.count / 3) * share) * 3);
        // where two materials meet both sides keep their points, or gaps would open between them
        const flags = own.length > 1 ? [...SIMPLIFY_FLAGS, 'LockBorder'] : SIMPLIFY_FLAGS;
        const coarser = (indices: Uint32Array) => simplifyPart(points, indices, target, flags);
        simplified = await coarser(simplified);
        if (normal && simplified.length > target * 1.1) {
          // hard edges go first: they are told by the angle again
          normal = undefined;
          welded.clear();
          simplified = await coarser(cut(weldBy(uv)));
        }
        if ((part.map || own.length > 1) && simplified.length > target * 1.1) {
          // too many seams to get there: better a picture torn at them, or a gap, than a part of the model missing
          simplified = await simplifyPart(points, cut(plain.indices), target, SIMPLIFY_FLAGS);
          normal = undefined;
        }
      }
      made.push(simplified);
      if (geometry.groups.length) {
        coarse.addGroup(start, simplified.length, part.materialIndex);
      }
      start += simplified.length;
    }
    coarse.setAttribute('position', new THREE.BufferAttribute(points, 3));
    for (const [name, attribute] of Object.entries(geometry.attributes)) {
      // the corners keep their numbers, so pictures, vertex colours and shading stay as they were
      if (name.startsWith('uv') || name === 'color' || (name === 'normal' && normal)) {
        coarse.setAttribute(name, attribute);
      }
    }
    const index = new Uint32Array(start);
    made.reduce((at, indices) => (index.set(indices, at), at + indices.length), 0);
    coarse.setIndex(new THREE.BufferAttribute(index, 1));
    mesh.geometry = coarse;
  }
  return total;
};
