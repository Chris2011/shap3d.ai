<template>
  <!-- the sketch's lengths, side by side as the outline runs; changing one keeps the others and every square corner -->
  <div v-for="length in lengths" :key="length.index" class="s3d-row">
    <span class="s3d-label">{{ t('procedures.sketchSide', { number: length.line + 1 }) }}</span>
    <S3dTextInput
      :model-value="editor.fmt(length.value)"
      :aria-label="t('procedures.sketchSide', { number: length.line + 1 })"
      @change="setSide(length.index, $event)"
      @keydown.stop
    />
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
import { computed } from 'vue';
import S3dTextInput from '../../ui/S3dTextInput.vue';
import { parseLength } from '../../../core/units';
import { withLength, type Sketch } from '../../../core/sketch';
import { useProcedureParams } from '../../../composables/useProcedureParams';
import { valueOf } from '../../../utils/inputEvent';
import { t } from '../../../i18n';

/** A dimensioned sketch: a field for each length it holds, and how far its face is pulled up. */
const { editor, procedure, setParams, setLength, lengthText } = useProcedureParams();
const sketch = computed(() => JSON.parse(String(procedure.value!.params.sketch)) as Sketch);
const lengths = computed(() =>
  sketch.value.constraints.flatMap((constraint, index) =>
    constraint.kind === 'length' ? [{ index, line: constraint.line, value: constraint.value }] : [],
  ),
);

/** a new length: the sketch solved again – back to the old value when it cannot be (a side longer than the others allow) */
const setSide = (index: number, event: Event) => {
  const old = lengths.value.find((length) => length.index === index)!.value;
  const value = parseLength(valueOf(event).trim(), editor.model.settings.units);
  const solved = value != null && value > 0 ? withLength(sketch.value, index, value) : null;
  if (!solved) {
    if (value != null && value > 0) {
      editor.toast(t('procedures.errors.sketchImpossible'));
    }
    (event.target as HTMLInputElement).value = editor.fmt(old);
    return;
  }
  setParams({ sketch: JSON.stringify(solved) });
};
</script>
