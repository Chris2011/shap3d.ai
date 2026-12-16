// The anatomy tool: over a human with a skeleton it draws the bones, and names the bone or – while they are shown – the
// muscle nearest to the cursor: Latin and English name, the joint a bone turns in, how much a muscle has shortened. A
// click keeps it marked, so the view can be turned around it. Everything is drawn where the pose shows it, over the view.
import type { Instance } from '../../../src/core/model';
import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import { ANATOMY_BONES, ANATOMY_JOINTS } from './anatomy';
import { humanOf } from './build';
import { boneShares, widening, type LaidStrand } from './muscles';
import { pluginContext, t, THREE } from './runtime';
import { ANIMATION_FORMAT, type BoneAnimation } from './skeleton';
import { rigged, strandsIn } from './skins';

type Matrix = InstanceType<typeof THREE.Matrix4>;
type Vector = InstanceType<typeof THREE.Vector3>;

export const ANATOMY_TOOL_ID = 'humans.anatomy';

/** something to point at: its line as shown, and what is told about it */
interface Part {
  key: string;
  line: Vector[];
  muscle: boolean;
  text: () => string[];
}

const BONE = '#e9e4d4';
const MARKED = '#ffd43b';
/** how near (px) the cursor must come */
const NEAR = 14;

/**
 * the skeleton's bone whose anatomy a bone shows: its own, or for a twist bone halfway along a limb (upperarm02) the one
 * above; null for the helpers of face and tongue
 */
const anatomyOf = (name: string) =>
  [name, name.replace('02.', '01.')].find((own) => ANATOMY_BONES.some((bone) => bone.follows === own)) ?? null;

/** the bones of the anatomy that move with a bone of the skeleton, and the joint it turns in */
const boneText = (name: string): string[] => {
  const bones = ANATOMY_BONES.filter((bone) => bone.follows === name);
  const joint = ANATOMY_JOINTS.find((entry) => entry.carrier === name);
  const more = bones.length > 2 ? [t('humans.anatomy.more', { count: bones.length - 2 })] : [];
  return [
    ...(bones.length ? bones.slice(0, 2).map(({ ta, english }) => `${ta} – ${english}`) : [name]),
    ...more,
    ...(joint ? [`${joint.ta} (${t(`humans.anatomy.kinds.${joint.kind}`)})`] : []),
  ];
};

/** every bone of the figures as shown – and their muscles while those are shown */
const partsShown = (editor: Editor): Part[] => {
  const parts: Part[] = [];
  const data = pluginContext().data;
  const figures = new Set(rigged());
  const figure = (human: Instance, world: Matrix) => {
    const places = new Map<string, Matrix>();
    const bones = (inside: Instance, at: Matrix) => {
      for (const child of inside.definition.entities.instances.values()) {
        const read = data.read<BoneAnimation>(ANIMATION_FORMAT, child);
        if (!read?.bone) {
          continue;
        }
        const { name, tail } = read.bone;
        const place = at.clone().multiply(editor.viewer.shownMatrix(child));
        places.set(name, place);
        const anatomical = anatomyOf(name);
        if (anatomical) {
          parts.push({
            key: `${human.id} ${name}`,
            line: [read.pivot ?? [0, 0, 0], tail].map((point) => new THREE.Vector3(...point).applyMatrix4(place)),
            muscle: false,
            text: () => boneText(anatomical),
          });
        }
        bones(child, place);
      }
    };
    bones(human, world);
    if (!humanOf(human)?.muscles) {
      return;
    }
    const strands = strandsIn(human.definition.entities);
    strands.forEach((strand, index) => {
      const line = strand.middles.map((middle, ring) => {
        const point = new THREE.Vector3();
        for (const [bone, weight] of boneShares(strand.bones, ring)) {
          point.addScaledVector(new THREE.Vector3(...middle).applyMatrix4(places.get(bone) ?? world), weight);
        }
        return point;
      });
      parts.push({ key: `${human.id} muscle ${index}`, line, muscle: true, text: () => muscleText(strand, places, world) });
    });
  };
  const walk = (instances: Iterable<Instance>, at: Matrix) => {
    for (const instance of instances) {
      const place = at.clone().multiply(editor.viewer.shownMatrix(instance));
      if (figures.has(instance)) {
        figure(instance, place);
      } else {
        walk(instance.definition.entities.instances.values(), place);
      }
    }
  };
  walk(editor.model.root.instances.values(), new THREE.Matrix4());
  return parts;
};

