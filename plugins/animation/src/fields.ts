import { blendTracks, headingTurn, onwardBy, travels, turnedTracks, type BlendRange } from './blend';
import { removeKeyAt, setKey } from './curves';
import type { Instance } from '../../../src/core/model';
import { shapePreviews, showFrame } from './apply';
import { endAfter, freeName, joinClips, lastKey, removeClip, renameClip, showClip, tracksOfClip } from './clips';
import { objectAnimation, writeObject, type ObjectAnimation, type SceneAnimation, type StoredShape, type Tracks, type Vec } from './data';
import { multiply, type Matrix3 } from './joint';
import { editObjects, editScene, tracksOf } from './keying';
import { limitChannel, limitRotation, placementAt, placementOf, shapeAmount } from './pose';
import { rigRootOf } from './rig';
import { animatedNodes, chain, findInstance, pivotOf } from './scene';
import { t, THREE } from './runtime';
import { learn, useAnimationState } from './state';

/**
 * What the panel's fields do: show whether a channel is keyed at the frame, key it to a value, and the diamond's
 * click – a key at this frame goes, else the value shown is keyed (as in Blender).
 */

export type Status = 'none' | 'animated' | 'keyed';

export const statusOf = (tracks: Tracks | undefined | null, channel: string, frame: number): Status => {
  const track = tracks?.[channel];
  if (!track?.keys.length) {
    return 'none';
  }
  return track.keys.some((key) => Math.abs(key.frame - frame) < 1e-6) ? 'keyed' : 'animated';
};

/** keys channels of an owner ("obj:<id>", "cam:<id>", "sun", "light:<id>", "mat:<name>") to values at a frame */
export const keyValues = (owner: string, frame: number, values: Record<string, number>) => {
  const change = (tracks: Tracks) => {
    for (const [channel, value] of Object.entries(values)) {
      setKey((tracks[channel] ??= { keys: [] }), frame, value, channel);
    }
  };
  if (owner.startsWith('obj:')) {
    const instance = findInstance(Number(owner.slice(4)))?.instance;
    if (instance) {
      editObjects(t('animation.undo.key'), [instance], (animation) => {
        // a bone's turns stay within its joint's limits – about its own axes all three together, the others as shown
        if (animation.bone?.axes && ['rx', 'ry', 'rz'].some((channel) => channel in values)) {
          const shown = placementAt(instance, animation, frame);
          const kept = limitRotation(instance, animation, {
            rx: values.rx ?? shown.rx,
            ry: values.ry ?? shown.ry,
            rz: values.rz ?? shown.rz,
          });
          for (const channel of ['rx', 'ry', 'rz'] as const) {
            if (channel in values) {
              values[channel] = kept[channel];
            }
          }
        } else {
          for (const channel of Object.keys(values)) {
            values[channel] = limitChannel(instance, animation, channel, values[channel]);
          }
        }
        change(animation.tracks);
      });
    }
  } else {
    editScene(t('animation.undo.key'), (scene) => {
      const tracks = tracksOf(scene, owner);
      if (tracks) {
        change(tracks);
      }
    });
  }
  learn('keyed');
};

/** the diamond: removes the keys at this frame if there are, else keys the values shown */
export const toggleKeys = (owner: string, frame: number, values: Record<string, number>, keyed: boolean) => {
  if (!keyed) {
    keyValues(owner, frame, values);
    return;
  }
  const change = (tracks: Tracks) => {
    for (const channel of Object.keys(values)) {
      const track = tracks[channel];
      if (track) {
        removeKeyAt(track, frame);
        if (!track.keys.length) {
          delete tracks[channel];
        }
      }
    }
  };
  if (owner.startsWith('obj:')) {
    const instance = findInstance(Number(owner.slice(4)))?.instance;
    if (instance) {
      editObjects(t('animation.undo.delete'), [instance], (animation) => change(animation.tracks));
    }
  } else {
    editScene(t('animation.undo.delete'), (scene) => {
      const tracks = tracksOf(scene, owner);
      if (tracks) {
        change(tracks);
      }
    });
  }
};

/** a shape by its name in a group and everything in it – the eyes, the teeth and the head of a figure blink and smile together */
export interface ShapeRow {
  name: string;
  value: number;
  status: Status;
  instances: Instance[];
}
export const shapesIn = (group: Instance, frame: number) => {
  const rows = new Map<string, ShapeRow>();
  for (const { instance, ancestors, animation } of animatedNodes()) {
    if (instance !== group && !ancestors.includes(group)) {
      continue;
    }
    for (const shape of animation.shapes?.list ?? []) {
      const { name } = shape;
      const row = rows.get(name) ?? {
        name,
        value: shapeAmount(animation, shape, frame),
        status: statusOf(animation.tracks, `shape.${name}`, frame),
        instances: [],
      };
      row.instances.push(instance);
      rows.set(name, row);
    }
  }
  return [...rows.values()];
};

