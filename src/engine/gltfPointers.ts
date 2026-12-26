// What glTF itself has no keys for – colours, strengths, ranges and cones of lights, the lens of a camera, colours and opacity of
// materials – over time: the extension KHR_animation_pointer, which three.js neither writes nor reads.
import * as THREE from 'three';
import type { GLTFExporterPlugin, GLTFWriter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import type { GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { MaterialTracks } from './importLooks.ts';

const POINTER = 'KHR_animation_pointer';
const LIGHTS = 'KHR_lights_punctual';
/** nearer than this to its rest in every key a value does not change */
const STILL = 1e-5;

/** the parts of a glTF file looked at here */
interface GltfJson {
  nodes?: { camera?: number; extensions?: Record<string, { light?: number }> }[];
  materials?: { alphaMode?: string }[];
  animations?: {
    samplers: { input: number; output: number; interpolation?: string }[];
    channels: { sampler: number; target: { path: string; extensions?: Record<string, { pointer?: string }> } }[];
  }[];
}
/** the parts of three.js' writer used here, its types leave them out */
interface Writer {
  json: GltfJson;
  nodeMap: Map<THREE.Object3D, number>;
  cache: { materials: Map<string, number> };
  extensionsUsed: Record<string, boolean>;
  processAccessor: (attribute: THREE.BufferAttribute) => number;
}

/** what a light's tracks are called in the file */
const LIGHT_PROPERTIES: Record<string, string> = { distance: 'range', angle: 'spot/outerConeAngle', innerAngle: 'spot/innerConeAngle' };

/** the property of a track that three.js' exporter does not know, and the object or material it belongs to */
const pointed = ({ name }: THREE.KeyframeTrack) => /^(.+)\.(color|intensity|distance|angle|innerAngle|fov|baseColorFactor)$/.exec(name);

/**
 * Takes the tracks named `<uuid>.color`, `.intensity`, `.distance`, `.angle` and `.innerAngle` (lights), `<uuid>.fov` (cameras) and
 * `<uuid>.baseColorFactor` (materials: linear r, g, b and opacity) out of the clips; the plugin writes them.
 */
export const pointerWriter = (clips: THREE.AnimationClip[]) => ({
  animations: clips.map(
    ({ name, duration, tracks }) =>
      new THREE.AnimationClip(
        name,
        duration,
        tracks.filter((track) => !pointed(track)),
      ),
  ),
  plugin: (gltfWriter: GLTFWriter): GLTFExporterPlugin => {
    const writer = gltfWriter as unknown as Writer;
    return {
      afterParse: (input) => {
        const { json, nodeMap, cache } = writer;
        const nodes = new Map<string, number | undefined>();
        [input].flat().forEach((root) => root.traverse((object) => nodes.set(object.uuid, nodeMap.get(object))));
        const pointerOf = (uuid: string, property: string) => {
          if (property === 'baseColorFactor') {
            const material = [uuid, `${uuid}:true`, `${uuid}:false`].map((key) => cache.materials.get(key)).find((at) => at !== undefined);
            return material === undefined ? null : `/materials/${material}/pbrMetallicRoughness/baseColorFactor`;
          }
          const node = json.nodes?.[nodes.get(uuid) ?? -1];
          if (property === 'fov') {
            return node?.camera === undefined ? null : `/cameras/${node.camera}/perspective/yfov`;
          }
          const light = node?.extensions?.[LIGHTS]?.light;
          return light === undefined ? null : `/extensions/${LIGHTS}/lights/${light}/${LIGHT_PROPERTIES[property] ?? property}`;
        };
        clips.forEach(({ tracks }, number) => {
          const { samplers, channels } = json.animations![number];
          for (const track of tracks) {
            const [, uuid, property] = pointed(track) ?? [];
            const pointer = uuid && pointerOf(uuid, property);
            if (!pointer) {
              continue;
            }
            const values = property === 'fov' ? track.values.map(THREE.MathUtils.degToRad) : track.values;
            samplers.push({
              input: writer.processAccessor(new THREE.BufferAttribute(track.times, 1)),
              output: writer.processAccessor(new THREE.BufferAttribute(values, track.getValueSize())),
              interpolation: 'LINEAR',
            });
            channels.push({ sampler: samplers.length - 1, target: { path: 'pointer', extensions: { [POINTER]: { pointer } } } });
            writer.extensionsUsed[POINTER] = true;
          }
        });
      },
    };
  },
});

/** gives the clips of a loaded file what it changes by pointers: tracks for lights and cameras, `userData` for materials */
export const readPointers = async (parser: GLTFParser, scene: THREE.Object3D, clips: THREE.AnimationClip[]) => {
  const json = parser.json as GltfJson;
  const associations = parser.associations as Map<unknown, { nodes?: number; materials?: number }>;
  if (!json.animations?.some(({ channels }) => channels.some(({ target }) => target.extensions?.[POINTER]))) {
    return;
  }
  /** by where they stand in the file: the lights, cameras and materials made of it */
  const found = new Map<string, (THREE.Object3D | THREE.Material)[]>();
  const note = (kind: string, index: number | undefined, thing: THREE.Object3D | THREE.Material | undefined) => {
    const list = found.get(`${kind} ${index}`) ?? [];
    if (index !== undefined && thing && !list.includes(thing)) {
      found.set(`${kind} ${index}`, [...list, thing]);
    }
  };
  scene.traverse((object) => {
    const node = json.nodes?.[associations.get(object)?.nodes ?? -1];
    // it is the node itself, or lies in it beside other things
    const inNode = [object, ...object.children];
    note(
      'light',
      node?.extensions?.[LIGHTS]?.light,
      inNode.find((entry) => (entry as THREE.Light).isLight),
    );
    note(
      'camera',
      node?.camera,
      inNode.find((entry) => (entry as THREE.Camera).isCamera),
    );
    for (const material of [(object as THREE.Mesh).material ?? []].flat()) {
      note('material', associations.get(material)?.materials, material);
    }
  });
  for (const [number, { samplers, channels }] of json.animations.entries()) {
    const clip = clips[number];
    const materials: MaterialTracks[] = [];
    for (const { sampler, target } of channels) {
      const [, path, index, property] =
        /^\/(extensions\/KHR_lights_punctual\/lights|cameras|materials)\/(\d+)\/(color|intensity|range|spot\/outerConeAngle|perspective\/yfov|pbrMetallicRoughness\/baseColorFactor)$/.exec(
          target.extensions?.[POINTER]?.pointer ?? '',
        ) ?? [];
      const things = found.get(`${path === 'cameras' ? 'camera' : path === 'materials' ? 'material' : 'light'} ${index}`);
      if (!path || !things) {
        continue;
      }
      const { input, output, interpolation } = samplers[sampler];
      const [at, given] = (await Promise.all([input, output].map((accessor) => parser.getDependency('accessor', accessor)))) as [
        THREE.BufferAttribute,
        THREE.BufferAttribute,
      ];
      const times = Array.from({ length: at.count }, (_, key) => at.getX(key));
      // shortcut: a spline has its value between two tangents, straight lines take its place; read them once files show it
      const [step, first] = interpolation === 'CUBICSPLINE' ? [3, 1] : [1, 0];
      const part = (from: number, size: number) =>
        times.flatMap((_, key) => Array.from({ length: size }, (__, k) => given.getComponent(key * step + first, from + k)));
      const made = <T extends THREE.KeyframeTrack>(track: T) =>
        interpolation === 'STEP' ? (track.setInterpolation(THREE.InterpolateDiscrete) as T) : track;
      clip.duration = Math.max(clip.duration, times.at(-1) ?? 0);
      for (const thing of things) {
        const { uuid } = thing;
        if (property === 'color') {
          clip.tracks.push(made(new THREE.ColorKeyframeTrack(`${uuid}.color`, times, part(0, 3))));
        } else if (property === 'intensity') {
          clip.tracks.push(made(new THREE.NumberKeyframeTrack(`${uuid}.intensity`, times, part(0, 1))));
        } else if (property === 'range') {
          clip.tracks.push(made(new THREE.NumberKeyframeTrack(`${uuid}.distance`, times, part(0, 1))));
        } else if (property === 'spot/outerConeAngle') {
          clip.tracks.push(made(new THREE.NumberKeyframeTrack(`${uuid}.angle`, times, part(0, 1))));
        } else if (property === 'perspective/yfov') {
          clip.tracks.push(made(new THREE.NumberKeyframeTrack(`${uuid}.fov`, times, part(0, 1).map(THREE.MathUtils.radToDeg))));
        } else if (thing instanceof THREE.Material) {
          const { color, opacity, map, transparent } = thing as THREE.MeshStandardMaterial;
          const shades = part(0, 3);
          const fades = part(3, 1);
          const rest = color.toArray();
          // a picture takes the colour's place, and an opaque material has no use for its opacity
          const shaded = !map && shades.some((value, k) => Math.abs(value - rest[k % 3]) > STILL);
          const faded = transparent && fades.some((value) => Math.abs(value - opacity) > STILL);
          if (shaded || faded) {
            materials.push({
              uuid,
              color: shaded ? made(new THREE.ColorKeyframeTrack(`${uuid}.color`, times, shades)) : undefined,
              opacity: faded ? made(new THREE.NumberKeyframeTrack(`${uuid}.opacity`, times, fades)) : undefined,
            });
          }
        }
      }
    }
    clip.userData.materials = materials;
  }
};