const muscleText = (strand: LaidStrand, places: Map<string, Matrix>, world: Matrix): string[] => {
  const inverse = world.clone().invert();
  const wider = widening(strand, (bone) => {
    const place = places.get(bone);
    return place && inverse.clone().multiply(place).elements;
  });
  // its width goes with the root of its length (see widening)
  const percent = Math.round(100 / (1 + wider) ** 2);
  return [`${strand.ta} – ${strand.english}`, `${t(`humans.anatomy.${strand.side}`)} · ${t('humans.anatomy.length', { percent })}`];
};

export const createAnatomyTool = (editor: Editor) => {
  const Base = pluginContext().classes.Tool;
  return new (class AnatomyTool extends Base {
    id = ANATOMY_TOOL_ID;
    name = 'humans.anatomy.tool';
    cursor = 'help';
    private marked: string | null = null;

    status() {
      return t('humans.anatomy.status');
    }

    deactivate() {
      this.marked = null;
    }

    cancel() {
      this.marked = null;
    }

    busy() {
      return !!this.marked;
    }

    onMove() {
      editor.viewer.needsRender = true;
    }

    /** the part nearest to a place in the view; of two as near, the one in front */
    private partAt(parts: Part[], x: number, y: number) {
      const cursor = new THREE.Vector2(x, y);
      let best: Part | null = null;
      let bestScore = NEAR;
      for (const part of parts) {
        for (let k = 0; k < part.line.length - 1; k++) {
          const [from, to] = [editor.viewer.project(part.line[k]), editor.viewer.project(part.line[k + 1])];
          if (!from.visible || !to.visible) {
            continue;
          }
          const a = new THREE.Vector2(from.x, from.y);
          const span = new THREE.Vector2(to.x, to.y).sub(a);
          const at = Math.max(0, Math.min(1, cursor.clone().sub(a).dot(span) / (span.lengthSq() || 1)));
          const distance = cursor.distanceTo(a.add(span.multiplyScalar(at)));
          // 10 cm nearer to the eye weigh as much as 4 px nearer to the cursor; muscles lie over bones
          const depth = part.line[k]
            .clone()
            .lerp(part.line[k + 1], at)
            .distanceTo(editor.viewer.rig.camera.position);
          const score = distance + depth * 40 - (part.muscle ? 4 : 0);
          if (distance < NEAR && (!best || score < bestScore)) {
            best = part;
            bestScore = score;
          }
        }
      }
      return best;
    }

    onDown(event: PEvt) {
      this.marked = this.partAt(partsShown(editor), event.x, event.y)?.key ?? null;
      editor.viewer.needsRender = true;
    }

    draw(overlay: Overlay) {
      const parts = partsShown(editor);
      for (const part of parts) {
        if (!part.muscle) {
          overlay.line(part.line[0], part.line[1], BONE, 2.5);
        }
      }
      const marked = parts.find((part) => part.key === this.marked);
      const pointed = this.partAt(parts, editor.mouse.x, editor.mouse.y);
      for (const part of new Set([marked, pointed])) {
        if (part) {
          overlay.polyline(part.line, MARKED, 5);
        }
      }
      const told = pointed ?? marked;
      if (told) {
        const middle = told.line[Math.floor((told.line.length - 1) / 2)]
          .clone()
          .lerp(told.line[Math.ceil((told.line.length - 1) / 2)], 0.5);
        told.text().forEach((line, k) =>
          overlay.text(middle, line, {
            color: '#fff',
            background: 'rgba(20, 24, 30, 0.85)',
            align: 'left',
            offsetX: 22,
            offsetY: k * 18,
          }),
        );
      }
    }
  })(editor);
};