/** shows a shape stronger or weaker while its slider is dragged */
export const previewShape = ({ name, instances }: ShapeRow, value: number) => {
  for (const instance of instances) {
    shapePreviews.set(instance, { [name]: value });
  }
  showFrame(useAnimationState().frame);
};

/** how strongly a shape shows: a key at the frame if it is keyed (or every change is), else for good */
export const setShape = ({ name, instances, status }: ShapeRow, value: number, frame: number) => {
  shapePreviews.clear();
  const key = status !== 'none' || useAnimationState().autoKey;
  editObjects(t(key ? 'animation.undo.key' : 'animation.undo.shape'), instances, ({ tracks, shapes }) => {
    if (key) {
      setKey((tracks[`shape.${name}`] ??= { keys: [] }), frame, value);
    } else {
      shapes!.list.find((shape: StoredShape) => shape.name === name)!.amount = value;
    }
  });
};

/** the diamond of a shape: its key at the frame goes, else the strength shown is keyed */
export const toggleShapeKey = ({ name, instances, value, status }: ShapeRow, frame: number) =>
  editObjects(t(status === 'keyed' ? 'animation.undo.delete' : 'animation.undo.key'), instances, ({ tracks }) => {
    const track = (tracks[`shape.${name}`] ??= { keys: [] });
    if (status === 'keyed') {
      removeKeyAt(track, frame);
    } else {
      setKey(track, frame, value);
    }
    if (!track.keys.length) {
      delete tracks[`shape.${name}`];
    }
  });

