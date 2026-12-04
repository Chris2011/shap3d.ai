<template>
  <!-- the sketch's conditions as the outline runs: lengths to change, the others to read; each can go -->
  <div v-for="item in items" :key="item.index" class="s3d-row">
    <span class="s3d-label">{{ item.label }}</span>
    <S3dTextInput
      v-if="item.length !== undefined"
      :model-value="editor.fmt(item.length)"
      :aria-label="item.label"
      @change="setSide(item.index, $event)"
      @keydown.stop
    />
    <span v-else class="flex-1" />
    <S3dButton small :title="t('procedures.sketchRemove')" :aria-label="t('procedures.sketchRemove')" @click="remove(item.index)">
      ✕
    </S3dButton>
  </div>

  <!-- a new condition: what, and on which side(s) – the numbers stand inside the sides in the view -->
  <div class="s3d-row">
    <span class="s3d-label">{{ t('procedures.sketchAddKind') }}</span>
    <S3dSelect v-model="kind" class="min-w-0 flex-1" :aria-label="t('procedures.sketchAddKind')">
      <option v-for="each in kinds" :key="each" :value="each">{{ t(`procedures.sketchKinds.${each}`) }}</option>
    </S3dSelect>
  </div>
  <div v-if="ofLoop" class="s3d-row">
    <span class="s3d-label">{{ t('procedures.sketchLoopOf') }}</span>
    <S3dSelect v-model="loop" class="min-w-0 flex-1" :aria-label="t('procedures.sketchLoopOf')">
      <option v-for="each in loopChoices" :key="each.value" :value="String(each.value)">{{ each.label }}</option>
    </S3dSelect>
    <S3dButton small @click="add">{{ t('procedures.sketchAdd') }}</S3dButton>
  </div>
  <!-- the outline corner a place is measured from – its number stands at the corner in the view -->
  <div v-if="ofLoop && kind !== 'circle'" class="s3d-row">
    <span class="s3d-label">{{ t('procedures.sketchFromCorner') }}</span>
    <S3dSelect v-model="corner" class="w-14 shrink-0" :aria-label="t('procedures.sketchFromCorner')">
      <option v-for="(point, at) in loopsOf(sketch)[0]" :key="point" :value="String(point)">{{ at + 1 }}</option>
    </S3dSelect>
  </div>
  <div v-else class="s3d-row">
    <span class="s3d-label">{{ t(paired ? 'procedures.sketchSides' : 'procedures.sketchSideOf') }}</span>
    <S3dSelect v-model="first" class="w-14 shrink-0" :aria-label="t('procedures.sketchSide', { number: '' })">
      <option v-for="(_, line) in sketch.lines" :key="line" :value="String(line)">{{ line + 1 }}</option>
    </S3dSelect>
    <S3dSelect v-if="paired" v-model="second" class="w-14 shrink-0" :aria-label="t('procedures.sketchSide', { number: '' })">
      <option v-for="(_, line) in sketch.lines" :key="line" :value="String(line)">{{ line + 1 }}</option>
    </S3dSelect>
    <S3dSelect v-if="kind === 'tangent'" v-model="arc" class="min-w-0 flex-1" :aria-label="t('procedures.sketchArc', { number: '' })">
      <option v-for="(centre, at) in arcCentres" :key="centre" :value="String(centre)">
        {{ t('procedures.sketchArc', { number: at + 1 }) }}
      </option>
    </S3dSelect>
    <S3dButton small @click="add">{{ t('procedures.sketchAdd') }}</S3dButton>
  </div>

  <div class="s3d-row">
    <span class="s3d-label" />
    <S3dButton small @click="runCommand(editor, 'editSketch')">{{ t('commands.editSketch') }}</S3dButton>
  </div>
  <div class="s3d-row">
    <span class="s3d-label">{{ t('procedures.sketchHeight') }}</span>
    <S3dTextInput
      :model-value="lengthText('height', 0)"
      :aria-label="t('procedures.sketchHeight')"
      @change="setLength('height', $event, false)"
      @keydown.stop
    />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import S3dButton from '../../ui/S3dButton.vue';
