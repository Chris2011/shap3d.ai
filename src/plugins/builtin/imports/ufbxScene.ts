// FBX read by ufbx (WebAssembly, ufbx/glue.c): binary and ASCII files of every version from 6100 on, units and axes
// as the file says, materials with their pictures – embedded ones, or the files beside it.
import * as THREE from 'three';
import { TGALoader } from 'three/examples/jsm/loaders/TGALoader.js';
import { matrixParts } from '../../../engine/matrixParts.ts';
import type { MaterialTracks } from '../../../engine/importLooks.ts';
import { CANDELA } from '../../../engine/pluginLighting.ts';
import type { LoadedScene } from '../../fileFormats';

/** what ufbx.wasm exports (see glue.c) */
export interface UfbxExports {
  memory: WebAssembly.Memory;
  _initialize?: () => void;
  glue_alloc(size: number): number;
  glue_free(pointer: number): void;
  glue_load(pointer: number, size: number): number;
  glue_error(): number;
  glue_close(): void;
  glue_node_count(): number;
  glue_node_name(node: number): number;
  glue_node_has_mesh(node: number): number;
  glue_node_left(node: number): number;
  glue_node_blinks(node: number): number;
  glue_node_parent(node: number): number;
  glue_node_is_root(node: number): number;
  glue_node_prop_count(node: number): number;
  glue_node_prop_name(node: number, number: number): number;
  glue_node_prop_kind(node: number, number: number): number;
  glue_node_prop_text(node: number, number: number): number;
  glue_node_prop_number(node: number, number: number): number;
  glue_node_matrix(node: number): number;
  glue_node_world(node: number): number;
  glue_node_camera(node: number): number;
  glue_node_camera_fov(node: number): number;
  glue_moved_camera_fov(node: number): number;
  glue_node_light(node: number): number;
  glue_node_light_values(node: number): number;
  glue_moved_light_values(node: number): number;
  glue_node_is_bone(node: number): number;
  glue_skin_bone_count(node: number): number;
  glue_skin_bone(node: number, number: number): number;
  glue_skin_bone_matrix(node: number, number: number): number;
  glue_shape_count(node: number): number;
  glue_shape_name(node: number, number: number): number;
  glue_shape_full(node: number, number: number): number;
  glue_shape_strength(node: number, number: number): number;
  glue_moved_strength(node: number, number: number): number;
  glue_shape_offsets(node: number, number: number, triangles: number): number;
  glue_take_count(): number;
  glue_take_name(take: number): number;
  glue_take_start(take: number): number;
  glue_take_end(take: number): number;
  glue_take_has_curves(take: number): number;
  glue_frame_rate(): number;
  glue_take_at(take: number, time: number): number;
  glue_moved_world(node: number): number;
  glue_moved_visible(node: number): number;
  glue_node_lines(node: number): number;
  glue_line_ends(): number;
  glue_mesh_triangles(node: number): number;
  glue_mesh_has_uvs(node: number): number;
  glue_mesh_has_colors(node: number): number;
  glue_positions(): number;
  glue_normals(): number;
  glue_uvs(): number;
  glue_uvs_for(node: number, texture: number, count: number): number;
  glue_colors(): number;
  glue_materials(): number;
  glue_joints(): number;
  glue_weights(): number;
  glue_material_count(): number;
  glue_material_name(material: number): number;
  glue_material_color(material: number): number;
  glue_moved_material_color(material: number): number;
  glue_material_changes(material: number): number;
  glue_material_roughness(material: number): number;
  glue_material_metalness(material: number): number;
  glue_material_glow(material: number): number;
  glue_material_texture(material: number, slot: number): number;
  glue_texture_filename(texture: number): number;
  glue_texture_uv_set(texture: number): number;
  glue_texture_apart(texture: number): number;
  glue_texture_matrix(texture: number): number;
  glue_texture_content(texture: number): number;
  glue_texture_content_size(texture: number): number;
}

