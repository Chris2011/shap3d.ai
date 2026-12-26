// What moves in the view, for exporters: bones, skins with their weights and shapes, and where every group is frame by
// frame. It comes from the plugin that shows it (display.motion) – so what an export gets is what the view plays, with
// whatever works it out: keys, paths, inverse kinematics.
import * as THREE from 'three';
import type { Editor } from './editor';
import type { CameraState } from '../core/document';
import type { Instance } from '../core/model';
import type { PluginLight } from './pluginLighting';
import { pluginSunState } from './sun.ts';
import type { DisplayLook, DisplayMaterialLook } from './viewer';

/** a plugin's motion of the model: it can show any frame of it through `display` */
export interface MotionSource {
  /** null: nothing moves or bends; `name` is what the files call it, by default as the model */
  range: () => { fps: number; start: number; end: number; name?: string } | null;
  /** more motions of the model, each on its own: they become animations of their own in the files */
  clips?: () => { name: string; start: number; end: number }[];
  /** shows a frame – of the motion `clip`, or without a name of the one `range` tells of */
  show: (frame: number, clip?: string) => void;
  /** shows again what was there before the first `show` */
  restore: () => void;
  /** the groups that are bones, each with its joint in its own coordinates */
  joints: () => Map<Instance, [number, number, number]>;
  /** the camera the frame shown is seen through (z up, metres) – null: the motion has none */
  camera?: () => (CameraState & { name: string }) | null;
  /** the lights of the frame shown (z up, metres) – every frame the same ones in the same order; clips have none */
  lights?: () => (PluginLight & { name: string })[];
}

export interface ExportSkin {
  bones: Instance[];
  /** per vertex id [number of the bone, share] – empty: only shapes move its points */
  weights: Map<number, [number, number][]>;
  shapes: { name: string; offsets: Map<number, [number, number, number]>; /** frame by frame */ strengths: number[] }[];
}
/** several motions lie one behind the other in every list of frames; `clips` says where each one is */
export interface ExportMotion {
  fps: number;
  /** of all clips together */
  frames: number;
  clips: { name?: string; from: number; count: number }[];
  joints: Map<Instance, [number, number, number]>;
  /** the matrix in its parent frame by frame, of the instances that leave their place */
  places: Map<Instance, THREE.Matrix4[]>;
  skins: Map<Instance, ExportSkin>;
  /** frame by frame, of the instances that are out of sight in one of them */
  hidden: Map<Instance, boolean[]>;
  /** the camera frame by frame, in the first clip only as the lights; shots of several cameras are one that jumps */
  camera: { name: string; states: CameraState[] } | null;
  /** frame by frame, of the instances shown in another colour or see-through, and of such materials by their names */
  looks: Map<Instance, DisplayLook[]>;
  materials: Map<string, DisplayMaterialLook[]>;
  lights: { name: string; states: PluginLight[] }[];
  /** the sun, if the motion has one: the way towards it (z up) and how bright it is (0 … 1), in the first clip only */
  sun?: { direction: THREE.Vector3; strength: number }[] | null;
}

/**
 * How a material shows frame by frame in groups with the `looks`, from the outside in: the innermost colour counts, opacities
 * multiply. None: it does not change.
 */
export const looksOver = (material: THREE.MeshStandardMaterial, looks: DisplayLook[][], motion: ExportMotion | null | undefined) => {
  const own = motion?.materials.get(material.name);
  const color = `#${material.color.getHexString()}`;
  return Array.from({ length: own || looks.length ? motion!.frames : 0 }, (_, frame) => ({
    color: looks.reduce((shown, list) => list[frame].color ?? shown, own?.[frame].color ?? color),
    opacity: looks.reduce((product, list) => product * (list[frame].opacity ?? 1), own?.[frame].opacity ?? material.opacity),
  }));
};

/** where a camera stands (y up, metres) and how it is turned – it looks along its −z, as three.js' and glTF's do */
export const cameraStand = ({ position, target }: Pick<CameraState, 'position' | 'target'>) => {
  const eye = new THREE.Vector3(position[0], position[2], -position[1]);
  const look = new THREE.Vector3(target[0], target[2], -target[1]);
  // up is y – straight down or up a view needs another one
  const up = Math.abs(look.clone().sub(eye).normalize().y) > 0.999 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
  return { eye, turn: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(eye, look, up)) };
};

/** where a light stands (y up, metres) and how it is turned: a spot shines along `forward` of its own axes */
export const lightStand = (
  { position: [x, y, z], direction: [dx, dy, dz] = [0, 0, 0] }: Pick<PluginLight, 'position' | 'direction'>,
  forward: THREE.Vector3,
) => ({
  eye: new THREE.Vector3(x, z, -y),
  turn: new THREE.Quaternion().setFromUnitVectors(forward, dx || dy || dz ? new THREE.Vector3(dx, dz, -dy).normalize() : forward),
});

