<template>
  <div class="s3d-decal">
    <p class="s3d-decal-hint">{{ t('decals.hint') }}</p>
    <label class="s3d-btn s3d-decal-file">
      {{ t(state.name ? 'decals.other' : 'decals.choose') }}
      <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden @change="choose" />
    </label>
    <template v-if="state.name">
      <div class="s3d-decal-row">{{ state.name }}</div>
      <label class="s3d-decal-field">
        <span>{{ t('decals.width') }}</span>
        <input
          class="s3d-input"
          type="number"
          step="10"
          min="1"
          :value="Math.round(state.width * 1000)"
          @change="setWidth(($event.target as HTMLInputElement).value)"
          @keydown.stop
        />
      </label>
      <p class="s3d-decal-hint">{{ t('decals.height', { height: Math.round(state.width * state.aspect * 1000) }) }}</p>
      <label class="s3d-decal-field">
        <span>{{ t('decals.turn') }}</span>
        <input
          class="s3d-input"
          type="number"
          step="15"
          :value="state.turn"
          @change="setTurn(($event.target as HTMLInputElement).value)"
          @keydown.stop
        />
      </label>
      <button class="s3d-btn" @click="editor.setTool(DECAL_TOOL)">{{ t('decals.place') }}</button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { readDecal } from './bake';
import { DECAL_TOOL, setDecal, useDecalState } from './decalTool';
import { pluginContext, t } from './runtime';

/** Decals: a picture to put on, its size and turn, and the tool that puts it on. */
const context = pluginContext();
const editor = context.editor;
const state = useDecalState();

const choose = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) {
    return;
  }
  try {
    setDecal(await readDecal(file, file.name.replace(/\.[^.]+$/, '') || t('decals.name')));
    editor.setTool(DECAL_TOOL);
  } catch {
    context.ui.toast(t('decals.unreadable', { name: file.name }));
  }
};
/** typed in millimetres */
const setWidth = (text: string) => {
  const millimetres = Number(text.replace(',', '.'));
  if (millimetres > 0) {
    state.width = millimetres / 1000;
    editor.redraw();
  }
};
const setTurn = (text: string) => {
  const degrees = Number(text.replace(',', '.'));
  if (Number.isFinite(degrees)) {
    state.turn = degrees;
    editor.redraw();
  }
};
</script>
