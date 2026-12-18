// Writes a skinned figure as a binary glTF 2.0 file (.glb), as Unity, Unreal, Godot and Blender read it: its meshes with
// materials and pictures, the skeleton, the skin weights and, if there is any, its motion – one key per frame. glTF has
// y up and looks along +z, the app z up and a human along −y: every point and turn goes over. Pure – tested in node.

export type Vec3 = [number, number, number];

export interface GlbMaterial {
  name: string;
  /** "#rrggbb" – not used where a picture lies on */
  color: string;
  opacity: number;
  roughness?: number;
  /** pictures as data URLs */
  image?: string;
  normal?: string;
  /** seen from both sides, cut out where the picture is see-through (clothes, hair cards) */
  cutOut?: boolean;
}

export interface GlbPiece {
  vertices: Vec3[];
  faces: number[][];
  /** per face: u, v of each corner, v upwards */
  faceUvs: (number[] | null)[];
  material: GlbMaterial;
  /** [joint, weight] pairs of a vertex – at most four, summing to 1 */
  weights: (index: number) => [number, number][];
  /** per morph target of the figure: how far vertices move in it, by number (the others stay) */
  morphs?: Map<number, Vec3>[];
}

export interface GlbFigure {
  name: string;
  pieces: GlbPiece[];
  /** parents before their children; `parent` is an index into the list, −1 at the top */
  joints: { name: string; parent: number; head: Vec3 }[];
  /** per frame and joint: its matrix in its parent (column-major, the figure's coordinates, the unit matrix at rest) */
  motion?: { fps: number; frames: ArrayLike<number>[][] };
  /** the names of the morph targets every piece has (ARKit's face shapes …), weights all 0 */
  morphNames?: string[];
}

export const turned = ([x, y, z]: Vec3): Vec3 => [x, z, -y];

/** the turn of a column-major 4 × 4 matrix without scale, as a glTF quaternion (x, y, z, w) */
export const quaternionOf = (m: ArrayLike<number>): [number, number, number, number] => {
  const trace = m[0] + m[5] + m[10];
  let x: number, y: number, z: number, w: number;
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    [x, y, z, w] = [(m[6] - m[9]) / s, (m[8] - m[2]) / s, (m[1] - m[4]) / s, s / 4];
  } else if (m[0] > m[5] && m[0] > m[10]) {
    const s = 2 * Math.sqrt(1 + m[0] - m[5] - m[10]);
    [x, y, z, w] = [s / 4, (m[4] + m[1]) / s, (m[8] + m[2]) / s, (m[6] - m[9]) / s];
  } else if (m[5] > m[10]) {
    const s = 2 * Math.sqrt(1 + m[5] - m[0] - m[10]);
    [x, y, z, w] = [(m[4] + m[1]) / s, s / 4, (m[9] + m[6]) / s, (m[8] - m[2]) / s];
  } else {
    const s = 2 * Math.sqrt(1 + m[10] - m[0] - m[5]);
    [x, y, z, w] = [(m[8] + m[2]) / s, (m[9] + m[6]) / s, s / 4, (m[1] - m[4]) / s];
  }
  const size = Math.hypot(x, y, z, w) || 1;
  return [x / size, z / size, -y / size, w / size];
};

/** "#rrggbb" as linear colour, as glTF keeps it */
const linear = (color: string) =>
  [1, 3, 5].map((at) => {
    const part = parseInt(color.slice(at, at + 2), 16) / 255 || 0;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });

