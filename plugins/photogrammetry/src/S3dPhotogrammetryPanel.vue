<template>
  <div class="s3d-pg">
    <div class="s3d-pg-heading">{{ t('photogrammetry.match.title') }}</div>
    <p class="s3d-pg-hint">{{ t('photogrammetry.match.hint') }}</p>
    <label class="s3d-btn s3d-pg-file">
      {{ t(matchState.loaded ? 'photogrammetry.match.other' : 'photogrammetry.match.choose') }}
      <input type="file" accept="image/png,image/jpeg,image/webp" hidden @change="choosePhoto" />
    </label>
    <template v-if="matchState.loaded">
      <p v-if="!matchState.solved" class="s3d-pg-hint s3d-pg-strong">{{ t('photogrammetry.match.unsolved') }}</p>
      <button class="s3d-btn" @click="editor.setTool(MATCH_TOOL)">{{ t('photogrammetry.match.edit') }}</button>
      <label class="s3d-pg-field">
        <span>{{ t('photogrammetry.match.length') }}</span>
        <input
          class="s3d-input"
          type="number"
          step="100"
          min="1"
          :value="Math.round(matchState.length * 1000)"
          @change="setLength(($event.target as HTMLInputElement).value)"
          @keydown.stop
        />
      </label>
      <label class="s3d-pg-field">
        <span>{{ t('photogrammetry.match.opacity') }}</span>
        <input type="range" min="0.1" max="1" step="0.05" v-model.number="matchState.opacity" @input="editor.redraw()" />
      </label>
      <button class="s3d-btn" :disabled="!matchState.solved" @click="takeColours">{{ t('photogrammetry.match.colours') }}</button>
      <button class="s3d-btn" @click="removePhoto(editor)">{{ t('photogrammetry.match.remove') }}</button>
    </template>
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
import { MATCH_TOOL } from './matchTool';
import { applyMatch, loadPhoto, removePhoto, saveMatch, useMatchState } from './matchPhoto';
import { photoOnFaces } from './photoTexture';
import { pluginContext, t } from './runtime';
import { floorPlan, selectedScan } from './scan';

/** Scans: how to bring one in and set its scale, the tool that levels it, and its floor plan at a height. */
const context = pluginContext();
const editor = context.editor;
const matchState = useMatchState();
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
const choosePhoto = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    return;
  }
  await loadPhoto(editor, file).catch(() => context.ui.toast(t('photogrammetry.match.unreadable', { name: file.name })));
  editor.setTool(MATCH_TOOL);
};
/** the known length along red, typed in millimetres */
const setLength = (text: string) => {
  const millimetres = Number(text.replace(',', '.'));
  if (millimetres > 0) {
    matchState.length = millimetres / 1000;
    applyMatch(editor);
    saveMatch(editor);
  }
};
/** the photo's colours onto the selected faces */
const takeColours = () => {
  if (!photoOnFaces(editor, t('photogrammetry.match.material'))) {
    context.ui.toast(t('photogrammetry.match.noFaces'));
  }
};
const takePlan = () => {
  if (scan.value && !floorPlan(context, scan.value, height.value)) {
    context.ui.toast(t('photogrammetry.plan.missed'));
  }
};
</script>