import S3dSelect from '../../ui/S3dSelect.vue';
import S3dTextInput from '../../ui/S3dTextInput.vue';
import { parseLength } from '../../../core/units';
import {
  arcCentresOf,
  centreOf,
  isArc,
  loopConstraint,
  loopsOf,
  tangentConstraint,
  withConstraint,
  withLength,
  withoutConstraint,
  type Sketch,
  type SketchConstraint,
} from '../../../core/sketch';
import { runCommand } from '../../../engine/commands';
import { useProcedureParams } from '../../../composables/useProcedureParams';
import { valueOf } from '../../../utils/inputEvent';
import { t } from '../../../i18n';

/** A dimensioned sketch: its conditions – lengths to change, any to take away, new ones to set – and its height. */
const { editor, procedure, setParams, setLength, lengthText } = useProcedureParams();
const sketch = computed(() => JSON.parse(String(procedure.value!.params.sketch)) as Sketch);
const save = (next: Sketch) => setParams({ sketch: JSON.stringify(next) });

const sideLength = (line: number) => {
  const [a, b] = sketch.value.lines[line].map((point) => sketch.value.points[point]);
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
};

/** the centres of the arcs, in order: an arc's number */
const arcCentres = computed(() => arcCentresOf(sketch.value));

/** each condition in words: "Side 2", "Side 1 horizontal", "Sides 1 and 3 parallel", "Point 1 fixed" */
const items = computed(() =>
  sketch.value.constraints.flatMap((constraint, index): { index: number; label: string; length?: number }[] => {
    // the conditions that keep a circle round belong to its diameter, not listed one by one
    if ('quiet' in constraint && constraint.quiet) {
      return [];
    }
    // an arc by its number (in the order of their centres): its radius, the sides it is tangent to
    if (constraint.kind === 'tangent' || (constraint.kind === 'circle' && isArc(sketch.value, constraint))) {
      const arc = arcCentres.value.indexOf(constraint.centre) + 1;
      return constraint.kind === 'tangent'
        ? [{ index, label: t('procedures.sketchConditions.tangent', { arc, a: constraint.line + 1 }), length: undefined }]
        : [{ index, label: t('procedures.sketchConditions.arc', { arc }), length: constraint.value }];
    }
    if (constraint.kind === 'circle') {
      const hole = (sketch.value.holes ?? []).findIndex((loop) => loop.includes(constraint.points[0])) + 1;
      const label = hole ? t('procedures.sketchConditions.circle', { hole }) : t('procedures.sketchConditions.circleOutline');
      return [{ index, label, length: constraint.value * 2 }];
    }
    if (constraint.kind === 'length') {
      return [{ index, label: t('procedures.sketchSide', { number: constraint.line + 1 }), length: constraint.value }];
    }
    if (constraint.kind === 'distanceX' || constraint.kind === 'distanceY') {
      // a hole's place, named by the hole: "Hole 1 across", "Hole 1 up"
      const hole =
        (sketch.value.holes ?? []).findIndex(
          (loop) => loop.includes(constraint.points[1]) || centreOf(sketch.value, loop) === constraint.points[1],
        ) + 1;
      return [
        {
          index,
          label: t(`procedures.sketchConditions.${constraint.kind}`, {
            hole,
            corner: loopsOf(sketch.value)[0].indexOf(constraint.points[0]) + 1,
          }),
          length: Math.abs(constraint.value),
        },
      ];
    }
    const params =
      constraint.kind === 'fixed'
        ? { a: constraint.point + 1 }
        : 'lines' in constraint
          ? { a: constraint.lines[0] + 1, b: constraint.lines[1] + 1 }
          : 'line' in constraint
            ? { a: constraint.line + 1 }
            : {};
    return [{ index, label: t(`procedures.sketchConditions.${constraint.kind}`, params), length: undefined }];
  }),
);

