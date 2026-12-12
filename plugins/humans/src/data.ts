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

/** the base mesh moved by the targets as far as their weights say – the feet on z = 0 */
export const shapeHuman = (data: HumanData, weights: Record<string, number>) => {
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
  let lowest = Infinity;
  for (let k = 2; k < positions.length; k += 3) {
    lowest = Math.min(lowest, positions[k]);
  }
  for (let k = 2; k < positions.length; k += 3) {
    positions[k] -= lowest;
  }
  return positions;
};

/** the file's bytes unpacked (gzip) – in the browser and in node 18+ */
export const unpack = async (packed: Blob) => new Response(packed.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
