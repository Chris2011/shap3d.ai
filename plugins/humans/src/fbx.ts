// Writes the same skinned figure as glb.ts as a binary FBX 7.4 file: one mesh with its materials and pictures inside, the
// skeleton with its bind pose, the skin, the morph targets as blend shapes and the motion, a key per frame. Centimetres,
// y up, looking along +z – what Unity, Unreal, Maya and Blender take without a setting. Pure – tested in node.
// The layout is the one Blender's developers wrote down (code.blender.org, "FBX binary file format specification").
import { jointOffset, movingTracks, normalsOf, turned, type GlbFigure, type GlbMaterial, type Vec3 } from './glb.ts';

// i18n-ignore-start – names of the file format

// ---- nodes and their bytes
/** a whole number is written as int32, a bigint as int64, { double } as a double, the typed arrays as arrays */
type Value =
  | string
  | number
  | bigint
  | boolean
  | { double: number }
  | Uint8Array
  | Float64Array
  | Float32Array
  | Int32Array
  | BigInt64Array;
interface Node {
  name: string;
  values: Value[];
  /** given (even empty): the node is a block and closes with an empty record */
  children?: Node[];
}
const node = (name: string, values: Value[] = [], children?: Node[]): Node => ({ name, values, children });

const VERSION = 7400;
const EMPTY_RECORD = 13;
const encoder = new TextEncoder();
const letterOf = (value: Float64Array | Float32Array | Int32Array | BigInt64Array) =>
  value instanceof Float64Array ? 'd' : value instanceof Float32Array ? 'f' : value instanceof Int32Array ? 'i' : 'l';

const valueSize = (value: Value): number => {
  if (typeof value === 'string') {
    return 5 + encoder.encode(value).length;
  }
  if (typeof value === 'number') {
    return 5;
  }
  if (typeof value === 'boolean') {
    return 2;
  }
  if (typeof value === 'bigint' || 'double' in value) {
    return 9;
  }
  return (value instanceof Uint8Array ? 5 : 13) + value.byteLength;
};
const valuesSize = ({ values }: Node) => values.reduce<number>((sum, value) => sum + valueSize(value), 0);

