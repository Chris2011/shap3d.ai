// What moves in the view, for exporters: bones, skins with their weights and shapes, and where every group is frame by
// frame. It comes from the plugin that shows it (display.motion) – so what an export gets is what the view plays, with
// whatever works it out: keys, paths, inverse kinematics.
import type * as THREE from 'three';
import type { Editor } from './editor';
import type { Instance } from '../core/model';

/** a plugin's motion of the model: it can show any frame of it through `display` */
export interface MotionSource {
  /** null: nothing moves or bends */
  range: () => { fps: number; start: number; end: number } | null;
  show: (frame: number) => void;
  /** shows again what was there before the first `show` */
  restore: () => void;
  /** the groups that are bones, each with its joint in its own coordinates */
  joints: () => Map<Instance, [number, number, number]>;
}

export interface ExportSkin {
  bones: Instance[];
  /** per vertex id [number of the bone, share] – empty: only shapes move its points */
  weights: Map<number, [number, number][]>;
  shapes: { name: string; offsets: Map<number, [number, number, number]>; /** frame by frame */ strengths: number[] }[];
}
export interface ExportMotion {
  fps: number;
  frames: number;
  joints: Map<Instance, [number, number, number]>;
  /** the matrix in its parent frame by frame, of the instances that leave their place */
  places: Map<Instance, THREE.Matrix4[]>;
  skins: Map<Instance, ExportSkin>;
}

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
export const sampleMotion = ({ viewer }: Editor): ExportMotion | null => {
  const source = [...viewer.motionSources].find((candidate) => candidate.range());
  if (!source) {
    return null;
  }
  const { fps, start, end } = source.range()!;
  const frames = Math.max(1, Math.round(end - start) + 1);
  const paths = viewer.instancePaths();
  const instances = [...paths.keys()];
  const places = new Map(instances.map((instance): [Instance, THREE.Matrix4[]] => [instance, []]));
  const skins: ExportMotion['skins'] = new Map();
  try {
    for (let frame = 0; frame < frames; frame++) {
      source.show(start + frame);
      places.forEach((list, instance) => list.push(viewer.shownMatrix(instance).clone()));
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
    return { fps, frames, joints: source.joints(), places, skins };
  } finally {
    source.restore();
  }
};
