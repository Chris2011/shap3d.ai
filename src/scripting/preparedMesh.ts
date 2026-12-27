import * as THREE from 'three';
import type { Entities } from '../core/model';

/**
 * A mesh already turned into faces and edges (merged, softened), in typed arrays. It is built off the
 * main thread – merging coplanar faces is the slow part – and only has to be put into a model afterwards.
 */
export interface PreparedMesh {
  prepared: true;
  /** x, y, z per vertex */
  positions: Float64Array;
  /** first vertex, second vertex, 1 when soft – per edge */
  edges: Int32Array;
  /** per face: count of its loops, then per loop its size and vertices; the first loop is the outline */
  loops: Int32Array;
  faceCount: number;
  materialNames: string[];
  /** index into materialNames per face, -1 = no material */
  faceMaterials: Int32Array;
  /** the same for the backs */
  backMaterials: Int32Array;
  /** texture coordinates, u and v per corner in the order of `loops`, NaN for faces without – missing when none has any */
  uvs?: Float32Array;
  /** a second set of them */
  uvs2?: Float32Array;
  /** the same for colours, red, green and blue per corner */
  colors?: Float32Array;
}

export const isPreparedMesh = (mesh: unknown): mesh is PreparedMesh => (mesh as PreparedMesh | undefined)?.prepared === true;

/** the buffers of a prepared mesh – they move between threads instead of being copied */
export const preparedBuffers = (mesh: PreparedMesh): ArrayBuffer[] =>
  [
    mesh.positions,
    mesh.edges,
    mesh.loops,
    mesh.faceMaterials,
    mesh.backMaterials,
    ...(mesh.uvs ? [mesh.uvs] : []),
    ...(mesh.uvs2 ? [mesh.uvs2] : []),
    ...(mesh.colors ? [mesh.colors] : []),
  ].map((array) => array.buffer as ArrayBuffer);

export const packEntities = (entities: Entities): PreparedMesh => {
  const vertexIndex = new Map<number, number>();
  const positions = new Float64Array(entities.vertices.size * 3);
  for (const vertex of entities.vertices.values()) {
    const index = vertexIndex.size;
    vertexIndex.set(vertex.id, index);
    vertex.position.toArray(positions, index * 3);
  }
  const edges = new Int32Array(entities.edges.size * 3);
  let edgeNumber = 0;
  for (const edge of entities.edges.values()) {
    edges[edgeNumber++] = vertexIndex.get(edge.start)!;
    edges[edgeNumber++] = vertexIndex.get(edge.end)!;
    edges[edgeNumber++] = edge.soft ? 1 : 0;
  }
  const loops: number[] = [];
  const uvs: number[] = [];
  let hasUvs = false;
  /** corners so far, and the second coordinates and the colours of the faces that have some, by their first corner */
  let corners = 0;
  const second: [number, number[]][] = [];
  const colored: [number, number[]][] = [];
  const materialNames: string[] = [];
  const materialIndex = new Map<string, number>();
  const faceMaterials = new Int32Array(entities.faces.size);
  const backMaterials = new Int32Array(entities.faces.size);
  const indexOfMaterial = (name: string | undefined) => {
    if (!name) {
      return -1;
    }
    let index = materialIndex.get(name);
    if (index === undefined) {
      index = materialNames.length;
      materialIndex.set(name, index);
      materialNames.push(name);
    }
    return index;
  };
  let faceNumber = 0;
  for (const face of entities.faces.values()) {
    loops.push(1 + face.holes.length);
    const firstUv = uvs.length;
    for (const loop of [face.outer, ...face.holes]) {
      loops.push(loop.length);
      for (const vertex of loop) {
        loops.push(vertexIndex.get(vertex)!);
        uvs.push(face.uv?.[uvs.length - firstUv] ?? NaN, face.uv?.[uvs.length - firstUv + 1] ?? NaN);
      }
    }
    hasUvs ||= !!face.uv;
    if (face.uv2) {
      second.push([corners, face.uv2]);
    }
    if (face.colors) {
      colored.push([corners, face.colors]);
    }
    corners = uvs.length / 2;
    backMaterials[faceNumber] = indexOfMaterial(face.backMaterial);
    faceMaterials[faceNumber++] = indexOfMaterial(face.material);
  }
  const listOf = (parts: [number, number[]][], size: number) => {
    const list = parts.length ? new Float32Array(corners * size).fill(NaN) : undefined;
    parts.forEach(([first, values]) => list!.set(values, first * size));
    return list;
  };
  const uvs2 = listOf(second, 2);
  const colors = listOf(colored, 3);
  return {
    prepared: true,
    positions,
    edges,
    loops: Int32Array.from(loops),
    faceCount: entities.faces.size,
    materialNames,
    faceMaterials,
    backMaterials,
    ...(hasUvs && { uvs: Float32Array.from(uvs) }),
    ...(uvs2 && { uvs2 }),
    ...(colors && { colors }),
  };
};

/** Puts a prepared mesh into `entities`; returns the number of faces. */
export const unpackInto = (entities: Entities, mesh: PreparedMesh): number => {
  // into a new group nothing can touch – otherwise shared points have to meet
  const addPoint = entities.vertices.size ? entities.addVertex.bind(entities) : entities.rawVertex.bind(entities);
  const point = new THREE.Vector3();
  const vertexIds = new Int32Array(mesh.positions.length / 3);
  for (let i = 0; i < vertexIds.length; i++) {
    vertexIds[i] = addPoint(point.fromArray(mesh.positions, i * 3));
  }
  for (let i = 0; i < mesh.edges.length; i += 3) {
    entities.createEdgeRaw(vertexIds[mesh.edges[i]], vertexIds[mesh.edges[i + 1]], mesh.edges[i + 2] ? { soft: true } : {});
  }
  /** a face's part of a list per corner; undefined: it has none */
  const partOf = (list: Float32Array | undefined, size: number, from: number, to: number) =>
    list && !Number.isNaN(list[from * size]) ? Array.from(list.subarray(from * size, to * size)) : undefined;
  let made = 0;
  let cursor = 0;
  let corner = 0;
  for (let faceNumber = 0; faceNumber < mesh.faceCount; faceNumber++) {
    const loopCount = mesh.loops[cursor++];
    const loops: number[][] = [];
    const firstCorner = corner;
    for (let loopNumber = 0; loopNumber < loopCount; loopNumber++) {
      const size = mesh.loops[cursor++];
      const loop = new Array<number>(size);
      for (let i = 0; i < size; i++) {
        loop[i] = vertexIds[mesh.loops[cursor++]];
      }
      loops.push(loop);
      corner += size;
    }
    const uv = partOf(mesh.uvs, 2, firstCorner, corner);
    const uv2 = partOf(mesh.uvs2, 2, firstCorner, corner);
    const colors = partOf(mesh.colors, 3, firstCorner, corner);
    const material = mesh.materialNames[mesh.faceMaterials[faceNumber]];
    const backMaterial = mesh.materialNames[mesh.backMaterials[faceNumber]];
    const props = {
      ...(material && { material }),
      ...(backMaterial && { backMaterial }),
      ...(uv && { uv }),
      ...(uv2 && { uv2 }),
      ...(colors && { colors }),
    };
    if (entities.createFaceRaw(loops[0], loops.slice(1), props)) {
      made++;
    }
  }
  return made;
};
