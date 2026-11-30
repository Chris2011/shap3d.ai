<template>
  <template v-if="holes.length && spec">
    <div v-if="holes.length > 1" class="s3d-row">
      <span class="s3d-label">{{ t('holes.panel.hole') }}</span>
      <S3dSelect :model-value="String(chosen)" @update:model-value="picked = Number($event)">
        <option v-for="(hole, index) in holes" :key="hole.id" :value="String(index)">{{ hole.definition.name }}</option>
      </S3dSelect>
    </div>
    <div class="s3d-row">
      <span class="s3d-label">{{ t('holes.panel.thread') }}</span>
      <S3dSelect :model-value="spec.thread ?? ''" @update:model-value="setThread">
        <option value="">–</option>
        <option v-for="thread in THREADS" :key="thread" :value="thread">{{ thread }}</option>
      </S3dSelect>
    </div>
    <div v-if="!spec.thread" class="s3d-row">
      <span class="s3d-label">{{ t('holes.panel.diameter') }}</span>
      <S3dTextInput :model-value="editor.fmt(spec.diameter)" @change="setLength('diameter', $event)" @keydown.stop />
    </div>
    <S3dCheckbox :model-value="spec.depth == null" @update:model-value="setThrough">{{ t('holes.panel.through') }}</S3dCheckbox>
    <div v-if="spec.depth != null" class="s3d-row">
      <span class="s3d-label">{{ t('holes.panel.depth') }}</span>
      <S3dTextInput :model-value="editor.fmt(spec.depth)" @change="setLength('depth', $event)" @keydown.stop />
    </div>
    <div class="s3d-row">
      <span class="s3d-label">{{ t('holes.panel.head') }}</span>
      <S3dSelect :model-value="spec.head" @update:model-value="setHead($event as HoleSpec['head'])">
        <option value="none">{{ t('holes.panel.none') }}</option>
        <option value="countersink">{{ t('holes.panel.countersink') }}</option>
        <option value="counterbore">{{ t('holes.panel.counterbore') }}</option>
      </S3dSelect>
    </div>
    <template v-if="spec.head !== 'none'">
      <div class="s3d-row">
        <span class="s3d-label">{{ t('holes.panel.headDiameter') }}</span>
        <S3dTextInput :model-value="editor.fmt(spec.headDiameter)" @change="setLength('headDiameter', $event)" @keydown.stop />
      </div>
      <div v-if="spec.head === 'counterbore'" class="s3d-row">
        <span class="s3d-label">{{ t('holes.panel.headDepth') }}</span>
        <S3dTextInput :model-value="editor.fmt(spec.headDepth)" @change="setLength('headDepth', $event)" @keydown.stop />
      </div>
    </template>
  </template>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import S3dCheckbox from '../../ui/S3dCheckbox.vue';
import S3dSelect from '../../ui/S3dSelect.vue';
import S3dTextInput from '../../ui/S3dTextInput.vue';
import { THREAD_CORES, type HoleSpec } from '../../../core/holes';
import { parseLength } from '../../../core/units';
import { changeHole, drilledHoles, holeSpecOf } from '../../../engine/commands/holes';
import { inputValue, useProcedureParams } from '../../../composables/useProcedureParams';
import { useSelection } from '../../../composables/useModel';
import { t } from '../../../i18n';

/** The drilled holes of a group with holes: thread or diameter, depth or through, countersink or counterbore of one. */
const { editor, instance } = useProcedureParams();
const THREADS = Object.keys(THREAD_CORES);
const holes = useSelection(() => (instance.value ? drilledHoles(instance.value) : []));
const picked = ref(0);
const chosen = computed(() => Math.min(picked.value, Math.max(0, holes.value.length - 1)));
const hole = computed(() => holes.value[chosen.value]);
const spec = computed(() => (hole.value ? holeSpecOf(hole.value) : null));

/** the hole built again with these changes – a head not wider than the hole is left out */
const change = (patch: Partial<HoleSpec>) => {
  if (!instance.value || !hole.value || !spec.value) {
    return;
  }
  const next = { ...spec.value, ...patch };
  if (next.head !== 'none' && next.headDiameter <= next.diameter) {
    next.headDiameter = Math.round(next.diameter * 2 * 10000) / 10000;
  }
  changeHole(editor, instance.value, hole.value, next);
};
const setThread = (thread: string) =>
  change(thread ? { thread, diameter: THREAD_CORES[thread] } : { thread: undefined, diameter: spec.value!.diameter });
const setThrough = (through: boolean) => change({ depth: through ? null : (spec.value!.headDepth || 0) + 0.01 });
/** a new head starts twice as wide as the hole (a counterbore half as deep as wide) */
const setHead = (head: HoleSpec['head']) =>
  change({ head, headDiameter: spec.value!.diameter * 2, headDepth: head === 'counterbore' ? spec.value!.diameter : 0 });
/** a length typed in the model's units – back to the old value when it is no length above 0 */
const setLength = (key: 'diameter' | 'depth' | 'headDiameter' | 'headDepth', event: Event) => {
  const length = parseLength(inputValue(event).trim(), editor.model.settings.units);
  if (length != null && length > 0) {
    change({ [key]: length, ...(key === 'diameter' ? { thread: undefined } : {}) });
  } else {
    (event.target as HTMLInputElement).value = editor.fmt(Number(spec.value?.[key] ?? 0));
  }
};
</script>