/** a new length: the sketch solved again – back to the old value when it cannot be (a side longer than the others allow) */
const setSide = (index: number, event: Event) => {
  const old = (sketch.value.constraints[index] as { value: number }).value;
  const value = parseLength(valueOf(event).trim(), editor.model.settings.units);
  // a distance keeps its direction (the hole stays on the side of the corner it lies on); a circle takes half: its radius
  const circle = sketch.value.constraints[index].kind === 'circle' && !isArc(sketch.value, sketch.value.constraints[index]);
  const signed = value == null ? value : circle ? value / 2 : old < 0 ? -value : value;
  const solved = value != null && value > 0 ? withLength(sketch.value, index, signed!) : null;
  if (!solved) {
    if (value != null && value > 0) {
      editor.toast(t('procedures.errors.sketchImpossible'));
    }
    (event.target as HTMLInputElement).value = editor.fmt(Math.abs(old) * (circle ? 2 : 1));
    return;
  }
  save(solved);
};

const remove = (index: number) => save(withoutConstraint(sketch.value, index));

/** the loops a hole's place or a diameter can be set on: every hole for a place, every round loop for a diameter */
const loopsFor = (wanted: 'place' | 'circle') =>
  loopsOf(sketch.value).flatMap((corners, index) =>
    (wanted === 'place' ? index > 0 : centreOf(sketch.value, corners) !== null)
      ? [{ value: index, label: index ? t('procedures.sketchHole', { number: index }) : t('procedures.sketchOutline') }]
      : [],
  );
type Kind = Exclude<SketchConstraint['kind'], 'fixed'>;
const kinds = computed<Kind[]>(() => [
  'length',
  'horizontal',
  'vertical',
  'parallel',
  'perpendicular',
  'equal',
  ...(loopsFor('place').length ? (['distanceX', 'distanceY'] as const) : []),
  ...(loopsFor('circle').length ? (['circle'] as const) : []),
  ...(arcCentres.value.length ? (['tangent'] as const) : []),
]);
const kind = ref<Kind>('length');
const first = ref('0');
const second = ref('1');
const loop = ref('');
const corner = ref('0');
const arc = ref('');
// the first arc, and again when the arcs change
watch(arcCentres, (centres) => (arc.value = centres.map(String).includes(arc.value) ? arc.value : String(centres[0] ?? '')), {
  immediate: true,
});
const paired = computed(() => kind.value === 'parallel' || kind.value === 'perpendicular' || kind.value === 'equal');
const ofLoop = computed(() => kind.value === 'distanceX' || kind.value === 'distanceY' || kind.value === 'circle');
const loopChoices = computed(() => loopsFor(kind.value === 'circle' ? 'circle' : 'place'));
// the first loop that fits whenever the kind changes
watch(
  loopChoices,
  (choices) => (loop.value = choices.some(({ value }) => String(value) === loop.value) ? loop.value : String(choices[0]?.value ?? '')),
  {
    immediate: true,
  },
);

/** the condition chosen, on the sides (or the loop) chosen – refused with a word when it follows already or cannot hold */
const add = () => {
  const [a, b] = [Number(first.value), Number(second.value)];
  if (paired.value && a === b) {
    editor.toast(t('procedures.errors.sketchSameSide'));
    return;
  }
  const constraint: SketchConstraint | null =
    kind.value === 'tangent'
      ? tangentConstraint(sketch.value, a, Number(arc.value))
      : kind.value === 'distanceX' || kind.value === 'distanceY' || kind.value === 'circle'
        ? loopConstraint(sketch.value, kind.value, Number(loop.value), Number(corner.value))
        : kind.value === 'length'
          ? { kind: 'length', line: a, value: sideLength(a) }
          : kind.value === 'horizontal' || kind.value === 'vertical'
            ? { kind: kind.value, line: a }
            : { kind: kind.value, lines: [a, b] };
  if (!constraint) {
    editor.toast(t('procedures.errors.sketchNotOnArc'));
    return;
  }
  const result = withConstraint(sketch.value, constraint);
  if (typeof result === 'string') {
    editor.toast(t(result === 'redundant' ? 'procedures.errors.sketchRedundant' : 'procedures.errors.sketchConflict'));
    return;
  }
  save(result);
};
</script>