/** colours as the colour field wants them and back (channels 0 … 1) */
export const toHex = (r: number, g: number, b: number) =>
  `#${[r, g, b]
    .map((part) =>
      Math.round(Math.min(1, Math.max(0, part)) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
export const fromHex = (hex: string) => {
  const part = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255;
  return { r: part(1), g: part(3), b: part(5) };
};

/** the clips of a group and all in it, or of the whole figure it belongs to: their names and the one that plays */
export const clipsIn = (group: Instance) => {
  const whole = rigRootOf(group) ?? group;
  const nodes = animatedNodes().filter(({ instance, ancestors }) => instance === whole || ancestors.includes(whole));
  const withClips = nodes.filter(({ animation }) => animation.clips);
  return {
    names: [...new Set(withClips.flatMap(({ animation }) => animation.clips!.map((clip) => clip.name)))],
    shown: withClips[0]?.animation.clip,
    keyed: nodes.some(({ animation }) => Object.values(animation.tracks).some((track) => track?.keys.length)),
    instances: nodes.length ? nodes.map(({ instance }) => instance) : [whole],
  };
};

/** a change to the clips of a group and all in it – the timeline goes along with the length of the one that plays */
const changeClips =
  (group: Instance, change: (animation: ObjectAnimation, instance: Instance, scene: SceneAnimation) => void) => (scene: SceneAnimation) => {
    const last = () => lastKey([...animatedNodes().map(({ animation }) => animation.tracks), ...scene.cameras.map(({ tracks }) => tracks)]);
    const before = last();
    const { names, shown, instances } = clipsIn(group);
    for (const instance of instances) {
      const animation = structuredClone(objectAnimation(instance)) ?? { tracks: {} };
      joinClips(animation, names, shown);
      change(animation, instance, scene);
      writeObject(instance, animation);
    }
    scene.end = endAfter(scene, before, last());
  };

/** plays another clip of a group */
export const clipChange = (group: Instance, name: string) => changeClips(group, (animation) => showClip(animation, name));

/** a new clip, which plays then – without keys or with a copy of those that played; the keys of a group without clips become one of their own */
export const clipAdded = (group: Instance, wanted?: string, copy = false) => {
  const { names, shown, keyed } = clipsIn(group);
  const base = t('animation.undo.clip');
  const own = !names.length && keyed ? [freeName(wanted ? [wanted] : [], base)] : [];
  const name = wanted ?? freeName([...names, ...own], (copy && shown?.replace(/ \d+$/, '')) || base);
  return changeClips(group, (animation) => {
    joinClips(animation, own, own[0]);
    joinClips(animation, [name], undefined);
    const keys = structuredClone(animation.tracks);
    showClip(animation, name);
    if (copy) {
      animation.tracks = keys;
    }
  });
};

/** what a channel of a group is without keys */
const restOf = (instance: Instance, animation: ObjectAnimation) => {
  const values: Record<string, number> = { ...placementOf(instance.matrix, pivotOf(instance, animation)), path: 0 };
  for (const { name, amount = 0 } of animation.shapes?.list ?? []) {
    values[`shape.${name}`] = amount;
  }
  for (const { name, weight = 1 } of animation.rig?.ik ?? []) {
    values[`ik.${name}`] = weight;
  }
  return (channel: string) => values[channel] ?? 1;
};

/**
 * What makes the second motion go on where the first one has got to, for the groups of a figure that get somewhere or
 * turn by themselves: how much their place is moved, and their keys turned the way the figure faces by then. All go as
 * the outermost one, over the ground – the height stays that of the motion.
 */
const goingOn = (instances: Instance[], from: string, to: string, range: BlendRange) => {
  const { start, fromEnd, toEnd } = range;
  const found = new Map<Instance, { shifts: Vec[]; second: Tracks }>();
  const nodes = animatedNodes()
    .filter(({ instance }) => instances.includes(instance))
    .sort((a, b) => a.ancestors.length - b.ancestors.length);
  /** of the outermost one, in the model: its way and its turn */
  let lead: { over: InstanceType<typeof THREE.Vector3>[]; turn: Matrix3 | null } | undefined;
  for (const { instance, animation, ancestors } of nodes) {
    if (ancestors.some((ancestor) => found.has(ancestor))) {
      continue;
    }
    const rest = restOf(instance, animation);
    const [first, second] = [from, to].map((clip) => tracksOfClip(animation, clip) ?? {});
    const world = new THREE.Matrix3().setFromMatrix4(chain(ancestors));
    const columns = [0, 1, 2].map((k) => new THREE.Vector3().setFromMatrix3Column(world, k).normalize().toArray());
    const axes: Matrix3 = [0, 1, 2].map((row) => columns.map((column) => column[row]));
    const back = [0, 1, 2].map((row) => columns[row]);
    const own = headingTurn(first, second, rest, range, axes);
    if (!own && !travels(first, start, fromEnd, rest) && !travels(second, start, toEnd, rest)) {
      continue;
    }
    const turn: Matrix3 | null = lead ? lead.turn && multiply(multiply(back, lead.turn), axes) : own;
    const turned = turn ? turnedTracks(second, turn, rest, start, toEnd) : second;
    lead ??= {
      over: onwardBy(first, turned, rest, range).map((shift) => new THREE.Vector3(...shift).applyMatrix3(world).setZ(0)),
      turn: own && multiply(multiply(axes, own), back),
    };
    const inside = world.clone().invert();
    const shifts = lead.over.map((shift) => shift.clone().applyMatrix3(inside).toArray() as Vec);
    found.set(instance, { shifts, second: turned });
  }
  return found;
};

/** a new clip that plays `from` and goes over into `to`, both mixed for some frames; it plays then. `onward`: a figure that walks goes on from where it is and the way it faces, else `to` stays in its place */
export const clipBlended = (group: Instance, from: string, to: string, frames: number, onward: boolean, wanted?: string) => {
  const { names, instances } = clipsIn(group);
  const both = `${from}-${to}`;
  const name = wanted ?? (names.includes(both) ? freeName(names, both) : both);
  const endOf = (clip: string) =>
    lastKey(instances.map((instance) => tracksOfClip(objectAnimation(instance) ?? { tracks: {} }, clip) ?? {}));
  const [fromEnd, toEnd] = [endOf(from), endOf(to)];
  let going: ReturnType<typeof goingOn> | undefined;
  return changeClips(group, (animation, instance, { start }) => {
    const range = { start, fromEnd: Math.max(start, fromEnd), toEnd: Math.max(start, toEnd), frames };
    // worked out once, before the first group is changed
    going ??= onward ? goingOn(instances, from, to, range) : new Map();
    const [first, asMade] = [from, to].map((clip) => tracksOfClip(animation, clip) ?? {});
    const { shifts, second = asMade } = going.get(instance) ?? {};
    const tracks = blendTracks(first, second, restOf(instance, animation), range, shifts);
    joinClips(animation, [name], undefined);
    showClip(animation, name);
    animation.tracks = tracks;
  });
};

export const clipRenamed = (group: Instance, name: string, to: string) =>
  changeClips(group, (animation) => renameClip(animation, name, to));

/** without a clip: the one beside it plays, if it did */
export const clipRemoved = (group: Instance, name: string) => {
  const { names } = clipsIn(group);
  const at = names.indexOf(name);
  return changeClips(group, (animation) => removeClip(animation, name, names[at + 1] ?? names[at - 1]));
};