/** the nodes as a file: header, records, footer. Arrays are not packed – every reader takes them so */
const fileOf = (nodes: Node[]) => {
  const sizes = new Map<Node, number>();
  const measure = (entry: Node): number => {
    const inside = entry.children ? entry.children.reduce((sum, child) => sum + measure(child), EMPTY_RECORD) : 0;
    const size = 13 + entry.name.length + valuesSize(entry) + inside;
    sizes.set(entry, size);
    return size;
  };
  const body = 27 + nodes.reduce((sum, entry) => sum + measure(entry), 0) + EMPTY_RECORD;
  // the footer: its mark, four zeros, zeros up to the next 16 (at least one), version, 120 zeros, the end mark
  const marked = body + 20;
  const aligned = marked + 16 - (marked % 16);
  const file = new Uint8Array(aligned + 140);
  const view = new DataView(file.buffer);
  let at = 0;
  const bytes = (data: Uint8Array) => {
    file.set(data, at);
    at += data.length;
  };
  const uint = (value: number) => {
    view.setUint32(at, value, true);
    at += 4;
  };
  const write = (value: Value) => {
    const letter = (sign: string) => (file[at++] = sign.charCodeAt(0));
    if (typeof value === 'string') {
      const text = encoder.encode(value);
      letter('S');
      uint(text.length);
      bytes(text);
    } else if (typeof value === 'number') {
      letter('I');
      view.setInt32(at, value, true);
      at += 4;
    } else if (typeof value === 'boolean') {
      letter('C');
      file[at++] = value ? 1 : 0;
    } else if (typeof value === 'bigint') {
      letter('L');
      view.setBigInt64(at, value, true);
      at += 8;
    } else if ('double' in value) {
      letter('D');
      view.setFloat64(at, value.double, true);
      at += 8;
    } else if (value instanceof Uint8Array) {
      letter('R');
      uint(value.length);
      bytes(value);
    } else {
      letter(letterOf(value));
      uint(value.length);
      uint(0); // not packed
      uint(value.byteLength);
      bytes(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
    }
  };
  const record = (entry: Node) => {
    uint(at + sizes.get(entry)!);
    uint(entry.values.length);
    uint(valuesSize(entry));
    file[at++] = entry.name.length;
    bytes(encoder.encode(entry.name));
    entry.values.forEach(write);
    if (entry.children) {
      entry.children.forEach(record);
      at += EMPTY_RECORD;
    }
  };
  bytes(encoder.encode('Kaydara FBX Binary  \0\x1a\0'));
  uint(VERSION);
  nodes.forEach(record);
  at += EMPTY_RECORD;
  bytes(FOOTER);
  at = aligned;
  uint(VERSION);
  at += 120;
  bytes(END);
  return file;
};
// marks every reader expects; the file id and the footer belong to this very creation time
const hex = (text: string) => Uint8Array.from(text.match(/../g)!, (pair) => parseInt(pair, 16));
const CREATED = '1970-01-01 10:00:00:000';
const FILE_ID = hex('28b32aebb624ccc2bfc8b02aa92bfcf1');
const FOOTER = hex('fabcab09d0c8d466b176fb831cf7267e');
const END = hex('f85a8c6adef5d97eece90ce3758f290b');

// ---- properties
const WHOLE = new Set(['int', 'enum', 'bool']);
/** a property: name, type, its second type name, flags and its numbers, written as the type wants them */
const property = (name: string, type: string, second: string, flags: string, ...values: (number | bigint | string)[]) =>
  node('P', [
    name,
    type,
    second,
    flags,
    ...values.map((value): Value => (typeof value === 'number' && !WHOLE.has(type) ? { double: value } : value)),
  ]);
const properties = (...list: Node[]) => node('Properties70', [], list);

/** FBX counts time in these per second */
const TICKS = 46186158000;
const ticks = (seconds: number) => BigInt(Math.round(seconds * TICKS));
const CM = 100;
const inCm = (point: Vec3): Vec3 => {
  const [x, y, z] = turned(point);
  return [x * CM, y * CM, z * CM];
};

/** a quaternion (x, y, z, w) as turns about x, then y, then z, in degrees */
export const eulerOf = ([x, y, z, w]: ArrayLike<number> & Iterable<number>): Vec3 => {
  const sin = 2 * (w * y - z * x);
  const degrees = 180 / Math.PI;
  if (Math.abs(sin) > 0.9999999) {
    // y stands at a right angle: x and z turn about the same line, all of it goes to x
    return [2 * Math.atan2(x, w) * degrees, Math.sign(sin) * 90, 0];
  }
  return [
    Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y)) * degrees,
    Math.asin(sin) * degrees,
    Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z)) * degrees,
  ];
};
/** the same turn written as near as possible to the frame before, so no axis jumps by 180° or 360° between two keys */
const nearest = (turn: Vec3, before: Vec3): Vec3 => {
  const [first, second] = [turn, [turn[0] + 180, 180 - turn[1], turn[2] + 180]].map((angles) => {
    const near = angles.map((angle, k) => angle + 360 * Math.round((before[k] - angle) / 360)) as Vec3;
    return { near, far: near.reduce((sum, angle, k) => sum + Math.abs(angle - before[k]), 0) };
  });
  return first.far <= second.far ? first.near : second.near;
};

const translation = ([x, y, z]: Vec3) => Float64Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1);

