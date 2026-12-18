// Writes the same skinned figure as glb.ts as a binary FBX file: one mesh with its materials and pictures inside, the
// skeleton with its bind pose, the skin, the morph targets as blend shapes and the motion, a key per frame. The format
// itself is the app's (src/engine/fbxFile.ts). Pure – tested in node.
import { CM, createFbx, eulerOf, node, properties, property, ticks } from '../../../src/engine/fbxFile.ts';
import { jointOffset, movingTracks, normalsOf, turned, type GlbFigure, type GlbMaterial, type Vec3 } from './glb.ts';

// i18n-ignore-start – names of the file format
const inCm = (point: Vec3): Vec3 => {
  const [x, y, z] = turned(point);
  return [x * CM, y * CM, z * CM];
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
  const { object, connect, model, geometry: meshOf, material: materialOf, file } = createFbx();

  // ---- the skeleton: no turn at rest, as in the app
  const bones = joints.map((joint) => {
    const [x, y, z] = jointOffset(joints, joint).map((part) => part * CM);
    const attribute = object('NodeAttribute', joint.name, 'NodeAttribute', 'LimbNode', [node('TypeFlags', ['Skeleton'])]);
    const bone = model(joint.name, 'LimbNode', { at: [x, y, z] });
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
  const faceMaterials: number[] = [];
  const hangsOn = joints.map(() => ({ vertices: [] as number[], weights: [] as number[] }));
  filled.forEach((piece, p) => {
    if (!materials.has(piece.material.name)) {
      materials.set(piece.material.name, { index: materials.size, material: piece.material });
    }
    const { index: material } = materials.get(piece.material.name)!;
    for (const _ of piece.faces) {
      faceMaterials.push(material);
    }
    piece.vertices.forEach((_, vertex) => {
      const list = piece.weights(vertex);
      // what hangs on no bone goes with the first one
      for (const [joint, weight] of list.length ? list : [[0, 1]]) {
        hangsOn[joint].vertices.push(vertex + starts[p]);
        hangsOn[joint].weights.push(weight);
      }
    });
  });
  const geometry = meshOf(name, {
    vertices: filled.flatMap((piece) => piece.vertices.flatMap(inCm)),
    faces: filled.flatMap((piece, p) => piece.faces.map((face) => face.map((vertex) => vertex + starts[p]))),
    normals: filled.flatMap((piece) => normalsOf(piece.vertices, piece.faces).flatMap(turned)),
    normalsBy: 'vertex',
    faceUvs: filled.flatMap((piece) => piece.faceUvs),
    faceMaterials,
  });
  const mesh = model(name, 'Mesh');
  connect(mesh, 0n);
  connect(geometry, mesh);
  for (const { material } of materials.values()) {
    connect(materialOf(material), mesh);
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

  return file({ fps: motion?.fps, stop, take: tracks.length ? name : '' });
};
// i18n-ignore-end
