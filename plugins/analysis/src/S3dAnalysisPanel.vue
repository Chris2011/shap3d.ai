<template>
  <div class="s3d-an">
    <div class="s3d-an-modes">
      <button
        v-for="mode in MODES"
        :key="mode"
        class="s3d-btn"
        :class="{ 's3d-an-on': state.mode === mode }"
        :aria-pressed="state.mode === mode"
        @click="set({ mode })"
      >
        {{ t(`analysis.modes.${mode}`) }}
      </button>
    </div>
    <p class="s3d-an-hint">{{ t(`analysis.hints.${state.mode}`) }}</p>
    <template v-if="state.mode === 'draft'">
      <label class="s3d-an-field">
        <span>{{ t('analysis.draft.pull') }}</span>
        <select class="s3d-input" :value="state.pull" @change="set({ pull: ($event.target as HTMLSelectElement).value as Axis })">
          <option v-for="axis in AXES" :key="axis" :value="axis">{{ t(`analysis.axes.${axis}`) }}</option>
        </select>
      </label>
      <label class="s3d-an-field">
        <span>{{ t('analysis.draft.least') }}</span>
        <input
          class="s3d-input"
          type="number"
          min="0"
          max="45"
          step="0.5"
          :value="state.least"
          @change="setNumber('least', $event)"
          @keydown.stop
        />
      </label>
      <ul class="s3d-an-legend">
        <li><i :style="swatch(DRAFT_COLOURS.along)" />{{ t('analysis.draft.along', { degrees: state.least }) }}</li>
        <li><i :style="swatch(DRAFT_COLOURS.against)" />{{ t('analysis.draft.against', { degrees: state.least }) }}</li>
        <li><i :style="swatch(DRAFT_COLOURS.short)" />{{ t('analysis.draft.short', { degrees: state.least }) }}</li>
      </ul>
    </template>
    <label v-else-if="state.mode === 'zebra'" class="s3d-an-field">
      <span>{{ t('analysis.zebra.stripes') }}</span>
      <input
        class="s3d-input"
        type="number"
        min="2"
        max="40"
        step="1"
        :value="state.stripes"
        @change="setNumber('stripes', $event)"
        @keydown.stop
      />
    </label>
    <template v-else-if="state.mode === 'bend'">
      <div class="s3d-an-ramp" />
      <div class="s3d-an-scale">
        <span>0°</span><span>≥ {{ BEND_FULL }}°</span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { DRAFT_COLOURS, type Colour } from './analysisMath';
import { BEND_FULL, rebuild, useAnalysisState, type AnalysisMode, type Axis } from './overlay';
import { pluginContext, t } from './runtime';

/** Analysis views: which one, and its settings – the view follows at once. */
const editor = pluginContext().editor;
const state = useAnalysisState();
const MODES: AnalysisMode[] = ['off', 'draft', 'zebra', 'bend'];
const AXES: Axis[] = ['z', 'x', 'y'];

const set = (change: Partial<typeof state>) => {
  Object.assign(state, change);
  rebuild(editor);
};
const setNumber = (key: 'least' | 'stripes', event: Event) => {
  const value = Number((event.target as HTMLInputElement).value.replace(',', '.'));
  if (Number.isFinite(value) && value >= 0) {
    set({ [key]: value });
  }
};
const swatch = ([r, g, b]: Colour) => ({ background: `rgb(${r * 255} ${g * 255} ${b * 255})` });
</script>
