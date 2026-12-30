import * as THREE from 'three';
import { Entities, MESH_POINT_TOLERANCE, SMOOTH_MIN_COS } from '../core/model';
import { fromTriMesh, loopSubdivide, simplify, type TriMesh } from '../core/meshops';
import { buildMesh } from './mesh';
import { packEntities, preparedBuffers, type PreparedMesh } from './preparedMesh';

/** A polygon mesh in typed arrays. */
export interface FlatMesh {
  /** x, y, z per vertex */
  positions: Float64Array;
  /** vertices of each face */
  faceSizes: Int32Array;
  /** the faces' vertex indices, one after another */
  faceIndices: Int32Array;
  /** index into the job's materialNames per face, -1 = no material */
  faceMaterials: Int32Array;
  scale: number;
  smooth: number;
}

/** Imported triangles of one group: x, y, z of 3 corners per triangle, a material per triangle, u, v and maybe a colour per corner. */
export interface TriangleGroup {
  positions: Float64Array;
  materials: Int32Array;
  /** NaN where a triangle shows no picture */
  uvs: Float32Array;
  /** a second set, NaN where a triangle has none */
  uvs2?: Float32Array;
  /** red, green, blue (linear) – NaN where a triangle has one colour */
  colors?: Float32Array;
  /** x, y, z per corner: how the file shades it – NaN where that says nothing of its edges */
  normals?: Float32Array;
  /** bones will bend it: triangles in one plane stay apart, or the points inside would be gone */
  bends?: boolean;
}

/** Slow work on meshes that needs nothing of the app – it runs in a worker. */
export type MeshJob =
  /** polygon meshes → faces */
  | { kind: 'meshes'; meshes: FlatMesh[]; materialNames: string[] }
  /** imported triangles → faces */
  | { kind: 'triangles'; groups: TriangleGroup[]; materialNames: string[] }
  /** more or fewer polygons for a triangle mesh */
  | {
      kind: 'reshape';
      operation: { name: 'subdivide'; round: boolean } | { name: 'simplify'; keep: number };
      positions: Float64Array;
      triangles: Int32Array;
      materials: Int32Array;
      backMaterials: Int32Array;
      materialNames: string[];
    };

const buildFlatMesh = (mesh: FlatMesh, materialNames: string[]) => {
  const verts = new Array<THREE.Vector3>(mesh.positions.length / 3);
  for (let i = 0; i < verts.length; i++) {
    verts[i] = new THREE.Vector3().fromArray(mesh.positions, i * 3);
  }
  const faces = new Array<number[]>(mesh.faceSizes.length);
  const materials = new Array<string | null>(faces.length);
  let cursor = 0;
  for (let i = 0; i < faces.length; i++) {
    faces[i] = Array.from(mesh.faceIndices.subarray(cursor, cursor + mesh.faceSizes[i]));
    cursor += mesh.faceSizes[i];
    materials[i] = materialNames[mesh.faceMaterials[i]] ?? null;
  }
  const entities = new Entities();
  buildMesh(entities, { verts, faces, materials }, { fit: false, yUp: false, scale: mesh.scale, smooth: mesh.smooth });
  return packEntities(entities);
};

/** folds up to this are soft where the file says nothing (°) */
const SOFT_ANGLE = 25;
/** sharper folds stay lines, however smooth the file shades them: many shade a whole box round */
const MAX_SOFT = Math.acos(SMOOTH_MIN_COS);
/** normals this close are the same (rad) – files round them */
const SAME_NORMAL = 0.02;

/** the edges a file shades as soft (true) or hard (false), by its normals at the corners of each face; the others are left open */
const shadedEdges = (entities: Entities, normals: Map<number, Map<number, THREE.Vector3>>) => {
  const shaded = new Map<number, boolean>();
  for (const edge of entities.edges.values()) {
    const faces = entities.facesOfEdge(edge.id);
    const [one, other] = faces.map((face) => normals.get(face.id));
    if (faces.length !== 2 || !one || !other) {
      continue;
    }
    const turn = entities.faceNormal(faces[0]).angleTo(entities.faceNormal(faces[1]));
    const apart = [edge.start, edge.end].map((vertex) => one.get(vertex)!.angleTo(other.get(vertex)!));
    if (apart.every((angle) => angle > Math.max(SAME_NORMAL, turn / 2))) {
      shaded.set(edge.id, false);
    } else if (turn < MAX_SOFT && apart.every((angle) => angle <= SAME_NORMAL)) {
      shaded.set(edge.id, true);
    }
  }
  return shaded;
};