/** ufbx from its wasm bytes – it imports nothing */
export const ufbxFrom = async (bytes: BufferSource) => {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const exports = instance.exports as unknown as UfbxExports;
  exports._initialize?.();
  return exports;
};

let loaded: Promise<UfbxExports> | null = null;
/** ufbx in the browser, loaded on the first FBX */
export const loadUfbx = () =>
  (loaded ??= import('./ufbx/ufbx.wasm?url')
    .then(({ default: url }) => fetch(url))
    .then((response) => response.arrayBuffer())
    .then(ufbxFrom));

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap'] as const;
/** the slot after those: what the opacity is read from */
const HOLES = SLOTS.length;
/** … and the one it glows with */
const GLOW = HOLES + 1;

/** a picture by its URL (an embedded one's blob) or file name; `done` lets the blob go */
type PictureLoader = (url: string, name: string, done: () => void) => THREE.Texture;
const loadPicture =
  (manager: THREE.LoadingManager): PictureLoader =>
  (url, name, done) =>
    (/\.tga$/i.test(name) ? new TGALoader(manager) : new THREE.TextureLoader(manager)).load(url, done, undefined, done);

/** a longer motion is cut off */
const MOST_SAMPLES = 20_000;

/** a material's colour and opacity as the glue gives them */
const colorOf = (ufbx: UfbxExports, pointer: number) => {
  const [r, g, b, opacity] = new Float32Array(ufbx.memory.buffer, pointer, 4);
  return { color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace), opacity };
};
/** a lamp's colour, strength and cone (degrees across) as the glue gives them; the file's 100 is our 1 */
const shineOf = (ufbx: UfbxExports, pointer: number) => {
  const [r, g, b, strength, inner, outer] = new Float32Array(ufbx.memory.buffer, pointer, 6);
  return { color: new THREE.Color().setRGB(r, g, b, THREE.SRGBColorSpace), intensity: strength * CANDELA, inner, outer };
};

/**
 * The file's motions that move something, a sample per frame of the file.
 */