export const writeFbx = ({ name, pieces, joints, motion, morphNames = [] }: GlbFigure): Uint8Array<ArrayBuffer> => {
  const objects: Node[] = [];
  const connections: Node[] = [];
  let lastId = 1000n;
  /** an object of the file; returns its id */
  const object = (kind: string, title: string, shortKind: string, type: string, children: Node[]) => {
    lastId += 1n;
    objects.push(node(kind, [lastId, `${title}\0\x01${shortKind}`, type], children));
    return lastId;
  };
  const connect = (child: bigint, parent: bigint, to?: string) =>
    connections.push(node('C', to ? ['OP', child, parent, to] : ['OO', child, parent]));

  // ---- the skeleton: no turn at rest, as in the app
  const bones = joints.map((joint) => {
    const [x, y, z] = jointOffset(joints, joint).map((part) => part * CM);
    const attribute = object('NodeAttribute', joint.name, 'NodeAttribute', 'LimbNode', [node('TypeFlags', ['Skeleton'])]);
    const bone = object('Model', joint.name, 'Model', 'LimbNode', [
      node('Version', [232]),
      properties(property('Lcl Translation', 'Lcl Translation', '', 'A', x, y, z)),
      node('Shading', [true]),
      node('Culling', ['CullingOff']),
    ]);
    connect(attribute, bone);
    return bone;
  });
  joints.forEach(({ parent }, index) => connect(bones[index], parent < 0 ? 0n : bones[parent]));

  // ---- one mesh of all pieces: a skeleton shared by several meshes is doubled by some readers
  const filled = pieces.filter((piece) => piece.faces.length);
  const starts: number[] = [];
  let vertexCount = 0;
  for (const piece of filled) {
    starts.push(vertexCount);
    vertexCount += piece.vertices.length;
  }
  const materials = new Map<string, { index: number; material: GlbMaterial }>();
  const corners: number[] = [];
  const uvs: number[] = [];
  const uvNumbers = new Map<string, number>();
  const uvIndex: number[] = [];
  const faceMaterials: number[] = [];
  const hangsOn = joints.map(() => ({ vertices: [] as number[], weights: [] as number[] }));
  filled.forEach((piece, p) => {
    if (!materials.has(piece.material.name)) {
      materials.set(piece.material.name, { index: materials.size, material: piece.material });
    }
    const { index: material } = materials.get(piece.material.name)!;
    piece.faces.forEach((face, f) => {
      const own = piece.faceUvs[f];
      face.forEach((vertex, k) => {
        // the last corner of a face is written as its complement
        corners.push(k === face.length - 1 ? ~(vertex + starts[p]) : vertex + starts[p]);
        const [u, v] = own ? [own[k * 2], own[k * 2 + 1]] : [0, 0];
        const key = `${u} ${v}`;
        let at = uvNumbers.get(key);
        if (at === undefined) {
          at = uvNumbers.size;
          uvNumbers.set(key, at);
          uvs.push(u, v);
        }
        uvIndex.push(at);
      });
      faceMaterials.push(material);
    });
    piece.vertices.forEach((_, vertex) => {
      const list = piece.weights(vertex);
      // what hangs on no bone goes with the first one
      for (const [joint, weight] of list.length ? list : [[0, 1]]) {
        hangsOn[joint].vertices.push(vertex + starts[p]);
        hangsOn[joint].weights.push(weight);
      }
    });
  });
  const geometry = object('Geometry', name, 'Geometry', 'Mesh', [
    node('GeometryVersion', [124]),
    node('Vertices', [Float64Array.from(filled.flatMap((piece) => piece.vertices.flatMap(inCm)))]),
    node('PolygonVertexIndex', [Int32Array.from(corners)]),
    node(
      'LayerElementNormal',
      [0],
      [
        node('Version', [101]),
        node('Name', ['']),
        node('MappingInformationType', ['ByVertice']),
        node('ReferenceInformationType', ['Direct']),
        node('Normals', [Float64Array.from(filled.flatMap((piece) => normalsOf(piece.vertices, piece.faces).flatMap(turned)))]),
      ],
    ),
    node(
      'LayerElementUV',
      [0],
      [
        node('Version', [101]),
        node('Name', ['UVMap']),
        node('MappingInformationType', ['ByPolygonVertex']),
        node('ReferenceInformationType', ['IndexToDirect']),
        node('UV', [Float64Array.from(uvs)]),
        node('UVIndex', [Int32Array.from(uvIndex)]),
      ],
    ),
    node(
      'LayerElementMaterial',
      [0],
      [
        node('Version', [101]),
        node('Name', ['']),
        node('MappingInformationType', ['ByPolygon']),
        node('ReferenceInformationType', ['IndexToDirect']),
        node('Materials', [Int32Array.from(faceMaterials)]),
      ],
    ),
    node(
      'Layer',
      [0],
      [
        node('Version', [100]),
        ...['LayerElementNormal', 'LayerElementUV', 'LayerElementMaterial'].map((type) =>
          node('LayerElement', [], [node('Type', [type]), node('TypedIndex', [0])]),
        ),
      ],
    ),
  ]);
  const mesh = object('Model', name, 'Model', 'Mesh', [
    node('Version', [232]),
    properties(),
    node('Shading', [true]),
    node('Culling', ['CullingOff']),
  ]);
  connect(mesh, 0n);
  connect(geometry, mesh);

  // ---- materials, their pictures inside the file
  const texture = (url: string | undefined, title: string, material: bigint, slot: string) => {
    const match = /^data:image\/([^;,]+);base64,(.*)$/s.exec(url ?? '');
    if (!match) {
      return false;
    }
    const file = `${title.replace(/[^\p{L}\p{N}_-]+/gu, '_')}.${match[1] === 'jpeg' ? 'jpg' : match[1]}`;
    const video = object('Video', title, 'Video', 'Clip', [
      node('Type', ['Clip']),
      properties(property('Path', 'KString', 'XRefUrl', '', file)),
      node('UseMipMap', [0]),
      node('Filename', [file]),
      node('RelativeFilename', [file]),
      node('Content', [Uint8Array.from(atob(match[2]), (letter) => letter.charCodeAt(0))]),
    ]);
    const picture = object('Texture', title, 'Texture', '', [
      node('Type', ['TextureVideoClip']),
      node('Version', [202]),
      node('TextureName', [`${title}\0\x01Texture`]),
      properties(property('UVSet', 'KString', '', '', 'UVMap'), property('UseMaterial', 'bool', '', '', 1)),
      node('Media', [`${title}\0\x01Video`]),
      node('FileName', [file]),
      node('RelativeFilename', [file]),
    ]);
    connect(video, picture);
    connect(picture, material, slot);
    return true;
  };
  for (const { material } of materials.values()) {
    const [r, g, b] = material.image ? [1, 1, 1] : [1, 3, 5].map((at) => parseInt(material.color.slice(at, at + 2), 16) / 255 || 0);
    const id = object('Material', material.name, 'Material', '', [
      node('Version', [102]),
      node('ShadingModel', ['phong']),
      node('MultiLayer', [0]),
      properties(
        property('DiffuseColor', 'Color', '', 'A', r, g, b),
        property('DiffuseFactor', 'Number', '', 'A', 1),
        property('TransparencyFactor', 'Number', '', 'A', 1 - material.opacity),
        property('Opacity', 'double', 'Number', '', material.opacity),
        property('SpecularColor', 'Color', '', 'A', 0.2, 0.2, 0.2),
        // the shininess readers turn back into this roughness: 100 × (1 − roughness)²
        property('ShininessExponent', 'Number', '', 'A', 100 * (1 - (material.roughness ?? 0.8)) ** 2),
      ),
    ]);
    connect(id, mesh);
    texture(material.image, material.name, id, 'DiffuseColor');
    texture(material.normal, `${material.name} normal`, id, 'NormalMap');
  }

  // ---- the skin: per bone its vertices, where it and the mesh are at rest
  const skin = object('Deformer', name, 'Deformer', 'Skin', [node('Version', [101]), node('Link_DeformAcuracy', [{ double: 50 }])]);
  connect(skin, geometry);
  joints.forEach((joint, index) => {
    const { vertices, weights } = hangsOn[index];
    const [x, y, z] = inCm(joint.head);
    const cluster = object('Deformer', joint.name, 'SubDeformer', 'Cluster', [
      node('Version', [100]),
      node('UserData', ['', '']),
      ...(vertices.length ? [node('Indexes', [Int32Array.from(vertices)]), node('Weights', [Float64Array.from(weights)])] : []),
      node('Transform', [translation([-x, -y, -z])]),
      node('TransformLink', [translation([x, y, z])]),
    ]);
    connect(cluster, skin);
    connect(bones[index], cluster);
  });
  object('Pose', name, 'Pose', 'BindPose', [
    node('Type', ['BindPose']),
    node('Version', [100]),
    node('NbPoseNodes', [joints.length + 1]),
    ...[{ id: mesh, at: [0, 0, 0] as Vec3 }, ...joints.map(({ head }, index) => ({ id: bones[index], at: inCm(head) }))].map(({ id, at }) =>
      node('PoseNode', [], [node('Node', [id]), node('Matrix', [translation(at)])]),
    ),
  ]);

  // ---- the morph targets: only the vertices that move
  if (morphNames.length) {
    const blend = object('Deformer', name, 'Deformer', 'BlendShape', [node('Version', [100])]);
    connect(blend, geometry);
    morphNames.forEach((morph, target) => {
      const moved = filled.flatMap((piece, p) =>
        [...(piece.morphs?.[target] ?? [])].map(([vertex, by]) => ({ vertex: vertex + starts[p], by: inCm(by) })),
      );
      // a shape where nothing moves keeps one point in place – an empty one is dropped by some readers
      const list = moved.length ? moved : [{ vertex: 0, by: [0, 0, 0] as Vec3 }];
      const shape = object('Geometry', morph, 'Geometry', 'Shape', [
        node('Version', [100]),
        node('Indexes', [Int32Array.from(list, ({ vertex }) => vertex)]),
        node('Vertices', [Float64Array.from(list.flatMap(({ by }) => by))]),
        node('Normals', [new Float64Array(list.length * 3)]),
      ]);
      const channel = object('Deformer', morph, 'SubDeformer', 'BlendShapeChannel', [
        node('Version', [100]),
        node('DeformPercent', [{ double: 0 }]),
        node('FullWeights', [Float64Array.of(100)]),
      ]);
      connect(shape, channel);
      connect(channel, blend);
    });
  }

  // ---- the motion: straight lines between the keys of every frame
  const tracks = motion ? movingTracks(joints, motion) : [];
  const stop = tracks.length ? ticks((motion!.frames.length - 1) / motion!.fps) : 0n;
  if (motion && tracks.length) {
    const time = (key: string, value: bigint) => property(key, 'KTime', 'Time', '', value);
    const stack = object('AnimationStack', name, 'AnimStack', '', [
      properties(time('LocalStart', 0n), time('LocalStop', stop), time('ReferenceStart', 0n), time('ReferenceStop', stop)),
    ]);
    const layer = object('AnimationLayer', 'BaseLayer', 'AnimLayer', '', []);
    connect(layer, stack);
    const times = BigInt64Array.from(motion.frames, (_, frame) => ticks(frame / motion.fps));
    for (const { node: joint, path, values } of tracks) {
      const turns = path === 'rotation';
      const keys: Vec3[] = [];
      motion.frames.forEach((_, frame) => {
        keys.push(
          turns
            ? nearest(eulerOf(values.slice(frame * 4, frame * 4 + 4)), keys[frame - 1] ?? [0, 0, 0])
            : (values.slice(frame * 3, frame * 3 + 3).map((part) => part * CM) as Vec3),
        );
      });
      const curves = object('AnimationCurveNode', turns ? 'R' : 'T', 'AnimCurveNode', '', [
        properties(...['d|X', 'd|Y', 'd|Z'].map((axis, k) => property(axis, 'Number', '', 'A', keys[0][k]))),
      ]);
      connect(curves, layer);
      connect(curves, bones[joint], turns ? 'Lcl Rotation' : 'Lcl Translation');
      ['d|X', 'd|Y', 'd|Z'].forEach((axis, k) => {
        const curve = object('AnimationCurve', '', 'AnimCurve', '', [
          node('Default', [{ double: keys[0][k] }]),
          node('KeyVer', [4008]),
          node('KeyTime', [times]),
          node('KeyValueFloat', [Float32Array.from(keys, (key) => key[k])]),
          node('KeyAttrFlags', [Int32Array.of(4)]), // linear, for all keys
          node('KeyAttrDataFloat', [new Float32Array(4)]),
          node('KeyAttrRefCount', [Int32Array.of(keys.length)]),
        ]);
        connect(curve, curves, axis);
      });
    }
  }

  // ---- the file around it
  const counts = new Map<string, number>([['GlobalSettings', 1]]);
  for (const { name: kind } of objects) {
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  const whole = (key: string, value: number) => property(key, 'int', 'Integer', '', value);
  return fileOf([
    node(
      'FBXHeaderExtension',
      [],
      [node('FBXHeaderVersion', [1003]), node('FBXVersion', [VERSION]), node('EncryptionType', [0]), node('Creator', ['Shap3D.ai'])],
    ),
    node('FileId', [FILE_ID]),
    node('CreationTime', [CREATED]),
    node('Creator', ['Shap3D.ai']),
    node(
      'GlobalSettings',
      [],
      [
        node('Version', [1000]),
        properties(
          whole('UpAxis', 1),
          whole('UpAxisSign', 1),
          whole('FrontAxis', 2),
          whole('FrontAxisSign', 1),
          whole('CoordAxis', 0),
          whole('CoordAxisSign', 1),
          whole('OriginalUpAxis', 1),
          whole('OriginalUpAxisSign', 1),
          property('UnitScaleFactor', 'double', 'Number', '', 1),
          property('OriginalUnitScaleFactor', 'double', 'Number', '', 1),
          // 14: the rate stands in CustomFrameRate
          property('TimeMode', 'enum', '', '', 14),
          property('TimeSpanStart', 'KTime', 'Time', '', 0n),
          property('TimeSpanStop', 'KTime', 'Time', '', stop),
          property('CustomFrameRate', 'double', 'Number', '', motion?.fps ?? 24),
        ),
      ],
    ),
    node('Documents', [], [node('Count', [1]), node('Document', [1000n, '', 'Scene'], [properties(), node('RootNode', [0n])])]),
    node('References', [], []),
    node(
      'Definitions',
      [],
      [
        node('Version', [100]),
        node('Count', [objects.length + 1]),
        ...[...counts].map(([kind, count]) => node('ObjectType', [kind], [node('Count', [count])])),
      ],
    ),
    node('Objects', [], objects),
    node('Connections', [], connections),
    node('Takes', [], [node('Current', [tracks.length ? name : ''])]),
  ]);
};
// i18n-ignore-end
