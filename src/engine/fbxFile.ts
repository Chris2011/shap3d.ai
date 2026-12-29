// The binary FBX 7.4 format: nodes and their bytes, and a document that collects objects – models, meshes, materials with
// their pictures inside – and how they hang together. Centimetres, y up, looking along +z – what Unity, Unreal, Maya and
// Blender take without a setting. Used by the model export (plugins/builtin/imports) and the humans package. Pure.
// The layout is the one Blender's developers wrote down (code.blender.org, "FBX binary file format specification").

type Vec3 = [number, number, number];

// i18n-ignore-start – names of the file format

// ---- nodes and their bytes
/** a whole number is written as int32, a bigint as int64, { double } as a double, the typed arrays as arrays */
export type Value =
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
export interface FbxNode {
  name: string;
  values: Value[];
  /** given (even empty): the node is a block and closes with an empty record */
  children?: FbxNode[];
}
export const node = (name: string, values: Value[] = [], children?: FbxNode[]): FbxNode => ({ name, values, children });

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
const valuesSize = ({ values }: FbxNode) => values.reduce<number>((sum, value) => sum + valueSize(value), 0);

/** the nodes as a file: header, records, footer. Arrays are not packed – every reader takes them so */
const fileOf = (nodes: FbxNode[]) => {
  const sizes = new Map<FbxNode, number>();
  const measure = (entry: FbxNode): number => {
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
  const record = (entry: FbxNode) => {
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
export const property = (name: string, type: string, second: string, flags: string, ...values: (number | bigint | string)[]) =>
  node('P', [
    name,
    type,
    second,
    flags,
    ...values.map((value): Value => (typeof value === 'number' && !WHOLE.has(type) ? { double: value } : value)),
  ]);
export const properties = (...list: FbxNode[]) => node('Properties70', [], list);

/** FBX counts time in these per second */
const TICKS = 46186158000;
export const ticks = (seconds: number) => BigInt(Math.round(seconds * TICKS));
/** the same turn (degrees) written as near as possible to the one before, so no axis jumps by 180° or 360° between two keys */
export const nearestTurn = (turn: Vec3, before: Vec3): Vec3 => {
  const [first, second] = [turn, [turn[0] + 180, 180 - turn[1], turn[2] + 180]].map((angles) => {
    const near = angles.map((angle, k) => angle + 360 * Math.round((before[k] - angle) / 360)) as Vec3;
    return { near, far: near.reduce((sum, angle, k) => sum + Math.abs(angle - before[k]), 0) };
  });
  return first.far <= second.far ? first.near : second.near;
};
/** centimetres per metre */
export const CM = 100;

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

export interface FbxMaterial {
  name: string;
  /** "#rrggbb" – not used where a picture lies on */
  color: string;
  opacity: number;
  roughness?: number;
  metalness?: number;
  /** pictures as data URLs */
  image?: string;
  normal?: string;
  /** grey ones, times `roughness` and `metalness` */
  roughnessImage?: string;
  metalnessImage?: string;
  /** see-through parts of `image` are holes */
  cutOut?: boolean;
  /** how strong it shines by itself, in which colour ("#rrggbb") or picture – the picture takes the colour's place */
  glow?: number;
  glowColor?: string;
  glowImage?: string;
  /** those of the pictures that lie by `faceUvs2` */
  second?: ('normal' | 'roughnessImage' | 'metalnessImage' | 'glowImage')[];
}

export interface FbxMesh {
  /** x, y, z per vertex, in centimetres */
  vertices: ArrayLike<number>;
  /** vertex numbers per face */
  faces: number[][];
  /** x, y, z per vertex, or per corner of the faces */
  normals: ArrayLike<number>;
  normalsBy: 'vertex' | 'corner';
  /** per face u, v of each corner, v upwards; null: none */
  faceUvs: (number[] | null)[];
  /** a second set of them */
  faceUvs2?: (number[] | null)[];
  /** per face red, green, blue (sRGB, 0 … 1) of each corner; null: white. Left out: the mesh has none */
  faceColors?: (number[] | null)[];
  /** per face the number of its material, in the order they are connected to the model; empty: the mesh has none */
  faceMaterials: number[];
}

/** the names of a mesh's sets of texture coordinates, by which its pictures find theirs */
const UV_SETS = ['UVMap', 'UVMap2']; // i18n-ignore – names in the file

export const createFbx = () => {
  const objects: FbxNode[] = [];
  const connections: FbxNode[] = [];
  let lastId = 1000n;
  /** an object of the file; returns its id */
  const object = (kind: string, title: string, shortKind: string, type: string, children: FbxNode[]) => {
    lastId += 1n;
    objects.push(node(kind, [lastId, `${title}\0\x01${shortKind}`, type], children));
    return lastId;
  };
  const connect = (child: bigint, parent: bigint, to?: string) =>
    connections.push(node('C', to ? ['OP', child, parent, to] : ['OO', child, parent]));

  /**
   * a node of the scene – its place in its parent in centimetres, turns in degrees, `attributes` its user properties (3ds
   * Max, Blender custom properties); connect it to its parent, 0n the scene
   */
  const model = (
    title: string,
    type: 'Mesh' | 'LimbNode' | 'Null' | 'Camera' | 'Light',
    place: { at?: Vec3; turn?: Vec3; scale?: Vec3 } = {},
    attributes: Record<string, string> = {},
  ) => {
    const lcl = (name: string, values?: Vec3) => (values ? [property(name, name, '', 'A', ...values)] : []);
    return object('Model', title, 'Model', type, [
      node('Version', [232]),
      properties(
        ...lcl('Lcl Translation', place.at),
        ...lcl('Lcl Rotation', place.turn),
        ...lcl('Lcl Scaling', place.scale),
        // with keys but without a value of its own a node counts as hidden (ufbx)
        property('Visibility', 'Visibility', '', 'A', 1),
        ...Object.entries(attributes).map(([key, value]) => property(key, 'KString', '', 'A+U', value)),
      ),
      node('Shading', [true]),
      node('Culling', ['CullingOff']),
    ]);
  };

  /** a node that is a bone */
  const bone = (title: string, place: Parameters<typeof model>[2], attributes?: Record<string, string>) => {
    const attribute = object('NodeAttribute', title, 'NodeAttribute', 'LimbNode', [node('TypeFlags', ['Skeleton'])]);
    const id = model(title, 'LimbNode', place, attributes);
    connect(attribute, id);
    return id;
  };

  /**
   * a camera: its place (centimetres), its turn (degrees – FBX cameras look along their +x, up their +y) and its field
   * of view from top to bottom; connect it to its parent like a model. `lens` is what its field of view is keyed on
   */
  const camera = (title: string, place: { at: Vec3; turn: Vec3 }, fov: number, ortho = false) => {
    const attribute = object('NodeAttribute', title, 'NodeAttribute', 'Camera', [
      properties(
        // 2: the field of view is the vertical one
        property('ApertureMode', 'enum', '', '', 2),
        property('FieldOfView', 'FieldOfView', '', 'A', fov),
        property('CameraProjectionType', 'enum', '', '', ortho ? 1 : 0),
      ),
      node('TypeFlags', ['Camera']),
      node('GeometryVersion', [124]),
    ]);
    const id = model(title, 'Camera', place);
    connect(attribute, id);
    return { id, lens: attribute };
  };

  /**
   * a lamp: its place (centimetres), its turn (degrees – FBX lights shine along their −y), colour (0 … 1 each), strength
   * (100 is 1) and for a spot its inner and outer cone (degrees from edge to edge), 'sun' for one that
   * shines from afar everywhere alike; connect it to its parent like a model.
   * `lamp` is what its strength, colour and cone are keyed on
   */
  const light = (title: string, place: { at: Vec3; turn: Vec3 }, color: Vec3, intensity: number, reach?: [number, number] | 'sun') => {
    const cone = reach === 'sun' ? undefined : reach;
    const attribute = object('NodeAttribute', title, 'NodeAttribute', 'Light', [
      properties(
        property('LightType', 'enum', '', '', reach === 'sun' ? 1 : cone ? 2 : 0),
        property('Color', 'Color', '', 'A', ...color),
        property('Intensity', 'Number', '', 'A', intensity),
        // 0: the same everywhere, 2: weaker with the square of the distance
        property('DecayType', 'enum', '', '', reach === 'sun' ? 0 : 2),
        ...(cone ? [property('InnerAngle', 'Number', '', 'A', cone[0]), property('OuterAngle', 'Number', '', 'A', cone[1])] : []),
      ),
      node('TypeFlags', ['Light']),
      node('GeometryVersion', [124]),
    ]);
    const id = model(title, 'Light', place);
    connect(attribute, id);
    return { id, lamp: attribute };
  };

  const geometry = (title: string, { vertices, faces, normals, normalsBy, faceUvs, faceUvs2, faceColors, faceMaterials }: FbxMesh) => {
    /** the different values of all corners, and which of them each corner has */
    const indexed = (own: (number[] | null)[], none: number[]) => {
      const values: number[] = [];
      const numbers = new Map<string, number>();
      const index = faces.flatMap((face, f) =>
        face.map((_, k) => {
          const value = own[f]?.slice(k * none.length, (k + 1) * none.length) ?? none;
          const key = value.join(' ');
          let at = numbers.get(key);
          if (at === undefined) {
            at = numbers.size;
            numbers.set(key, at);
            values.push(...value);
          }
          return at;
        }),
      );
      return { values, index };
    };
    const uvSets = [faceUvs, ...(faceUvs2?.some(Boolean) ? [faceUvs2] : [])].map((own) => indexed(own, [0, 0]));
    const colors = faceColors?.some(Boolean) ? indexed(faceColors, [1, 1, 1]) : null;
    const layer = (type: string, name: string, mapping: string, reference: string, data: FbxNode[], number = 0) =>
      node(
        type,
        [number],
        [
          node('Version', [101]),
          node('Name', [name]),
          node('MappingInformationType', [mapping]),
          node('ReferenceInformationType', [reference]),
          ...data,
        ],
      );
    return object('Geometry', title, 'Geometry', 'Mesh', [
      node('GeometryVersion', [124]),
      node('Vertices', [Float64Array.from(vertices)]),
      // the last corner of a face is written as its complement
      node('PolygonVertexIndex', [
        Int32Array.from(faces.flatMap((face) => face.map((vertex, k) => (k === face.length - 1 ? ~vertex : vertex)))),
      ]),
      layer('LayerElementNormal', '', normalsBy === 'vertex' ? 'ByVertice' : 'ByPolygonVertex', 'Direct', [
        node('Normals', [Float64Array.from(normals)]),
      ]),
      ...uvSets.map(({ values, index }, number) =>
        layer(
          'LayerElementUV',
          UV_SETS[number],
          'ByPolygonVertex',
          'IndexToDirect',
          [node('UV', [Float64Array.from(values)]), node('UVIndex', [Int32Array.from(index)])],
          number,
        ),
      ),
      ...(colors
        ? [
            layer(
              'LayerElementColor',
              'Col',
              'ByPolygonVertex',
              'IndexToDirect',
              // with an opacity each
              [
                node('Colors', [Float64Array.from(colors.values.flatMap((part, k) => (k % 3 === 2 ? [part, 1] : [part])))]),
                node('ColorIndex', [Int32Array.from(colors.index)]),
              ],
            ),
          ]
        : []),
      ...(faceMaterials.length
        ? [layer('LayerElementMaterial', '', 'ByPolygon', 'IndexToDirect', [node('Materials', [Int32Array.from(faceMaterials)])])]
        : []),
      node(
        'Layer',
        [0],
        [
          node('Version', [100]),
          ...[
            'LayerElementNormal',
            'LayerElementUV',
            ...(colors ? ['LayerElementColor'] : []),
            ...(faceMaterials.length ? ['LayerElementMaterial'] : []),
          ].map((type) => node('LayerElement', [], [node('Type', [type]), node('TypedIndex', [0])])),
        ],
      ),
      // each further set lies in a layer of its own
      ...uvSets
        .slice(1)
        .map((_, at) =>
          node(
            'Layer',
            [at + 1],
            [node('Version', [100]), node('LayerElement', [], [node('Type', ['LayerElementUV']), node('TypedIndex', [at + 1])])],
          ),
        ),
    ]);
  };

  /** binds a mesh to bones: per bone the vertices it holds with their shares, the mesh as seen from it and its own place (4 × 4 matrices) */
  const skin = (
    title: string,
    geometryId: bigint,
    bones: { id: bigint; name: string; vertices: number[]; weights: number[]; mesh: ArrayLike<number>; place: ArrayLike<number> }[],
  ) => {
    const deformer = object('Deformer', title, 'Deformer', 'Skin', [node('Version', [101]), node('Link_DeformAcuracy', [{ double: 50 }])]);
    connect(deformer, geometryId);
    for (const { id, name, vertices, weights, mesh, place } of bones) {
      const cluster = object('Deformer', name, 'SubDeformer', 'Cluster', [
        node('Version', [100]),
        node('UserData', ['', '']),
        ...(vertices.length ? [node('Indexes', [Int32Array.from(vertices)]), node('Weights', [Float64Array.from(weights)])] : []),
        node('Transform', [Float64Array.from(mesh)]),
        node('TransformLink', [Float64Array.from(place)]),
      ]);
      connect(cluster, deformer);
      connect(id, cluster);
    }
  };
  /** where the models of a figure stand when its skins are bound */
  const bindPose = (title: string, places: { id: bigint; place: ArrayLike<number> }[]) =>
    object('Pose', title, 'Pose', 'BindPose', [
      node('Type', ['BindPose']),
      node('Version', [100]),
      node('NbPoseNodes', [places.length]),
      ...places.map(({ id, place }) => node('PoseNode', [], [node('Node', [id]), node('Matrix', [Float64Array.from(place)])])),
    ]);

  /** the shapes of a mesh: the vertices each moves and how far (centimetres); returns their channels, whose `DeformPercent` keys them */
  const blendShapes = (
    title: string,
    geometryId: bigint,
    shapes: { name: string; strength: number; vertices: number[]; offsets: number[] }[],
  ) => {
    const blend = object('Deformer', title, 'Deformer', 'BlendShape', [node('Version', [100])]);
    connect(blend, geometryId);
    return shapes.map(({ name, strength, vertices, offsets }) => {
      const shape = object('Geometry', name, 'Geometry', 'Shape', [
        node('Version', [100]),
        node('Indexes', [Int32Array.from(vertices)]),
        node('Vertices', [Float64Array.from(offsets)]),
        node('Normals', [new Float64Array(offsets.length)]),
      ]);
      const channel = object('Deformer', name, 'SubDeformer', 'BlendShapeChannel', [
        node('Version', [100]),
        node('DeformPercent', [{ double: strength * 100 }]),
        node('FullWeights', [Float64Array.of(100)]),
        properties(property('DeformPercent', 'Number', '', 'A', strength * 100)),
      ]);
      connect(shape, channel);
      connect(channel, blend);
      return channel;
    });
  };

  /** a motion with a key per frame, straight lines between them unless `stepped`; give `stop` to `file` */
  const animation = (title: string, fps: number, frames: number) => {
    const stop = ticks((frames - 1) / fps);
    const time = (key: string, value: bigint) => property(key, 'KTime', 'Time', '', value);
    const stack = object('AnimationStack', title, 'AnimStack', '', [
      properties(time('LocalStart', 0n), time('LocalStop', stop), time('ReferenceStart', 0n), time('ReferenceStop', stop)),
    ]);
    const layer = object('AnimationLayer', 'BaseLayer', 'AnimLayer', '', []);
    connect(layer, stack);
    const times = BigInt64Array.from({ length: frames }, (_, frame) => ticks(frame / fps));
    /** keys a property of an object: per axis (`X`, `Y`, `Z` or its own name) its values frame by frame */
    const key = (target: bigint, name: string, short: string, axes: Record<string, number[]>, stepped = false) => {
      const curves = object('AnimationCurveNode', short, 'AnimCurveNode', '', [
        properties(...Object.entries(axes).map(([axis, values]) => property(`d|${axis}`, 'Number', '', 'A', values[0]))),
      ]);
      connect(curves, layer);
      connect(curves, target, name);
      for (const [axis, values] of Object.entries(axes)) {
        const curve = object('AnimationCurve', '', 'AnimCurve', '', [
          node('Default', [{ double: values[0] }]),
          node('KeyVer', [4008]),
          node('KeyTime', [times]),
          node('KeyValueFloat', [Float32Array.from(values)]),
          node('KeyAttrFlags', [Int32Array.of(stepped ? 2 : 4)]), // constant or linear, for all keys
          node('KeyAttrDataFloat', [new Float32Array(4)]),
          node('KeyAttrRefCount', [Int32Array.of(values.length)]),
        ]);
        connect(curve, curves, `d|${axis}`);
      }
    };
    return { stop, key };
  };

  const fileNames = new Set<string>();
  const texture = (url: string | undefined, title: string, material: bigint, slot: string, uvSet = 0) => {
    const match = /^data:image\/([^;,]+);base64,(.*)$/s.exec(url ?? '');
    if (!match) {
      return;
    }
    const stem = title.replace(/[^\p{L}\p{N}_-]+/gu, '_');
    const named = (extra: string) => `${stem}${extra}.${match[1] === 'jpeg' ? 'jpg' : match[1]}`;
    // readers find a picture by its file name: no two may share one
    const file = fileNames.has(named('')) ? named(`_${lastId}`) : named('');
    fileNames.add(file);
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
      properties(property('UVSet', 'KString', '', '', UV_SETS[uvSet]), property('UseMaterial', 'bool', '', '', 1)),
      node('Media', [`${title}\0\x01Video`]),
      node('FileName', [file]),
      node('RelativeFilename', [file]),
    ]);
    connect(video, picture);
    connect(picture, material, slot);
    return picture;
  };
  const material = ({
    name,
    color,
    opacity,
    roughness = 0.8,
    metalness = 0,
    image,
    normal,
    roughnessImage,
    metalnessImage,
    cutOut,
    glow = 0,
    glowColor = '#ffffff',
    glowImage,
    second = [],
  }: FbxMaterial) => {
    const setOf = (kind: (typeof second)[number]) => (second.includes(kind) ? 1 : 0);
    const partsOf = (tone: string) => [1, 3, 5].map((at) => parseInt(tone.slice(at, at + 2), 16) / 255 || 0);
    const [r, g, b] = image ? [1, 1, 1] : partsOf(color);
    const [glowR, glowG, glowB] = glow > 0 ? partsOf(glowColor) : [0, 0, 0];
    const id = object('Material', name, 'Material', '', [
      node('Version', [102]),
      node('ShadingModel', ['phong']),
      node('MultiLayer', [0]),
      properties(
        property('DiffuseColor', 'Color', '', 'A', r, g, b),
        property('DiffuseFactor', 'Number', '', 'A', 1),
        property('TransparencyFactor', 'Number', '', 'A', 1 - opacity),
        property('Opacity', 'double', 'Number', '', opacity),
        property('EmissiveColor', 'Color', '', 'A', glowR, glowG, glowB),
        property('EmissiveFactor', 'Number', '', 'A', glow),
        property('SpecularColor', 'Color', '', 'A', 0.2, 0.2, 0.2),
        // Blender turns these two back into roughness and metalness
        property('ShininessExponent', 'Number', '', 'A', 100 * (1 - roughness) ** 2),
        property('ReflectionFactor', 'Number', '', 'A', metalness),
      ),
    ]);
    const picture = texture(image, name, id, 'DiffuseColor');
    if (picture !== undefined && cutOut) {
      connect(picture, id, 'TransparencyFactor');
    }
    if (picture !== undefined && glowImage === image && !setOf('glowImage')) {
      connect(picture, id, 'EmissiveColor');
    } else {
      texture(glowImage, `${name} glow`, id, 'EmissiveColor', setOf('glowImage'));
    }
    texture(normal, `${name} normal`, id, 'NormalMap', setOf('normal'));
    // where Blender writes and reads them
    texture(roughnessImage, `${name} roughness`, id, 'ShininessExponent', setOf('roughnessImage'));
    texture(metalnessImage, `${name} metalness`, id, 'ReflectionFactor', setOf('metalnessImage'));
    return id;
  };

  /** the file; `take` names the motion, `stop` its end in ticks */
  const file = ({ fps = 24, stop = 0n, take = '' } = {}) => {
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
            property('CustomFrameRate', 'double', 'Number', '', fps),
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
      node('Takes', [], [node('Current', [take])]),
    ]);
  };

  return { object, connect, model, bone, camera, light, geometry, skin, bindPose, blendShapes, animation, material, file };
};
// i18n-ignore-end