/** smooth normals: each vertex the mean of its faces', larger faces counting more */
export const normalsOf = (vertices: Vec3[], faces: number[][]) => {
  const normals = vertices.map((): Vec3 => [0, 0, 0]);
  for (const face of faces) {
    for (let k = 1; k + 1 < face.length; k++) {
      const [a, b, c] = [vertices[face[0]], vertices[face[k]], vertices[face[k + 1]]];
      const [u, v] = [b, c].map((point) => [point[0] - a[0], point[1] - a[1], point[2] - a[2]]);
      const normal = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const vertex of [face[0], face[k], face[k + 1]]) {
        normal.forEach((part, i) => (normals[vertex][i] += part));
      }
    }
  }
  return normals.map((normal): Vec3 => {
    const size = Math.hypot(...normal);
    return size ? [normal[0] / size, normal[1] / size, normal[2] / size] : [0, 0, 1];
  });
};

/** where a joint stands from its parent at rest, turned to y up */
export const jointOffset = (joints: GlbFigure['joints'], { parent, head }: GlbFigure['joints'][number]): Vec3 => {
  const above = parent >= 0 ? joints[parent].head : [0, 0, 0];
  return turned([head[0] - above[0], head[1] - above[1], head[2] - above[2]]);
};

/** turns (quaternions) and places of the joints per frame, turned to y up – a joint that never leaves its rest has none */
export const movingTracks = (joints: GlbFigure['joints'], motion: NonNullable<GlbFigure['motion']>) =>
  joints
    .flatMap((joint, node) => {
      const above = joint.parent >= 0 ? joints[joint.parent].head : [0, 0, 0];
      const rotations: number[] = [];
      const translations: number[] = [];
      let last = [0, 0, 0, 1];
      for (const frame of motion.frames) {
        const m = frame[node];
        let turn: number[] = quaternionOf(m);
        // the same turn either way round: the one nearer the frame before, or it would spin in between
        if (turn.reduce((sum, part, k) => sum + part * last[k], 0) < 0) {
          turn = turn.map((part) => -part);
        }
        last = turn;
        rotations.push(...turn);
        const [x, y, z] = joint.head;
        const at = [0, 1, 2].map((i) => m[i] * x + m[i + 4] * y + m[i + 8] * z + m[i + 12] - above[i]);
        translations.push(...turned(at as Vec3));
      }
      return [
        { node, path: 'rotation' as const, values: rotations, rest: [0, 0, 0, 1] },
        { node, path: 'translation' as const, values: translations, rest: jointOffset(joints, joint) },
      ];
    })
    .filter(({ values, rest }) => values.some((value, k) => Math.abs(value - rest[k % rest.length]) > 1e-5));

