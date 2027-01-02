<template>
  <div class="s3d-fb">
    <label class="s3d-fb-field">
      <span>{{ t('fabrication.fields.axis') }}</span>
      <select class="s3d-input" :value="state.settings.axis" @change="saveSettings(context, { axis: valueOf($event) as Axis })">
        <option v-for="axis in AXES" :key="axis" :value="axis">{{ t(`fabrication.axes.${axis}`) }}</option>
      </select>
    </label>
    <label class="s3d-fb-field">
      <span>{{ t('fabrication.fields.cross') }}</span>
      <select class="s3d-input" :value="cross" @change="saveSettings(context, { cross: valueOf($event) as Axis | '' })">
        <option value="">{{ t('fabrication.axes.none') }}</option>
        <option v-for="axis in AXES.filter((name) => name !== state.settings.axis)" :key="axis" :value="axis">
          {{ t(`fabrication.axes.${axis}`) }}
        </option>
      </select>
    </label>
    <label v-for="key in cross ? CROSS_SIZES : SIZES" :key="key" class="s3d-fb-field">
      <span>{{ t(`fabrication.fields.${key === 'spacing' && cross ? 'crossSpacing' : key}`) }}</span>
      <input
        class="s3d-input"
        type="number"
        min="0.1"
        :step="key === 'thickness' ? 0.1 : 1"
        :value="Math.round(state.settings[key] * 10000) / 10"
        @change="setSize(key, valueOf($event))"
        @keydown.stop
      />
    </label>

    <p v-if="!state.groups" class="s3d-fb-hint">{{ t('fabrication.panel.select') }}</p>
    <p v-else-if="cross && !state.plates.length" class="s3d-fb-hint">{{ t('fabrication.panel.noCross') }}</p>
    <template v-else>
      <p class="s3d-fb-summary">{{ t('fabrication.panel.summary', { plates: state.plates.length, sheets: state.layout.sheets }) }}</p>
      <div class="s3d-fb-save">
        <button class="s3d-btn" :disabled="!state.plates.length" @click="context.commands.run('export-fabrication.svg')">
          {{ t('fabrication.panel.save') }}
        </button>
        <button class="s3d-btn" :disabled="!state.plates.length" @click="context.commands.run('export-fabrication.dxf')">
          {{ t('fabrication.panel.saveDxf') }}
        </button>
      </div>
    </template>
    <p class="s3d-fb-hint">{{ cross ? t('fabrication.panel.crossHint', { count: firstStack }) : t('fabrication.panel.hint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';
import { currentPlates, saveSettings, usePreview, type FabricationSettings } from './model';
import { pluginContext, t } from './runtime';
import type { Axis } from './slicing';

/** Sections for fabrication: the axis and spacing of the cuts, the laser's bed, how many plates and sheets – and the files. */
const context = pluginContext();
const AXES: Axis[] = ['z', 'x', 'y'];
const SIZES = ['spacing', 'width', 'height', 'gap'] as const;
const CROSS_SIZES = ['spacing', 'thickness', 'width', 'height', 'gap'] as const;
const preview = usePreview();
// the model and the selection are not reactive – the editor bumps ui.revision and ui.selRev
const state = computed(() => {
  void context.editor.ui.revision;
  void context.editor.ui.selRev;
  return currentPlates(context);
});
/** the second stack's axis, '' for a single stack */
const cross = computed(() => (state.value.settings.cross === state.value.settings.axis ? '' : state.value.settings.cross));
const firstStack = computed(() => state.value.plates.filter((plate) => plate.axis === state.value.settings.axis).length);
const valueOf = (event: Event) => (event.target as HTMLInputElement | HTMLSelectElement).value;
/** sizes are typed in mm; the gap may be 0 */
const setSize = (key: keyof FabricationSettings, text: string) => {
  const millimetres = Number(text.replace(',', '.'));
  if (Number.isFinite(millimetres) && (millimetres > 0 || (key === 'gap' && millimetres === 0))) {
    saveSettings(context, { [key]: millimetres / 1000 });
  }
};
// the cuts are drawn in the model while the panel is open
onMounted(() => {
  preview.preview = true;
  context.editor.redraw();
});
onUnmounted(() => {
  preview.preview = false;
  context.editor.redraw();
});
</script>