const readTakes = (
  ufbx: UfbxExports,
  groups: THREE.Object3D[],
  shaped: Map<number, THREE.Mesh>,
  lamps: Map<number, THREE.Light>,
  cameras: Map<number, THREE.PerspectiveCamera>,
  materials: THREE.MeshStandardMaterial[],
  text: (pointer: number) => string,
) => {
  const clips: THREE.AnimationClip[] = [];
  const parents = groups.map(({ parent }) => groups.indexOf(parent!));
  const blinking = groups.flatMap((group, node) => (ufbx.glue_node_blinks(node) ? [{ group, node }] : []));
  const changing = materials.flatMap((material, index) => (ufbx.glue_material_changes(index) ? [{ material, index }] : []));
  const rate = Math.min(60, Math.max(1, ufbx.glue_frame_rate() || 24));
  for (let take = 0; take < ufbx.glue_take_count(); take++) {
    const name = text(ufbx.glue_take_name(take));
    const start = ufbx.glue_take_start(take);
    // shortcut: 5 minutes at 60 frames a second – sample in a worker when longer motions show up
    const steps = Math.min(MOST_SAMPLES, Math.ceil((ufbx.glue_take_end(take) - start) * rate - 1e-6));
    if (!(steps > 0) || !ufbx.glue_take_has_curves(take)) {
      continue;
    }
    const times = Array.from({ length: steps + 1 }, (_, step) => step / rate);
    const samples = groups.map(({ matrix }) => ({
      moves: false,
      place: [] as number[],
      turn: [] as number[],
      scale: [] as number[],
      before: matrixParts(matrix).turn,
    }));
    const strengths = new Map([...shaped].map(([node]): [number, number[]] => [node, []]));
    const shown = blinking.map((): boolean[] => []);
    const shining = new Map(
      [...lamps].map(([node]) => [node, { colors: [] as number[], intensities: [] as number[], angles: [] as number[] }]),
    );
    const views = new Map([...cameras].map(([node]): [number, number[]] => [node, []]));
    const looks = changing.map(() => ({ colors: [] as number[], opacities: [] as number[] }));
    for (const time of times) {
      if (!ufbx.glue_take_at(take, start + time)) {
        throw new Error(text(ufbx.glue_error()));
      }
      const worlds = groups.map((_, node) =>
        new THREE.Matrix4().fromArray(new Float64Array(ufbx.memory.buffer, ufbx.glue_moved_world(node), 16)),
      );
      groups.forEach((group, node) => {
        const above = parents[node];
        const local = above < 0 ? worlds[node] : worlds[above].clone().invert().multiply(worlds[node]);
        const sample = samples[node];
        sample.moves ||= local.elements.some((part, k) => Math.abs(part - group.matrix.elements[k]) > 1e-5);
        const { place, turn, scale } = matrixParts(local, sample.before);
        sample.before = turn;
        sample.place.push(...place.toArray());
        sample.turn.push(...turn.toArray());
        sample.scale.push(...scale.toArray());
      });
      blinking.forEach(({ node }, number) => shown[number].push(!!ufbx.glue_moved_visible(node)));
      views.forEach((list, node) => list.push(ufbx.glue_moved_camera_fov(node) || cameras.get(node)!.fov));
      changing.forEach(({ index }, number) => {
        const { color, opacity } = colorOf(ufbx, ufbx.glue_moved_material_color(index));
        looks[number].colors.push(...color.toArray());
        looks[number].opacities.push(opacity);
      });
      shining.forEach(({ colors, intensities, angles }, node) => {
        const { color, intensity, outer } = shineOf(ufbx, ufbx.glue_moved_light_values(node));
        colors.push(...color.toArray());
        intensities.push(intensity);
        angles.push(THREE.MathUtils.degToRad(outer / 2));
      });
      shaped.forEach((mesh, node) =>
        strengths.get(node)!.push(...mesh.morphTargetInfluences!.map((_, number) => ufbx.glue_moved_strength(node, number))),
      );
    }
    const tracks: THREE.KeyframeTrack[] = samples.flatMap((sample, node) => {
      if (!sample.moves) {
        return [];
      }
      // moved by place, turn and scale from now on
      const group = groups[node];
      group.matrix.decompose(group.position, group.quaternion, group.scale);
      group.matrixAutoUpdate = true;
      return [
        new THREE.VectorKeyframeTrack(`${group.uuid}.position`, times, sample.place),
        new THREE.QuaternionKeyframeTrack(`${group.uuid}.quaternion`, times, sample.turn),
        new THREE.VectorKeyframeTrack(`${group.uuid}.scale`, times, sample.scale),
      ];
    });
    shaped.forEach((mesh, node) => {
      const rest = mesh.morphTargetInfluences!;
      const values = strengths.get(node)!;
      if (values.some((value, k) => Math.abs(value - rest[k % rest.length]) > 1e-5)) {
        tracks.push(new THREE.NumberKeyframeTrack(`${mesh.uuid}.morphTargetInfluences`, times, values));
      }
    });
    blinking.forEach(({ group }, number) => {
      if (shown[number].includes(false)) {
        tracks.push(new THREE.BooleanKeyframeTrack(`${group.uuid}.visible`, times, shown[number]));
      }
    });
    lamps.forEach((lamp, node) => {
      const { uuid, color, intensity } = lamp;
      const { colors, intensities, angles } = shining.get(node)!;
      const rest = color.toArray();
      if (colors.some((part, k) => Math.abs(part - rest[k % 3]) > 1e-5)) {
        tracks.push(new THREE.ColorKeyframeTrack(`${uuid}.color`, times, colors));
      }
      if (intensities.some((value) => Math.abs(value - intensity) > 1e-5)) {
        tracks.push(new THREE.NumberKeyframeTrack(`${uuid}.intensity`, times, intensities));
      }
      if (lamp instanceof THREE.SpotLight && angles.some((value) => Math.abs(value - lamp.angle) > 1e-5)) {
        tracks.push(new THREE.NumberKeyframeTrack(`${uuid}.angle`, times, angles));
      }
    });
    cameras.forEach(({ uuid, fov }, node) => {
      const list = views.get(node)!;
      if (list.some((value) => Math.abs(value - fov) > 1e-3)) {
        tracks.push(new THREE.NumberKeyframeTrack(`${uuid}.fov`, times, list));
      }
    });
    const changes = changing.flatMap(({ material: { uuid, color, opacity, map } }, number): MaterialTracks[] => {
      const { colors, opacities } = looks[number];
      const rest = color.toArray();
      // a picture takes the colour's place
      const shades = !map && colors.some((part, k) => Math.abs(part - rest[k % 3]) > 1e-5);
      const fades = opacities.some((value) => Math.abs(value - opacity) > 1e-5);
      return shades || fades
        ? [
            {
              uuid,
              color: shades ? new THREE.ColorKeyframeTrack(`${uuid}.color`, times, colors) : undefined,
              opacity: fades ? new THREE.NumberKeyframeTrack(`${uuid}.opacity`, times, opacities) : undefined,
            },
          ]
        : [];
    });
    if (tracks.length || changes.length) {
      const clip = new THREE.AnimationClip(name, times.at(-1), tracks);
      clip.userData.materials = changes;
      clips.push(clip);
    }
  }
  return clips;
};