// numbers of the glTF format
const FLOAT = 5126;
const UINT = 5125;
const USHORT = 5123;
const VERTICES = 34962;
const INDICES = 34963;
const WIDTH = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export const writeGlb = ({ name, pieces, joints, motion, morphNames = [] }: GlbFigure): Uint8Array<ArrayBuffer> => {
  const chunks: Uint8Array[] = [];
  let size = 0;
  const bufferViews: object[] = [];
  const accessors: object[] = [];
  const addView = (bytes: Uint8Array, target?: number) => {
    bufferViews.push({ buffer: 0, byteOffset: size, byteLength: bytes.length, ...(target ? { target } : {}) });
    const padded = new Uint8Array(Math.ceil(bytes.length / 4) * 4);
    padded.set(bytes);
    chunks.push(padded);
    size += padded.length;
    return bufferViews.length - 1;
  };
  const add = (type: keyof typeof WIDTH, data: Float32Array | Uint32Array | Uint16Array, target?: number, bounds = false) => {
    const width = WIDTH[type];
    const range: { min?: number[]; max?: number[] } = {};
    if (bounds) {
      const min = Array<number>(width).fill(Infinity);
      const max = Array<number>(width).fill(-Infinity);
      data.forEach((value: number, k: number) => {
        min[k % width] = Math.min(min[k % width], value);
        max[k % width] = Math.max(max[k % width], value);
      });
      Object.assign(range, { min, max });
    }
    accessors.push({
      bufferView: addView(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), target),
      componentType: data instanceof Float32Array ? FLOAT : data instanceof Uint32Array ? UINT : USHORT,
      count: data.length / width,
      type,
      ...range,
    });
    return accessors.length - 1;
  };

  const images: object[] = [];
  const textureOf = (url: string) => {
    const match = /^data:([^;,]+);base64,(.*)$/s.exec(url);
    if (!match) {
      return undefined;
    }
    const bytes = Uint8Array.from(atob(match[2]), (letter) => letter.charCodeAt(0));
    images.push({ bufferView: addView(bytes), mimeType: match[1] });
    return { index: images.length - 1 };
  };
  const materials: object[] = [];
  const materialIndex = new Map<string, number>();
  const materialOf = (material: GlbMaterial) => {
    let index = materialIndex.get(material.name);
    if (index === undefined) {
      const picture = material.image && textureOf(material.image);
      const normalTexture = material.normal && textureOf(material.normal);
      index = materials.length;
      materials.push({
        name: material.name,
        pbrMetallicRoughness: {
          baseColorFactor: [...(picture ? [1, 1, 1] : linear(material.color)), material.opacity],
          ...(picture ? { baseColorTexture: picture } : {}),
          metallicFactor: 0,
          roughnessFactor: material.roughness ?? 0.8,
        },
        ...(normalTexture ? { normalTexture } : {}),
        ...(material.opacity < 1 ? { alphaMode: 'BLEND' } : material.cutOut ? { alphaMode: 'MASK', alphaCutoff: 0.5 } : {}),
        ...(material.cutOut ? { doubleSided: true } : {}),
      });
      materialIndex.set(material.name, index);
    }
    return index;
  };

  const primitives = pieces
    .filter((piece) => piece.faces.length)
    .map((piece) => {
      const normals = normalsOf(piece.vertices, piece.faces);
      // a vertex is written once per texture coordinate it has
      const written = new Map<string, number>();
      const corners: { vertex: number; u: number; v: number }[] = [];
      const indices: number[] = [];
      piece.faces.forEach((face, f) => {
        const uvs = piece.faceUvs[f];
        const own = face.map((vertex, k) => {
          const [u, v] = uvs ? [uvs[k * 2], uvs[k * 2 + 1]] : [0, 0];
          const key = `${vertex} ${u} ${v}`;
          let index = written.get(key);
          if (index === undefined) {
            index = corners.length;
            written.set(key, index);
            corners.push({ vertex, u, v: 1 - v });
          }
          return index;
        });
        for (let k = 1; k + 1 < own.length; k++) {
          indices.push(own[0], own[k], own[k + 1]);
        }
      });
      const jointNumbers = new Uint16Array(corners.length * 4);
      const weights = new Float32Array(corners.length * 4);
      corners.forEach(({ vertex }, k) => {
        const list = piece.weights(vertex);
        // what hangs on no bone goes with the first one
        (list.length ? list : [[0, 1]]).slice(0, 4).forEach(([joint, weight], i) => {
          jointNumbers[k * 4 + i] = joint;
          weights[k * 4 + i] = weight;
        });
      });
      const flat = (points: Vec3[]) => Float32Array.from(corners.flatMap(({ vertex }) => turned(points[vertex])));
      const uvs = piece.faceUvs.some(Boolean) && Float32Array.from(corners.flatMap(({ u, v }) => [u, v]));
      // a morph target names only the corners that move (sparse); one where nothing moves is all zeros
      const targets = morphNames.map((_, target) => {
        const moved = piece.morphs?.[target] ?? new Map<number, Vec3>();
        const at = corners.flatMap(({ vertex }, corner) => (moved.has(vertex) ? [corner] : []));
        const values = at.flatMap((corner) => turned(moved.get(corners[corner].vertex)!));
        const min = [0, 1, 2].map((i) => Math.min(0, ...values.filter((__, k) => k % 3 === i)));
        const max = [0, 1, 2].map((i) => Math.max(0, ...values.filter((__, k) => k % 3 === i)));
        const sparse = at.length && {
          count: at.length,
          indices: { bufferView: addView(new Uint8Array(Uint32Array.from(at).buffer)), componentType: UINT },
          values: { bufferView: addView(new Uint8Array(Float32Array.from(values).buffer)) },
        };
        accessors.push({ componentType: FLOAT, count: corners.length, type: 'VEC3', min, max, ...(sparse ? { sparse } : {}) });
        return { POSITION: accessors.length - 1 };
      });
      return {
        attributes: {
          POSITION: add('VEC3', flat(piece.vertices), VERTICES, true),
          NORMAL: add('VEC3', flat(normals), VERTICES),
          ...(uvs ? { TEXCOORD_0: add('VEC2', uvs, VERTICES) } : {}),
          JOINTS_0: add('VEC4', jointNumbers, VERTICES),
          WEIGHTS_0: add('VEC4', weights, VERTICES),
        },
        indices: add('SCALAR', Uint32Array.from(indices), INDICES),
        material: materialOf(piece.material),
        ...(targets.length ? { targets } : {}),
      };
    });

  // the nodes: the joints first (a joint's number is its node's), then the mesh, then the figure holding both
  const nodes: object[] = joints.map((joint, index) => {
    const children = joints.flatMap(({ parent }, child) => (parent === index ? [child] : []));
    return { name: joint.name, translation: jointOffset(joints, joint), ...(children.length ? { children } : {}) };
  });
  const tops = joints.flatMap(({ parent }, index) => (parent < 0 ? [index] : []));
  nodes.push({ name: `${name} mesh`, mesh: 0, skin: 0 }, { name, children: [...tops, joints.length] }); // i18n-ignore
  const inverse = joints.flatMap(({ head }) => {
    const [x, y, z] = turned(head);
    return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, -z, 1];
  });

  const samplers: object[] = [];
  const channels: object[] = [];
  if (motion?.frames.length) {
    const moving = movingTracks(joints, motion);
    if (moving.length) {
      const times = Float32Array.from(motion.frames, (_, frame) => frame / motion.fps);
      const input = add('SCALAR', times, undefined, true);
      for (const { node, path, values } of moving) {
        channels.push({ sampler: samplers.length, target: { node, path } });
        samplers.push({ input, output: add(path === 'rotation' ? 'VEC4' : 'VEC3', Float32Array.from(values)), interpolation: 'LINEAR' });
      }
    }
  }

  const json = {
    asset: { version: '2.0', generator: 'Shap3D.ai' },
    scene: 0,
    scenes: [{ nodes: [joints.length + 1] }],
    nodes,
    meshes: [{ name, primitives, ...(morphNames.length ? { weights: morphNames.map(() => 0), extras: { targetNames: morphNames } } : {}) }],
    skins: [{ joints: joints.map((_, index) => index), inverseBindMatrices: add('MAT4', Float32Array.from(inverse)), skeleton: tops[0] }],
    materials,
    ...(images.length ? { images, textures: images.map((_, source) => ({ source })) } : {}),
    ...(channels.length ? { animations: [{ name, channels, samplers }] } : {}),
    accessors,
    bufferViews,
    buffers: [{ byteLength: size }],
  };
  // header, the JSON (padded with spaces) and the binary part
  const text = new TextEncoder().encode(JSON.stringify(json));
  const textSize = Math.ceil(text.length / 4) * 4;
  const file = new Uint8Array(28 + textSize + size);
  const view = new DataView(file.buffer);
  [0x46546c67, 2, file.length, textSize, 0x4e4f534a].forEach((value, k) => view.setUint32(k * 4, value, true));
  file.fill(0x20, 20, 20 + textSize);
  file.set(text, 20);
  view.setUint32(20 + textSize, size, true);
  view.setUint32(24 + textSize, 0x004e4942, true);
  let at = 28 + textSize;
  for (const chunk of chunks) {
    file.set(chunk, at);
    at += chunk.length;
  }
  return file;
};