const buildTriangles = ({ positions, materials, uvs, uvs2, colors: tints, normals, bends }: TriangleGroup, materialNames: string[]) => {
  const entities = new Entities();
  // faces keyed by their (unordered) vertex set: the second copy of a double-sided face becomes its back side
  const seen = new Map<string, number>();
  /** the file's normals by face and vertex */
  const cornerNormals = new Map<number, Map<number, THREE.Vector3>>();
  const cornerA = new THREE.Vector3(),
    cornerB = new THREE.Vector3(),
    cornerC = new THREE.Vector3(),
    sideA = new THREE.Vector3(),
    sideB = new THREE.Vector3();
  for (let triangle = 0; triangle < materials.length; triangle++) {
    cornerA.fromArray(positions, triangle * 9);
    cornerB.fromArray(positions, triangle * 9 + 3);
    cornerC.fromArray(positions, triangle * 9 + 6);
    // only a triangle with its corners in a line is none – a fixed least area dropped the small ones of fine
    // meshes, and the holes they left showed as lines
    sideA.subVectors(cornerB, cornerA);
    sideB.subVectors(cornerC, cornerA);
    const longest = Math.max(sideA.lengthSq(), sideB.lengthSq(), cornerC.distanceToSquared(cornerB));
    if (sideA.cross(sideB).lengthSq() <= 1e-20 * longest * longest) {
      continue;
    }
    const ids = [cornerA, cornerB, cornerC].map((corner) => entities.addVertex(corner, MESH_POINT_TOLERANCE));
    if (new Set(ids).size < 3) {
      continue;
    }
    const name = materialNames[materials[triangle]];
    const key = [...ids].sort((left, right) => left - right).join('_');
    const previous = seen.get(key);
    if (previous != null) {
      const existing = entities.faces.get(previous);
      if (existing && name && name !== existing.material) {
        existing.backMaterial = name;
      }
      continue;
    }
    /** the triangle's part of a list with `size` numbers per triangle */
    const partOf = (list: Float32Array | undefined, size: number) =>
      list && !Number.isNaN(list[triangle * size]) ? Array.from(list.subarray(triangle * size, (triangle + 1) * size)) : undefined;
    const own = { uv: partOf(uvs, 6), uv2: partOf(uvs2, 6), colors: partOf(tints, 9) };
    const face = entities.createFaceRaw(ids, [], { material: name, ...own });
    if (face) {
      seen.set(key, face.id);
      if (normals && !Number.isNaN(normals[triangle * 9])) {
        cornerNormals.set(
          face.id,
          new Map(ids.map((id, corner) => [id, new THREE.Vector3().fromArray(normals, triangle * 9 + corner * 3)])),
        );
      }
    }
  }
  // before triangles are joined: the edges that stay keep their numbers
  const shaded = shadedEdges(entities, cornerNormals);
  if (!bends) {
    entities.mergeMeshFaces({ pictures: true });
  }
  entities.softenFlatEdges(entities.edges.keys());
  entities.autoSoften(
    [...entities.edges.keys()].filter((id) => !shaded.has(id)),
    SOFT_ANGLE,
  );
  for (const [id, soft] of shaded) {
    const edge = entities.edges.get(id);
    if (edge && soft) {
      edge.soft = true;
    }
  }
  return packEntities(entities);
};

const reshape = async (job: Extract<MeshJob, { kind: 'reshape' }>) => {
  const positions = new Array<THREE.Vector3>(job.positions.length / 3);
  for (let i = 0; i < positions.length; i++) {
    positions[i] = new THREE.Vector3().fromArray(job.positions, i * 3);
  }
  const triMesh: TriMesh = {
    positions,
    triangles: Array.from(job.triangles),
    materials: Array.from(job.materials, (index) => job.materialNames[index]),
    backMaterials: Array.from(job.backMaterials, (index) => job.materialNames[index]),
  };
  if (job.operation.name === 'subdivide') {
    return [packEntities(fromTriMesh(loopSubdivide(triMesh, job.operation.round), 40, job.operation.round))];
  }
  const simplified = await simplify(triMesh, job.operation.keep);
  return simplified.triangles.length < 3 ? [] : [packEntities(fromTriMesh(simplified))];
};