/** the scene of an FBX file, y up in metres, in its `userData.leftOut` what stays out; pictures load through `manager` (it finds those beside the file) */
export const readFbx = (
  ufbx: UfbxExports,
  data: ArrayBuffer,
  manager: THREE.LoadingManager,
  load: PictureLoader = loadPicture(manager),
): THREE.Group => {
  const text = (pointer: number) => {
    const bytes = new Uint8Array(ufbx.memory.buffer, pointer);
    return new TextDecoder().decode(bytes.subarray(0, bytes.indexOf(0)));
  };
  const input = ufbx.glue_alloc(data.byteLength);
  new Uint8Array(ufbx.memory.buffer, input, data.byteLength).set(new Uint8Array(data));
  const ok = ufbx.glue_load(input, data.byteLength);
  ufbx.glue_free(input);
  if (!ok) {
    throw new Error(text(ufbx.glue_error()));
  }
  try {
    // pictures: embedded ones as they are, the others by their file name
    const textures = new Map<number, THREE.Texture>();
    /** the sets of texture coordinates beside the first: a texture that names each */
    const uvSets = new Map<string, number>();
    const textureOf = (index: number, colour: boolean) => {
      let texture = textures.get(index);
      if (!texture) {
        const size = ufbx.glue_texture_content_size(index);
        const name = text(ufbx.glue_texture_filename(index));
        const own = size
          ? URL.createObjectURL(new Blob([new Uint8Array(ufbx.memory.buffer, ufbx.glue_texture_content(index), size).slice()]))
          : null;
        texture = load(own ?? name, name, () => own && URL.revokeObjectURL(own));
        texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
        if (ufbx.glue_texture_apart(index)) {
          const set = text(ufbx.glue_texture_uv_set(index));
          if (!uvSets.has(set)) {
            uvSets.set(set, index);
          }
          texture.channel = [...uvSets.keys()].indexOf(set) + 1;
        }
        const placed = ufbx.glue_texture_matrix(index);
        if (placed) {
          const m = new Float64Array(ufbx.memory.buffer, placed, 16);
          texture.matrixAutoUpdate = false;
          texture.matrix.set(m[0], m[4], m[12], m[1], m[5], m[13], 0, 0, 1);
        }
        textures.set(index, texture);
      }
      if (colour) {
        texture.colorSpace = THREE.SRGBColorSpace;
      }
      return texture;
    };
    const materials = Array.from({ length: ufbx.glue_material_count() }, (_, index) => {
      const { color, opacity } = colorOf(ufbx, ufbx.glue_material_color(index));
      const material = new THREE.MeshStandardMaterial({
        name: text(ufbx.glue_material_name(index)),
        color,
        opacity,
        transparent: opacity < 1,
        roughness: ufbx.glue_material_roughness(index),
        metalness: ufbx.glue_material_metalness(index),
      });
      SLOTS.forEach((slot, number) => {
        const texture = ufbx.glue_material_texture(index, number);
        if (texture >= 0) {
          material[slot] = textureOf(texture, slot === 'map');
        }
      });
      // holes: the picture's own see-through parts, or a picture of its own (Blender and 3ds Max: white stays)
      const holes = ufbx.glue_material_texture(index, HOLES);
      if (material.map && holes >= 0) {
        material.alphaTest = 0.5;
        const fileOf = (texture: number) => text(ufbx.glue_texture_filename(texture));
        const shown = ufbx.glue_material_texture(index, 0);
        if (holes !== shown && fileOf(holes) !== fileOf(shown)) {
          material.alphaMap = textureOf(holes, false);
        }
      }
      // what it shines by itself: a colour and how strong, or a picture in the colour's place
      const { color: emissive, opacity: strength } = colorOf(ufbx, ufbx.glue_material_glow(index));
      const glow = ufbx.glue_material_texture(index, GLOW);
      if (glow >= 0) {
        material.emissiveMap = textureOf(glow, true);
        emissive.set('#ffffff');
      }
      material.emissive = emissive;
      material.emissiveIntensity = strength;
      return material;
    });
    const plain = new THREE.MeshStandardMaterial();
    const colored = new Map<THREE.Material, THREE.MeshStandardMaterial>();
    /** the same material showing the corners' colours; a picture takes their place */
    const withColors = (material: THREE.MeshStandardMaterial) => {
      let made = colored.get(material);
      if (!made) {
        made = material.map ? material : material.clone();
        made.vertexColors = !material.map;
        colored.set(material, made);
      }
      return made;
    };

    // the node tree: a group per node where the node lies (its turn is the group's axes), named, with its own
    // properties – the meshes lie in it as the node has them
    const root = new THREE.Group();
    const worlds = Array.from({ length: ufbx.glue_node_count() }, (_, node) =>
      new THREE.Matrix4().fromArray(new Float64Array(ufbx.memory.buffer, ufbx.glue_node_world(node), 16)),
    );
    /** `world` seen from the node */
    const inside = (node: number, world: THREE.Matrix4) => (node >= 0 ? worlds[node].clone().invert().multiply(world) : world.clone());
    const groups = Array.from({ length: ufbx.glue_node_count() }, (_, node) => {
      const group = ufbx.glue_node_is_bone(node) ? new THREE.Bone() : new THREE.Group();
      group.name = text(ufbx.glue_node_name(node));
      group.matrixAutoUpdate = false;
      group.matrix.copy(inside(ufbx.glue_node_is_root(node) ? -1 : ufbx.glue_node_parent(node), worlds[node]));
      const attributes: Record<string, string> = {};
      for (let number = 0; number < ufbx.glue_node_prop_count(node); number++) {
        const kind = ufbx.glue_node_prop_kind(node, number);
        attributes[text(ufbx.glue_node_prop_name(node, number))] =
          kind === 0 ? text(ufbx.glue_node_prop_text(node, number)) : String(+ufbx.glue_node_prop_number(node, number).toPrecision(12));
      }
      // as glTF keeps its extras: the import makes them the group's attributes
      group.userData = attributes;
      return group;
    });
    groups.forEach((group, node) => {
      if (!ufbx.glue_node_is_root(node)) {
        (groups[ufbx.glue_node_parent(node)] ?? root).add(group);
      }
    });
    /** the meshes with shapes, by their node */
    const shaped = new Map<number, THREE.Mesh>();
    const lamps = new Map<number, THREE.Light>();
    const cameras = new Map<number, THREE.PerspectiveCamera>();
    for (let node = 0; node < ufbx.glue_node_count(); node++) {
      // cameras: the import makes scenes of them, and cameras of the timeline of those that move
      const kind = ufbx.glue_node_camera(node);
      if (kind) {
        const camera = kind === 1 ? new THREE.PerspectiveCamera(ufbx.glue_node_camera_fov(node) || 40) : new THREE.OrthographicCamera();
        // it lies where its node does
        camera.name = groups[node].name;
        groups[node].add(camera);
        if (camera instanceof THREE.PerspectiveCamera) {
          cameras.set(node, camera);
        }
      }
      const lamp = ufbx.glue_node_light(node);
      if (lamp) {
        const { color, intensity, inner, outer } = shineOf(ufbx, ufbx.glue_node_light_values(node));
        const light =
          lamp === 1
            ? new THREE.PointLight(color, intensity)
            : lamp === 2
              ? new THREE.SpotLight(color, intensity, 0, THREE.MathUtils.degToRad(outer / 2), outer ? 1 - inner / outer : 0)
              : new THREE.DirectionalLight(color, intensity);
        // it lies where its node does – a new spot or sun of three.js stands above it
        light.position.set(0, 0, 0);
        if (light instanceof THREE.DirectionalLight) {
          light.target.position.set(0, 0, -1);
          light.add(light.target);
        }
        light.name = groups[node].name;
        groups[node].add(light);
        lamps.set(node, light);
      }
      const meshPlace = () => new THREE.Matrix4().fromArray(new Float64Array(ufbx.memory.buffer, ufbx.glue_node_matrix(node), 16));
      const lineCount = ufbx.glue_node_lines(node);
      if (lineCount) {
        const ends = new Float32Array(ufbx.memory.buffer, ufbx.glue_line_ends(), lineCount * 6).slice();
        const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(ends, 3)));
        lines.matrixAutoUpdate = false;
        lines.matrix.copy(inside(node, meshPlace()));
        groups[node].add(lines);
      }
      if (!ufbx.glue_node_has_mesh(node)) {
        continue;
      }
      const count = ufbx.glue_mesh_triangles(node);
      if (!count) {
        continue;
      }
      const memory = ufbx.memory.buffer;
      const positions = new Float32Array(memory, ufbx.glue_positions(), count * 9);
      const normals = new Float32Array(memory, ufbx.glue_normals(), count * 9);
      const uvs = new Float32Array(memory, ufbx.glue_uvs(), count * 6);
      const ofTriangle = new Int32Array(memory, ufbx.glue_materials(), count);
      // one group per material: the triangles sorted by it
      const order = Array.from({ length: count }, (_, triangle) => triangle).sort((left, right) => ofTriangle[left] - ofTriangle[right]);
      const geometry = new THREE.BufferGeometry();
      const pick = (source: Float32Array, width: number) => {
        const out = new Float32Array(count * width);
        order.forEach((triangle, at) => out.set(source.subarray(triangle * width, (triangle + 1) * width), at * width));
        return out;
      };
      geometry.setAttribute('position', new THREE.BufferAttribute(pick(positions, 9), 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(pick(normals, 9), 3));
      if (ufbx.glue_mesh_has_uvs(node)) {
        geometry.setAttribute('uv', new THREE.BufferAttribute(pick(uvs, 6), 2));
        [...uvSets.values()].forEach((texture, number) => {
          ufbx.glue_uvs_for(node, texture, count);
          geometry.setAttribute(`uv${number + 1}`, new THREE.BufferAttribute(pick(uvs, 6), 2));
        });
      }
      let colors: Float32Array | null = null;
      if (ufbx.glue_mesh_has_colors(node)) {
        colors = pick(new Float32Array(memory, ufbx.glue_colors(), count * 9), 9);
        const color = new THREE.Color();
        for (let at = 0; at < colors.length; at += 3) {
          color.setRGB(colors[at], colors[at + 1], colors[at + 2], THREE.SRGBColorSpace).toArray(colors, at);
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
      const boneCount = ufbx.glue_skin_bone_count(node);
      if (boneCount) {
        geometry.setAttribute(
          'skinIndex',
          new THREE.BufferAttribute(pick(new Float32Array(memory, ufbx.glue_joints(), count * 12), 12), 4),
        );
        geometry.setAttribute(
          'skinWeight',
          new THREE.BufferAttribute(pick(new Float32Array(memory, ufbx.glue_weights(), count * 12), 12), 4),
        );
      }
      const used: THREE.Material[] = [];
      for (let at = 0; at < count;) {
        const material = ofTriangle[order[at]];
        let end = at;
        while (end < count && ofTriangle[order[end]] === material) {
          end++;
        }
        const look = materials[material] ?? plain;
        // all white (many programs write that) says nothing: the material stays as it is
        const tinted = colors?.subarray(at * 9, end * 9).some((part) => part < 0.999);
        geometry.addGroup(at * 3, (end - at) * 3, used.push(tinted ? withColors(look) : look) - 1);
        at = end;
      }
      // last: the memory may grow here, the arrays above are gone then
      const shapes = Array.from({ length: ufbx.glue_shape_count(node) }, (_, number) => {
        const offsets = ufbx.glue_shape_offsets(node, number, count);
        const target = new THREE.BufferAttribute(pick(new Float32Array(ufbx.memory.buffer, offsets, count * 9), 9), 3);
        const full = ufbx.glue_shape_full(node, number);
        target.name = text(ufbx.glue_shape_name(node, number)) + (full === 1 ? '' : ` ${Math.round(full * 100)} %`);
        return target;
      });
      if (shapes.length) {
        geometry.morphAttributes.position = shapes;
        geometry.morphTargetsRelative = true;
      }
      const look = used.length === 1 ? used[0] : used;
      const mesh = boneCount ? new THREE.SkinnedMesh(geometry, look) : new THREE.Mesh(geometry, look);
      if (mesh instanceof THREE.SkinnedMesh) {
        const numbers = Array.from({ length: boneCount }, (_, number) => number);
        const skeleton = new THREE.Skeleton(
          // a file may take any node for a bone – what matters is where it lies
          numbers.map((number) => groups[ufbx.glue_skin_bone(node, number)] as THREE.Bone),
          numbers.map((number) =>
            new THREE.Matrix4().fromArray(new Float64Array(ufbx.memory.buffer, ufbx.glue_skin_bone_matrix(node, number), 16)),
          ),
        );
        // the bones' matrices take the mesh's own points
        mesh.bind(skeleton, new THREE.Matrix4());
      }
      if (used.length === 1) {
        geometry.clearGroups();
      }
      mesh.matrixAutoUpdate = false;
      mesh.matrix.copy(inside(node, meshPlace()));
      if (shapes.length) {
        mesh.morphTargetInfluences = shapes.map((_, number) => ufbx.glue_shape_strength(node, number));
        shaped.set(node, mesh);
      }
      groups[node].add(mesh);
    }
    const left = groups.map((_, node) => ufbx.glue_node_left(node));
    const countOf = (reason: number) => left.filter((own) => own === reason).length;
    root.userData.leftOut = { hidden: countOf(1), coarser: countOf(2), unread: countOf(3) } satisfies LoadedScene['leftOut'];
    root.animations = readTakes(ufbx, groups, shaped, lamps, cameras, materials, text);
    root.updateMatrixWorld(true);
    return root;
  } finally {
    ufbx.glue_close();
  }
};
