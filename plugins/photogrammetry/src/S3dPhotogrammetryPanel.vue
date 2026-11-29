<template>
  <div class="s3d-pg">
    <div class="s3d-pg-heading">{{ t('photogrammetry.scan.title') }}</div>
    <p class="s3d-pg-hint">{{ t('photogrammetry.scan.import') }}</p>
    <p v-if="!scan" class="s3d-pg-hint s3d-pg-strong">{{ t('photogrammetry.level.select') }}</p>
    <template v-else>
      <div class="s3d-pg-row">{{ scan.name || scan.definition.name }}</div>
      <p class="s3d-pg-hint">{{ t('photogrammetry.scan.scale') }}</p>
      <button class="s3d-btn" @click="editor.setTool(LEVEL_TOOL)">{{ t('photogrammetry.level.start') }}</button>
      <p class="s3d-pg-hint">{{ t('photogrammetry.scan.fewer') }}</p>
      <!-- the app's panel "Polygons & Points" simplifies a group already -->
      <button class="s3d-btn" @click="context.panels.open('mesh')">{{ t('photogrammetry.scan.fewerOpen') }}</button>
      <label class="s3d-pg-field">
        <span>{{ t('photogrammetry.plan.height') }}</span>
        <input
          class="s3d-input"
          type="number"
          step="10"
          :value="Math.round(height * 1000)"
          @change="setHeight(($event.target as HTMLInputElement).value)"
          @keydown.stop
        />
      </label>
      <button class="s3d-btn" @click="takePlan">{{ t('photogrammetry.plan.take') }}</button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { LEVEL_TOOL } from './levelTool';
import { pluginContext, t } from './runtime';
import { floorPlan, selectedScan } from './scan';

/** Scans: how to bring one in and set its scale, the tool that levels it, and its floor plan at a height. */
const context = pluginContext();
const editor = context.editor;
// the selection is not reactive – the editor bumps ui.selRev and ui.revision
const scan = computed(() => {
  void editor.ui.selRev;
  void editor.ui.revision;
  return selectedScan(context);
});
/** the height of the floor plan's cut above the ground, in metres (a plan is cut at about 1 m) */
const height = ref(1);
const setHeight = (text: string) => {
  const millimetres = Number(text.replace(',', '.'));
  if (Number.isFinite(millimetres)) {
    height.value = millimetres / 1000;
  }
};
const takePlan = () => {
  if (scan.value && !floorPlan(context, scan.value, height.value)) {
    context.ui.toast(t('photogrammetry.plan.missed'));
  }
};
</script>