export const doMeshJob = async (job: MeshJob): Promise<PreparedMesh[]> => {
  switch (job.kind) {
    case 'meshes':
      return job.meshes.map((mesh) => buildFlatMesh(mesh, job.materialNames));
    case 'triangles':
      return job.groups.map((group) => buildTriangles(group, job.materialNames));
    case 'reshape':
      return reshape(job);
  }
};

const jobBuffers = (job: MeshJob): ArrayBuffer[] => {
  const arrays: ArrayBufferView[] =
    job.kind === 'meshes'
      ? job.meshes.flatMap((mesh) => [mesh.positions, mesh.faceSizes, mesh.faceIndices, mesh.faceMaterials])
      : job.kind === 'triangles'
        ? job.groups.flatMap((group) => [
            group.positions,
            group.materials,
            group.uvs,
            ...(group.uvs2 ? [group.uvs2] : []),
            ...(group.colors ? [group.colors] : []),
            ...(group.normals ? [group.normals] : []),
          ])
        : [job.positions, job.triangles, job.materials, job.backMaterials];
  return [...new Set(arrays.map((array) => array.buffer as ArrayBuffer))];
};

export type MeshJobAnswer = { ok: true; meshes: PreparedMesh[] } | { ok: false; error: string };

/** the answer of a job as the worker sends it, and what can move instead of being copied */
export const answerOf = async (job: MeshJob): Promise<{ answer: MeshJobAnswer; transfer: ArrayBuffer[] }> => {
  try {
    const meshes = await doMeshJob(job);
    return { answer: { ok: true, meshes }, transfer: meshes.flatMap(preparedBuffers) };
  } catch (error) {
    return { answer: { ok: false, error: (error as Error)?.message ?? String(error) }, transfer: [] };
  }
};

/** fewer triangles than these per worker cost more to start it than they save */
const WORTH_WORKER = 10_000;
/** each worker needs memory for its share of the model */
const MAX_WORKERS = 4;

/** the numbers of the groups for up to `most` workers: the biggest first, each to the one with the least to do */
export const shareGroups = (sizes: number[], most: number) => {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const count = Math.max(1, Math.min(most, sizes.length, Math.floor(total / WORTH_WORKER)));
  const shares = Array.from({ length: count }, () => ({ load: 0, groups: [] as number[] }));
  for (const [group, size] of [...sizes.entries()].sort((left, right) => right[1] - left[1])) {
    const least = shares.reduce((best, share) => (share.load < best.load ? share : best));
    least.load += size;
    least.groups.push(group);
  }
  return shares.map(({ groups }) => groups);
};

/** Runs a job in workers, the groups of a big import side by side in several; they go away afterwards. */
export const runMeshJob = async (job: MeshJob): Promise<PreparedMesh[]> => {
  if (job.kind !== 'triangles') {
    return runInWorker(job);
  }
  // one core stays free for the app
  const most = Math.min(MAX_WORKERS, (globalThis.navigator?.hardwareConcurrency ?? 2) - 1);
  const shares = shareGroups(
    job.groups.map(({ materials }) => materials.length),
    most,
  );
  const meshes: PreparedMesh[] = [];
  await Promise.all(
    shares.map(async (share) => {
      const made = await runInWorker({ ...job, groups: share.map((group) => job.groups[group]) });
      share.forEach((group, at) => (meshes[group] = made[at]));
    }),
  );
  return meshes;
};

/** Runs a job in a worker of its own. Without workers it happens here. */
const runInWorker = async (job: MeshJob): Promise<PreparedMesh[]> => {
  let worker: Worker;
  try {
    worker = new Worker(new URL('./meshWorker.ts', import.meta.url), { type: 'module' });
  } catch {
    return doMeshJob(job);
  }
  try {
    return await new Promise<PreparedMesh[]>((resolve, reject) => {
      worker.onerror = (event) => reject(new Error(event.message));
      worker.onmessage = ({ data }: MessageEvent<MeshJobAnswer>) => (data.ok ? resolve(data.meshes) : reject(new Error(data.error)));
      worker.postMessage(job, jobBuffers(job));
    });
  } finally {
    worker.terminate();
  }
};
