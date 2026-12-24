<template>
  <!-- the shapes of the selected group and all in it (morph targets, blend shapes): a slider and a key diamond each -->
  <section v-if="rows.length" class="s3d-an-section">
    <div class="s3d-an-heading">
      <span>{{ t('animation.shapes.title') }}</span>
    </div>
    <div class="s3d-an-shapes">
      <div v-for="row in rows" :key="row.name" class="s3d-an-row s3d-an-explode">
        <button
          type="button"
          class="s3d-an-diamond"
          :class="{ keyed: row.status === 'keyed', animated: row.status === 'animated' }"
          :aria-label="row.status === 'keyed' ? t('animation.field.unkey') : t('animation.field.key')"
          :title="row.status === 'keyed' ? t('animation.field.unkey') : t('animation.field.key')"
          @click="toggleShapeKey(row, frame)"
        ></button>
        <span class="s3d-an-name s3d-an-grow" :title="row.name">{{ row.name }}</span>
        <input
          type="range"
          :min="Math.min(0, row.value)"
          :max="Math.max(1, row.value)"
          step="0.01"
          :aria-label="row.name"
          :value="row.value"
          @input="previewShape(row, amountOf($event))"
          @change="setShape(row, amountOf($event), frame)"
          @keydown.stop
        />
        <span class="s3d-an-explode-value">{{ Math.round(row.value * 100) }} %</span>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { previewShape, setShape, shapesIn, toggleShapeKey } from './fields';
import { selectedInstances } from './keying';
import { pluginContext, t } from './runtime';
import { useAnimationState } from './state';

const editor = pluginContext().editor;
const state = useAnimationState();
const frame = computed(() => Math.round(state.frame));

// the model is not reactive – the editor bumps these after changes and selections
const rows = computed(() => {
  void state.revision;
  void editor.ui.revision;
  void editor.ui.selRev;
  const [selected] = selectedInstances();
  return selected ? shapesIn(selected, frame.value) : [];
});
const amountOf = (event: Event) => Number((event.target as HTMLInputElement).value);
</script>
