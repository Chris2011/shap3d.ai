<template>
  <div class="s3d-an">
    <p v-if="!count" class="s3d-an-hint">{{ t('animation.explode.empty') }}</p>
    <template v-else>
      <div class="s3d-an-row">{{ t('animation.explode.parts', { count }) }}</div>
      <label class="s3d-an-row s3d-an-explode">
        <span>{{ t('animation.explode.amount') }}</span>
        <input
          type="range"
          min="0"
          max="100"
          step="1"
          :value="Math.round(explode.amount * 100)"
          @input="showExplode(context, Number(($event.target as HTMLInputElement).value) / 100)"
          @keydown.stop
        />
        <span class="s3d-an-explode-value">{{ Math.round(explode.amount * 100) }} %</span>
      </label>
      <div class="s3d-an-row">
        <button class="s3d-btn" @click="animateExplode(context, 1)">{{ t('animation.explode.apart') }}</button>
        <button class="s3d-btn" @click="animateExplode(context, 0)">{{ t('animation.explode.together') }}</button>
      </div>
      <button class="s3d-btn" @click="keyExplode(context, t('animation.undo.key'))">{{ t('animation.explode.key') }}</button>
      <p class="s3d-an-hint">{{ t('animation.explode.keyHint') }}</p>
    </template>
    <p class="s3d-an-hint">{{ t('animation.explode.hint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { animateExplode, keyExplode, partsOf, showExplode, useExplode } from './exploding';
import { pluginContext, t } from './runtime';

/** The exploded view: the parts of the chosen assembly moved apart in the view – a slider, eased moves and keys. */
const context = pluginContext();
const explode = useExplode();
// the model and the selection are not reactive – the editor bumps ui.revision and ui.selRev
const count = computed(() => {
  void context.editor.ui.revision;
  void context.editor.ui.selRev;
  return explode.amount > 0 ? explode.parts : partsOf(context).length;
});
</script>
