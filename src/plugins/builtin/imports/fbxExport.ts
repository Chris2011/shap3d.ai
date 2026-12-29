// Writing a three.js scene of the model (z up, metres) as FBX: every group a node with its name, place and attributes, its faces one
// mesh with a material per colour or picture. Read back by three.js' loader in scripts/checks/fbx.check.mts.
// Scenes become cameras. A figure's bones, weights and shapes come along, and what moves gets a key per frame. Groups with the same geometries (a component placed many times) share one mesh in the file.
import * as THREE from 'three';
import { CM, createFbx, eulerOf, nearestTurn } from '../../../engine/fbxFile.ts';
import type { Instance } from '../../../core/model.ts';
import { cameraStand, lightStand, looksOver, nearestCopy, sunStand, type ExportMotion } from '../../../engine/exportMotion.ts';
import { matrixParts } from '../../../engine/matrixParts.ts';
import type { DisplayLook } from '../../../engine/viewer.ts';
import type { CameraState } from '../../../core/document.ts';

type Vec3 = [number, number, number];
const turned = (x: number, y: number, z: number): Vec3 => [x, z, -y];
const TO_Y_UP = new THREE.Matrix4().makeRotationX(-Math.PI / 2);
const TO_Z_UP = TO_Y_UP.clone().invert();
/** a matrix of the model (z up, metres) in the file's axes and unit */
const inFile = (matrix: THREE.Matrix4) => {
  const made = TO_Y_UP.clone().multiply(matrix).multiply(TO_Z_UP);
  return made.setPosition(new THREE.Vector3().setFromMatrixPosition(made).multiplyScalar(CM));
};
/** a group's place in its parent as the file has it */
const placeOf = (matrix: THREE.Matrix4, flat?: THREE.Quaternion) => {
  const { place, turn: quaternion, scale } = matrixParts(matrix, flat);
  return {
    quaternion,
    at: turned(place.x, place.y, place.z).map((part) => part * CM) as Vec3,
    turn: eulerOf([...turned(quaternion.x, quaternion.y, quaternion.z), quaternion.w]),
    scale: [scale.x, scale.z, scale.y] as Vec3,
  };
};
type Place = Omit<ReturnType<typeof placeOf>, 'quaternion'>;
const moveBy = ([x, y, z]: Vec3, sign: 1 | -1) => new THREE.Matrix4().makeTranslation(x * sign, y * sign, z * sign);
const ORIGIN: Vec3 = [0, 0, 0];
/** a channel nearer than this to its rest in every frame gets no keys: centimetres, degrees, share */
const STILL = 1e-4;

/** a group written as a node of the file; `world` is where the node stands in the model (a bone's at its joint) */
interface Written {
  group: THREE.Object3D;
  id: bigint;
  world: THREE.Matrix4;
}

/** an FBX spot shines along its −y */
const FBX_LIGHT = new THREE.Vector3(0, -1, 0);
/** a CSS colour as FBX has it, 0 … 1 each */
const partsOf = (css: string): Vec3 => {
  const hex = new THREE.Color(css).getHex();
  return [(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255];
};
/** an FBX camera looks along its +x, a three.js one along its −z: a quarter turn about y between them */
const FBX_CAMERA = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);