/** the same for the sun: only its turn counts, it stands at the origin */
export const sunStand = ({ direction }: { direction: THREE.Vector3 }, forward: THREE.Vector3) =>
  lightStand({ position: [0, 0, 0], direction: [-direction.x, -direction.y, -direction.z] }, forward);

/** of the copies a component's group has in a scene the one nearest to `from` in the tree: the bone of the same figure */
export const nearestCopy = (copies: THREE.Object3D[], from: THREE.Object3D) => {
  for (let around = from.parent; around; around = around.parent) {
    for (const copy of copies) {
      for (let at: THREE.Object3D | null = copy; at; at = at.parent) {
        if (at === around) {
          return copy;
        }
      }
    }
  }
  return undefined;
};

/** every frame of what a plugin shows; null: nothing moves or bends */
export const sampleMotion = (editor: Editor) => editor.viewer.placeAtOnce(() => sampleFrames(editor));

const sampleFrames = ({ viewer, model }: Editor): ExportMotion | null => {
  const source = [...viewer.motionSources].find((candidate) => candidate.range());
  if (!source) {
    return null;
  }
  const { fps, ...first } = source.range()!;
  const clips: ExportMotion['clips'] = [];
  let frames = 0;
  const paths = viewer.instancePaths();
  const instances = [...paths.keys()];
  const places = new Map(instances.map((instance): [Instance, THREE.Matrix4[]] => [instance, []]));
  const skins: ExportMotion['skins'] = new Map();
  const hidden = new Map(instances.map((instance): [Instance, boolean[]] => [instance, []]));
  let camera: ExportMotion['camera'] = null;
  const looks = new Map(instances.map((instance): [Instance, DisplayLook[]] => [instance, []]));
  const materials = new Map(model.materials.map(({ name }): [string, DisplayMaterialLook[]] => [name, []]));
  const lights: ExportMotion['lights'] = [];
  const sun: NonNullable<ExportMotion['sun']> = [];
  try {
    const steps = [first, ...(source.clips?.() ?? [])].flatMap(({ name, start, end }, number) => {
      const count = Math.max(1, Math.round(end - start) + 1);
      clips.push({ name, from: frames, count });
      frames += count;
      return Array.from({ length: count }, (_, frame) => [start + frame, number ? name : undefined] as const);
    });
    for (const [frame, clip] of steps) {
      source.show(frame, clip);
      places.forEach((list, instance) => list.push(viewer.shownMatrix(instance).clone()));
      hidden.forEach((list, instance) => list.push(!!viewer.shownLook(instance)?.hidden));
      looks.forEach((list, instance) => list.push(viewer.shownLook(instance) ?? {}));
      materials.forEach((list, name) => list.push(viewer.shownMaterial(name) ?? {}));
      source.lights?.().forEach((light, number) => (lights[number] ??= { name: light.name, states: [] }).states.push(light));
      if (viewer.pluginLighting.sun) {
        sun.push(pluginSunState(model.settings, viewer.pluginLighting.sun));
      }
      const seen = source.camera?.();
      if (seen) {
        camera ??= { name: seen.name, states: [] };
        camera.states.push(seen);
      }
      for (const [instance, { bones, weights, shapes = [] }] of viewer.shownSkins()) {
        if (!paths.has(instance)) {
          continue;
        }
        let skin = skins.get(instance);
        if (!skin) {
          // bound to itself alone: it has shapes, no bones
          const boned = bones.some((bone) => bone !== instance);
          skin = {
            bones: boned ? bones : [],
            weights: boned ? weights : new Map(),
            shapes: shapes.map(({ name, offsets }, k) => ({ name: name ?? `Shape ${k + 1}`, offsets, strengths: [] })),
          };
          skins.set(instance, skin);
        }
        const moved = viewer.bonesMoved(instance, bones, paths)!;
        skin.shapes.forEach((shape, k) => shape.strengths.push(shapes[k].amount(moved)));
      }
    }
    for (const [instance, list] of places) {
      if (list.every((matrix) => matrix.elements.every((part, k) => Math.abs(part - instance.matrix.elements[k]) < 1e-7))) {
        places.delete(instance);
      }
    }
    for (const [instance, list] of hidden) {
      if (!list.includes(true)) {
        hidden.delete(instance);
      }
    }
    for (const list of [looks, materials]) {
      list.forEach((shown, key) => {
        if (!shown.some(({ color, opacity = 1 }) => color || opacity < 1)) {
          (list as Map<unknown, unknown>).delete(key);
        }
      });
    }
    return {
      fps,
      frames,
      clips,
      joints: source.joints(),
      places,
      skins,
      hidden,
      camera,
      looks,
      materials,
      lights,
      sun: sun.length ? sun : null,
    };
  } finally {
    source.restore();
  }
};
