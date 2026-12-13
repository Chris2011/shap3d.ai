// Reading assets/makehuman.s3dh (made by tools/convert.mjs from MakeHuman's CC0 base mesh and macro targets) and
// shaping the base mesh with weighted targets. Pure but for the gunzip: the tests run readHumanData in node.

export interface Target {
  /** vertex numbers */
  indices: Uint16Array;
  /** x, y, z per vertex in metres */
  offsets: Float32Array;
}
export interface HumanData {
  /** x, y, z per vertex – metres, Z up, the figure facing −Y */
  positions: Float32Array;
  /** three vertex numbers per triangle */
  triangles: Uint16Array;
  targets: Map<string, Target>;
}

/** the parts of the file (see tools/convert.mjs for its layout) */
export const readHumanData = (buffer: ArrayBuffer): HumanData => {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'S3DH' || view.getUint32(4, true) !== 1) {
    throw new Error('not a human data file'); // i18n-ignore – programming error
  }
  const [vertexCount, triangleCount, targetCount] = [8, 12, 16].map((at) => view.getUint32(at, true));
  let at = 20;
  const positions = new Float32Array(vertexCount * 3);
  for (let k = 0; k < positions.length; k++, at += 4) {
    positions[k] = view.getFloat32(at, true);
  }
  const triangles = new Uint16Array(triangleCount * 3);
  for (let k = 0; k < triangles.length; k++, at += 2) {
    triangles[k] = view.getUint16(at, true);
  }
  const targets = new Map<string, Target>();
  const decoder = new TextDecoder();
  for (let t = 0; t < targetCount; t++) {
    const length = view.getUint8(at);
    const name = decoder.decode(bytes.subarray(at + 1, at + 1 + length));
    at += 1 + length;
    const count = view.getUint32(at, true);
    const scale = view.getFloat32(at + 4, true);
    at += 8;
    const indices = new Uint16Array(count);
    let index = 0;
    for (let k = 0; k < count; k++, at += 2) {
      index += view.getUint16(at, true);
      indices[k] = index;
    }
    const values = count * 3;
    const offsets = new Float32Array(values);
    for (let k = 0; k < values; k++) {
      // low bytes first, then the high ones
      const raw = bytes[at + k] | (bytes[at + values + k] << 8);
      offsets[k] = (raw > 32767 ? raw - 65536 : raw) * scale;
    }
    at += values * 2;
    targets.set(name, { indices, offsets });
  }
  return { positions, triangles, targets };
};

/** the vertices moved by the targets as far as their weights say, nothing lifted */
export const shapeVertices = (data: HumanData, weights: Record<string, number>) => {
  const positions = data.positions.slice();
  for (const [name, weight] of Object.entries(weights)) {
    const target = data.targets.get(name);
    if (!target) {
      continue;
    }
    const { indices, offsets } = target;
    for (let k = 0; k < indices.length; k++) {
      const vertex = indices[k] * 3;
      positions[vertex] += offsets[k * 3] * weight;
      positions[vertex + 1] += offsets[k * 3 + 1] * weight;
      positions[vertex + 2] += offsets[k * 3 + 2] * weight;
    }
  }
  return positions;
};

/** the lowest point of shaped vertices – where the feet are */
export const lowestOf = (positions: Float32Array) => {
  let lowest = Infinity;
  for (let k = 2; k < positions.length; k += 3) {
    lowest = Math.min(lowest, positions[k]);
  }
  return lowest;
};

/** shaped vertices lifted (or lowered) by `by` along z */
export const lift = (positions: Float32Array, by: number) => {
  for (let k = 2; k < positions.length; k += 3) {
    positions[k] += by;
  }
  return positions;
};

/** the base mesh moved by the targets as far as their weights say – the feet on z = 0 */
export const shapeHuman = (data: HumanData, weights: Record<string, number>) => {
  const positions = shapeVertices(data, weights);
  return lift(positions, -lowestOf(positions));
};

export interface HumanMap {
  /** MakeHuman's number of each body vertex, and of each helper vertex */
  body: Uint16Array;
  helpers: Uint16Array;
  /** u, v per corner of each body triangle */
  uvs: Float32Array;
  /** the tights helper hung on the body: per vertex its MakeHuman number, three body vertices, weights and offset */
  tights: { index: number; corners: [number, number, number]; weights: [number, number, number]; offset: [number, number, number] }[];
}

/** assets/map.s3dh (see tools/convert.mjs) */
export const readHumanMap = (buffer: ArrayBuffer): HumanMap => {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const version = view.getUint32(4, true);
  if (String.fromCharCode(...bytes.subarray(0, 4)) !== 'S3DM' || version < 1 || version > 2) {
    throw new Error('not a human map file'); // i18n-ignore – programming error
  }
  let at = 8;
  const numbers = () => {
    const count = view.getUint32(at, true);
    const list = new Uint16Array(count);
    for (let k = 0; k < count; k++) {
      list[k] = view.getUint16(at + 4 + k * 2, true);
    }
    at += 4 + count * 2;
    return list;
  };
  const body = numbers();
  const helpers = numbers();
  const triangles = view.getUint32(at, true);
  const uvs = new Float32Array(triangles * 6);
  for (let k = 0; k < uvs.length; k++) {
    uvs[k] = view.getFloat32(at + 4 + k * 4, true);
  }
  at += 4 + uvs.length * 4;
  const tights: HumanMap['tights'] = [];
  for (let count = version >= 2 ? view.getUint32(at, true) : 0, k = 0, entry = at + 4; k < count; k++, entry += 32) {
    const floats = [0, 1, 2, 3, 4, 5].map((n) => view.getFloat32(entry + 8 + n * 4, true));
    tights.push({
      index: view.getUint16(entry, true),
      corners: [view.getUint16(entry + 2, true), view.getUint16(entry + 4, true), view.getUint16(entry + 6, true)],
      weights: [floats[0], floats[1], floats[2]],
      offset: [floats[3], floats[4], floats[5]],
    });
  }
  return { body, helpers, uvs, tights };
};

/** the file's bytes unpacked (gzip) – in the browser and in node 18+ */
export const unpack = async (packed: Blob) => new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
