<template>
  <label class="s3d-check">
    <input type="checkbox" :checked="drill.pocket" @change="drill.pocket = ($event.target as HTMLInputElement).checked" />
    {{ t('woodshop.drill.pocket') }}
  </label>
  <label v-for="key in drill.pocket ? (['spacing'] as const) : SIZES" :key="key" class="s3d-ws-field">
    <span>{{ t(`woodshop.drill.${key}`) }}</span>
    <input
      class="s3d-input"
      type="number"
      min="0"
      step="1"
      :value="Math.round(drill[key] * 10000) / 10"
      @change="setSize(key, ($event.target as HTMLInputElement).value)"
      @keydown.stop
    />
  </label>
  <label class="s3d-ws-field">
    <span>{{ t('woodshop.drill.count') }}</span>
    <input
      class="s3d-input"
      type="number"
      min="1"
      max="50"
      step="1"
      :value="drill.count"
      @change="setCount(($event.target as HTMLInputElement).value)"
      @keydown.stop
    />
  </label>
  <label v-if="drill.count > 1 && !drill.pocket" class="s3d-ws-field">
    <span>{{ t('woodshop.drill.along') }}</span>
    <select
      class="s3d-input"
      :value="drill.along"
      @change="drill.along = ($event.target as HTMLSelectElement).value as DrillSettings['along']"
    >
      <option value="length">{{ t('woodshop.drill.alongLength') }}</option>
      <option value="width">{{ t('woodshop.drill.alongWidth') }}</option>
    </select>
  </label>
  <div class="s3d-ws-presets">
    <button v-for="preset in PRESETS" :key="preset.id" class="s3d-btn" @click="Object.assign(drill, preset.settings)">
      {{ t(`woodshop.drill.presets.${preset.id}`) }}
    </button>
  </div>
  <button class="s3d-btn" @click="editor.setTool(DRILL_TOOL)">{{ t('woodshop.drill.start') }}</button>
  <p class="s3d-ws-hint">{{ t('woodshop.drill.hint') }}</p>
  <p v-if="drill.pocket" class="s3d-ws-hint">{{ t('woodshop.drill.pocketNote') }}</p>
</template>

<script setup lang="ts">
import { useDrillSettings } from './drill';
import { DRILL_TOOL } from './drillTool';
import type { DrillSettings } from './drilling';
import { pluginContext, t } from './runtime';

/** Drilling: the size, depth and row of the next holes, and the drill that makes them. */
const editor = pluginContext().editor;
const drill = useDrillSettings();
const SIZES = ['diameter', 'depth', 'spacing'] as const;
/** common holes: a dowel, a row of shelf-pin holes in the 32 mm system, a hinge cup */
const PRESETS: { id: string; settings: Partial<DrillSettings> }[] = [
  { id: 'dowel', settings: { diameter: 0.008, depth: 0.012, count: 1, pocket: false } },
  { id: 'shelfPins', settings: { diameter: 0.005, depth: 0.012, count: 10, spacing: 0.032, along: 'length', pocket: false } },
  { id: 'hingeCup', settings: { diameter: 0.035, depth: 0.0125, count: 1, pocket: false } },
];

/** sizes are typed in mm */
const setSize = (key: (typeof SIZES)[number], text: string) => {
  const millimetres = Number(text.replace(',', '.'));
  if (Number.isFinite(millimetres) && millimetres > 0) {
    drill[key] = millimetres / 1000;
  }
};
const setCount = (text: string) => {
  const count = Math.round(Number(text));
  if (Number.isFinite(count) && count >= 1) {
    drill.count = Math.min(50, count);
  }
};
</script>