/** the scene's `root` as a file; `pictureOf` gives a texture as a data URL (PNG or JPEG), with `channel` its green (1) or blue (2) alone as grey; `cameras` (z up, metres) become cameras; `polygonsOf` gives a geometry's faces as corner numbers – without it they are its triangles; `motion` is what bends and moves, of the instances `instanceOf` gives for the groups */
export const fbxOfScene = (
  root: THREE.Object3D,
  pictureOf: (texture: THREE.Texture, channel?: 1 | 2) => string | undefined,
  cameras: (CameraState & { name: string })[] = [],
  polygonsOf: (geometry: THREE.BufferGeometry) => number[][] | undefined = () => undefined,
  motion: ExportMotion | null = null,
  instanceOf: (group: THREE.Object3D) => Instance | undefined = () => undefined,
) => {
  const fbx = createFbx();
  const standIn = ({ eye, turn }: ReturnType<typeof cameraStand>) => ({
    at: eye.multiplyScalar(CM).toArray(),
    turn: eulerOf([turn.x, turn.y, turn.z, turn.w]),
    scale: [1, 1, 1] as Vec3,
  });
  const standOf = (state: CameraState) => {
    const { eye, turn } = cameraStand(state);
    return standIn({ eye, turn: turn.multiply(FBX_CAMERA) });
  };
  const cameraOf = (name: string, state: CameraState) => {
    const camera = fbx.camera(name, standOf(state), state.fov, state.ortho);
    fbx.connect(camera.id, 0n);
    return camera;
  };
  cameras.forEach((state) => cameraOf(state.name, state));
  /** the group's own meshes – one per material – and lines as one, equal points joined */
  const geometryOf = (name: string, meshes: THREE.Mesh[], lines: THREE.LineSegments[]) => {
    const numbers = new Map<string, number>();
    const vertices: number[] = [];
    const normals: number[] = [];
    const faces: number[][] = [];
    const faceUvs: (number[] | null)[] = [];
    const faceUvs2: (number[] | null)[] = [];
    const faceColors: (number[] | null)[] = [];
    const tint = new THREE.Color();
    const hasSecond = meshes.some(({ geometry }) => geometry.attributes.uv1);
    const faceMaterials: number[] = [];
    /** the number of the point at a corner */
    const numberAt = (position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, k: number) => {
      const point = turned(position.getX(k), position.getY(k), position.getZ(k));
      const key = point.join(' ');
      let number = numbers.get(key);
      if (number === undefined) {
        number = numbers.size;
        numbers.set(key, number);
        vertices.push(...point.map((part) => part * CM));
      }
      return number;
    };
    meshes.forEach(({ geometry }, material) => {
      const { position, normal, uv, uv1, color } = geometry.attributes;
      const triangles = () => Array.from({ length: position.count / 3 }, (_, at) => [at * 3, at * 3 + 1, at * 3 + 2]);
      for (const corners of polygonsOf(geometry) ?? triangles()) {
        faces.push(
          corners.map((k) => {
            normals.push(...turned(normal.getX(k), normal.getY(k), normal.getZ(k)));
            return numberAt(position, k);
          }),
        );
        faceUvs.push(uv ? corners.flatMap((k) => [uv.getX(k), uv.getY(k)]) : null);
        // each set is there for all: what has no second one shows by its first
        const second = uv1 ?? uv;
        faceUvs2.push(hasSecond && second ? corners.flatMap((k) => [second.getX(k), second.getY(k)]) : null);
        // the file has them as pictures have theirs (sRGB)
        faceColors.push(color ? corners.flatMap((k) => tint.fromBufferAttribute(color, k).convertLinearToSRGB().toArray()) : null);
        faceMaterials.push(material);
      }
    });
    // a line is a face of two corners, as Blender writes and reads loose edges
    for (const { geometry } of lines) {
      const { position } = geometry.attributes;
      for (let k = 0; k < position.count; k += 2) {
        faces.push([numberAt(position, k), numberAt(position, k + 1)]);
        normals.push(0, 1, 0, 0, 1, 0);
        faceUvs.push(null);
        faceUvs2.push(null);
        faceColors.push(null);
        if (meshes.length) {
          faceMaterials.push(0);
        }
      }
    }
    return {
      id: fbx.geometry(name, { vertices, faces, normals, normalsBy: 'corner', faceUvs, faceUvs2, faceColors, faceMaterials }),
      numbers,
    };
  };

  /** per clip of the motion the keys of all that leaves its rest in it – written last, so the takes are in the order of the clips */
  const keysIn = (motion?.clips ?? []).map((): Parameters<ReturnType<typeof fbx.animation>['key']>[] => []);
  /** keys a property in the clips in which it leaves its rest: a value per axis, frame by frame */
  const keys = (id: bigint, property: string, short: string, rest: number[], frames: number[][], stepped = false) =>
    motion!.clips.forEach(({ from, count }, clip) => {
      const own = frames.slice(from, from + count);
      if (own.some((values) => values.some((value, k) => Math.abs(value - rest[k]) > STILL))) {
        const axes = rest.map((_, k) => [rest.length > 1 ? 'XYZ'[k] : property, own.map((values) => values[k])] as const);
        keysIn[clip].push([id, property, short, Object.fromEntries(axes), stepped]);
      }
    });
  /** the same for a property with one value */
  const keyValue = (id: bigint, property: string, rest: number, values: number[], stepped = false) =>
    keys(
      id,
      property,
      property,
      [rest],
      values.map((value) => [value]),
      stepped,
    );
  // three.js' loader stops at colour curves whose name has none of S, R and T in it
  const keyColor = (id: bigint, property: string, rest: Vec3, frames: Vec3[]) => keys(id, property, 'RGB', rest, frames);
  const materials = new Map<string, bigint>();
  /** a material of the file; `looks` are those over time of the groups it lies in, from the outside in – it is theirs alone then */
  const materialOf = (material: THREE.MeshStandardMaterial, looks: DisplayLook[][], title: string) => {
    const color = `#${material.color.getHexString()}`;
    const frames = looksOver(material, looks, motion);
    const key = `${material.uuid} ${looks.length ? JSON.stringify(frames) : ''}`;
    let id = materials.get(key);
    if (id === undefined) {
      const { normalMap, roughnessMap, metalnessMap, emissiveMap } = material;
      const pictures = { normal: normalMap, roughnessImage: roughnessMap, metalnessImage: metalnessMap, glowImage: emissiveMap };
      id = fbx.material({
        name: looks.length ? `${material.name} ${title}` : material.name,
        color,
        opacity: material.opacity,
        roughness: material.roughness,
        metalness: material.metalness,
        image: material.map ? pictureOf(material.map) : undefined,
        cutOut: material.alphaTest > 0,
        normal: normalMap ? pictureOf(normalMap) : undefined,
        // three.js reads the roughness from the green, the metalness from the blue of what may be one picture
        roughnessImage: roughnessMap ? pictureOf(roughnessMap, 1) : undefined,
        metalnessImage: metalnessMap ? pictureOf(metalnessMap, 2) : undefined,
        glow: material.emissive.getHex() ? material.emissiveIntensity : 0,
        glowColor: `#${material.emissive.getHexString()}`,
        glowImage: emissiveMap ? pictureOf(emissiveMap) : undefined,
        second: (Object.keys(pictures) as (keyof typeof pictures)[]).filter((kind) => pictures[kind]?.channel),
      });
      materials.set(key, id);
      // a picture takes the colour's place
      if (!material.map && frames.length) {
        keyColor(
          id,
          'DiffuseColor',
          partsOf(color),
          frames.map((frame) => partsOf(frame.color)),
        );
      }
      if (frames.length) {
        keyValue(
          id,
          'TransparencyFactor',
          1 - material.opacity,
          frames.map(({ opacity }) => 1 - opacity),
        );
      }
    }
    return id;
  };

  /** the first frame of each clip */
  const starts = new Set(motion?.clips.map(({ from }) => from));
  /** the keys of a node that rests at `rest`; a channel that rests gets none */
  const keyPlaces = (id: bigint, rest: Place, frames: Place[]) => {
    let before = rest.turn;
    const places = frames.map((place, frame) => ({
      ...place,
      turn: (before = nearestTurn(place.turn, starts.has(frame) ? rest.turn : before)),
    }));
    for (const [channel, property, short] of [
      ['at', 'Lcl Translation', 'T'],
      ['turn', 'Lcl Rotation', 'R'],
      ['scale', 'Lcl Scaling', 'S'],
    ] as const) {
      keys(
        id,
        property,
        short,
        rest[channel],
        places.map((place) => place[channel]),
      );
    }
  };

  const written = new Map<Instance, Written[]>();
  const figures: { mesh: Written; instance: Instance; geometry: ReturnType<typeof geometryOf> }[] = [];
  /** the node of a bone – a component placed several times has one per copy */
  const nodeOf = (bone: Instance, from: THREE.Object3D) => {
    const nodes = written.get(bone) ?? [];
    const near = nearestCopy(
      nodes.map(({ group }) => group),
      from,
    );
    return nodes.find(({ group }) => group === near);
  };
  /** the vertices of the file's mesh by the ids of the instance's own */
  const verticesOf = (instance: Instance, numbers: Map<string, number>, ids: Iterable<number>) => {
    const found = new Map<number, number>();
    const { entities } = instance.definition;
    for (const id of ids) {
      const { x, y, z } = entities.positionOf(id);
      const number = numbers.get(turned(Math.fround(x), Math.fround(y), Math.fround(z)).join(' '));
      if (number !== undefined) {
        found.set(id, number);
      }
    }
    return found;
  };
  const bend = ({ mesh, instance, geometry }: (typeof figures)[number]) => {
    const { bones, weights, shapes } = motion!.skins.get(instance)!;
    const nodes = bones.map((bone) => nodeOf(bone, mesh.group));
    const held = nodes.map(() => new Map<number, number>());
    for (const [id, vertex] of verticesOf(instance, geometry.numbers, weights.keys())) {
      for (const [bone, share] of weights.get(id)!) {
        held[bone].set(vertex, share);
      }
    }
    const place = inFile(mesh.world);
    const bound = nodes.flatMap((node, bone) => {
      if (!node) {
        return [];
      }
      const own = inFile(node.world);
      return {
        id: node.id,
        name: node.group.name,
        vertices: [...held[bone].keys()],
        weights: [...held[bone].values()],
        mesh: own.clone().invert().multiply(place).elements,
        place: own.elements,
      };
    });
    if (bound.length) {
      fbx.skin(mesh.group.name, geometry.id, bound);
      fbx.bindPose(mesh.group.name, [{ id: mesh.id, place: place.elements }, ...bound]);
    }
    if (shapes.length) {
      const channels = fbx.blendShapes(
        mesh.group.name,
        geometry.id,
        shapes.map(({ name, offsets, strengths }) => {
          const moved = new Map(
            [...verticesOf(instance, geometry.numbers, offsets.keys())].map(([id, vertex]) => [vertex, offsets.get(id)!]),
          );
          // a shape where nothing moves keeps one point in place – an empty one is dropped by some readers
          const list = moved.size ? [...moved] : [[0, ORIGIN] as const];
          return {
            name,
            strength: strengths[0],
            vertices: list.map(([vertex]) => vertex),
            offsets: list.flatMap(([, [x, y, z]]) => turned(x, y, z).map((part) => part * CM)),
          };
        }),
      );
      shapes.forEach(({ strengths }, k) => {
        const percents = strengths.map((strength) => strength * 100);
        keyValue(channels[k], 'DeformPercent', percents[0], percents);
      });
    }
  };

  const geometries = new Map<string, bigint>();
  const write = (
    group: THREE.Object3D,
    parent: bigint,
    around = new THREE.Matrix4(),
    jointAround = ORIGIN,
    looksAround: DisplayLook[][] = [],
  ) => {
    const meshes = group.children.filter((child): child is THREE.Mesh => (child as THREE.Mesh).isMesh);
    const lines = group.children.filter((child): child is THREE.LineSegments => (child as THREE.LineSegments).isLineSegments);
    const drawn = [...meshes, ...lines];
    const instance = instanceOf(group);
    const look = instance && motion?.looks.get(instance);
    const looks = look ? [...looksAround, look] : looksAround;
    // a bone's node stands at its joint, other programs draw it there; the group's own origin may lie elsewhere
    const ownJoint = instance && motion?.joints.get(instance);
    const joint = ownJoint ?? ORIGIN;
    const seen = (matrix: THREE.Matrix4) => moveBy(jointAround, -1).multiply(matrix).multiply(moveBy(joint, 1));
    group.updateMatrix();
    const local = seen(group.matrix);
    const place = placeOf(local);
    const attributes = group.userData as Record<string, string>;
    const id = ownJoint
      ? fbx.bone(group.name, place, attributes)
      : fbx.model(group.name, drawn.length ? 'Mesh' : 'Null', place, attributes);
    fbx.connect(id, parent);
    const node: Written = { group, id, world: around.clone().multiply(local) };
    if (instance) {
      written.set(instance, [...(written.get(instance) ?? []), node]);
      const frames = motion?.places.get(instance);
      if (frames) {
        let before = place;
        keyPlaces(
          id,
          place,
          frames.map((matrix) => (before = placeOf(seen(matrix), before.quaternion))),
        );
      }
      const hidden = motion?.hidden.get(instance);
      if (hidden) {
        // what hangs on it goes with it, as FBX has it by itself
        const shown = hidden.map((gone) => (gone ? 0 : 1));
        keyValue(id, 'Visibility', 1, shown, true); // i18n-ignore – name in the file
      }
    }
    if (drawn.length) {
      // a bone holds no mesh itself: it hangs on it as a node of its own, at the group's origin
      const mesh = ownJoint ? { ...node, world: node.world.clone().multiply(moveBy(joint, -1)) } : node;
      if (ownJoint) {
        mesh.id = fbx.model(group.name, 'Mesh', placeOf(moveBy(joint, -1)));
        fbx.connect(mesh.id, id);
      }
      let geometry: bigint;
      if (instance && motion?.skins.has(instance)) {
        // its bones and shapes are its own: no copy shares it
        const own = geometryOf(group.name, meshes, lines);
        geometry = own.id;
        figures.push({ mesh, instance, geometry: own });
      } else {
        const key = drawn.map((part) => part.geometry.uuid).join();
        geometry = geometries.get(key) ?? geometryOf(group.name, meshes, lines).id;
        geometries.set(key, geometry);
      }
      fbx.connect(geometry, mesh.id);
      // in the order of the faces' material numbers
      for (const part of meshes) {
        fbx.connect(materialOf(part.material as THREE.MeshStandardMaterial, looks, group.name), mesh.id);
      }
    }
    for (const child of group.children) {
      if (!('geometry' in child)) {
        write(child, id, node.world, joint, looks);
      }
    }
  };
  write(root, 0n);
  // the bones have to be there first
  figures.forEach(bend);
  for (const { name, states } of motion?.lights ?? []) {
    const stands = states.map((state) => standIn(lightStand(state, FBX_LIGHT)));
    const colors = states.map(({ color = '#ffffff' }) => partsOf(color));
    const strengths = states.map(({ intensity = 1 }) => intensity * 100);
    // degrees from edge to edge
    const cones = states[0].kind === 'spot' ? states.map(({ angle = 30 }) => 2 * angle) : [];
    const inner = cones.map((cone, frame) => cone * (1 - (states[frame].penumbra ?? 0.3)));
    const { id, lamp } = fbx.light(name, stands[0], colors[0], strengths[0], cones.length ? [inner[0], cones[0]] : undefined);
    fbx.connect(id, 0n);
    keyPlaces(id, stands[0], stands);
    keyColor(lamp, 'Color', colors[0], colors); // i18n-ignore – name in the file
    keyValue(lamp, 'Intensity', strengths[0], strengths); // i18n-ignore – name in the file
    if (cones.length) {
      keyValue(lamp, 'InnerAngle', inner[0], inner); // i18n-ignore – name in the file
      keyValue(lamp, 'OuterAngle', cones[0], cones); // i18n-ignore – name in the file
    }
  }
  if (motion?.sun) {
    const stands = motion.sun.map((state) => standIn(sunStand(state, FBX_LIGHT)));
    const strengths = motion.sun.map(({ strength }) => strength * 100);
    const { id, lamp } = fbx.light('Sun', stands[0], [1, 1, 1], strengths[0], 'sun'); // i18n-ignore – name in the file
    fbx.connect(id, 0n);
    keyPlaces(id, stands[0], stands);
    keyValue(lamp, 'Intensity', strengths[0], strengths); // i18n-ignore – name in the file
  }
  if (motion?.camera) {
    const { name, states } = motion.camera;
    const { id, lens } = cameraOf(name, states[0]);
    keyPlaces(id, standOf(states[0]), states.map(standOf));
    keyValue(
      lens,
      'FieldOfView',
      states[0].fov,
      states.map(({ fov }) => fov),
    );
  }
  const takes = keysIn.flatMap((list, clip) => {
    if (!list.length) {
      return [];
    }
    const { name = root.name || 'Take 001', count } = motion!.clips[clip];
    const { stop, key } = fbx.animation(name, motion!.fps, count);
    list.forEach((entry) => key(...entry));
    return [{ name, stop }];
  });
  const stop = takes.reduce((latest, take) => (take.stop > latest ? take.stop : latest), 0n);
  return fbx.file(takes.length ? { fps: motion!.fps, stop, take: takes[0].name } : undefined);
};
