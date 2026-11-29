<template>
  <div class="s3d-pr">
    <div class="s3d-pr-grid" role="listbox" :aria-label="t('primitives.plugin.name')">
      <button
        v-for="kind in SHAPE_KINDS"
        :key="kind"
        role="option"
        :aria-selected="catalog.kind === kind"
        :class="{ active: catalog.kind === kind }"
        @click="catalog.kind = kind"
      >
        {{ t(`primitives.kinds.${kind}`) }}
      </button>
    </div>
    <label v-for="field in SHAPES[catalog.kind]" :key="field.key" class="s3d-pr-field">
      <span>{{ t(`primitives.fields.${field.key}`) }}</span>
      <input
        class="s3d-input"
        type="number"
        :min="field.kind === 'length' ? field.min * 1000 : field.min"
        step="1"
        :value="field.kind === 'length' ? Math.round(values[field.key] * 10000) / 10 : values[field.key]"
        @change="setValue(field, ($event.target as HTMLInputElement).value)"
        @keydown.stop
      />
    </label>
    <div class="s3d-pr-actions">
      <button class="s3d-btn" @click="editor.setTool(TOOL_ID)">{{ t('primitives.panel.place') }}</button>
      <button class="s3d-btn" @click="context.script.openInEditor('js', chosenCode([0, 0, 0]))">{{ t('primitives.panel.script') }}</button>
    </div>
    <p class="s3d-pr-hint">{{ t('primitives.panel.hint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { pluginContext, t } from './runtime';
import { SHAPES, SHAPE_KINDS, type ShapeField } from './shapes';
import { useCatalog } from './state';
import { TOOL_ID, chosenCode } from './tool';

/** The catalog: the shapes as tiles, the sizes of the chosen one, and the tool that places it. */
const context = pluginContext();
const editor = context.editor;
const catalog = useCatalog();
const values = computed(() => catalog.values[catalog.kind]);

/** lengths are typed in mm, counts as whole numbers; values under a field's minimum are not taken */
const setValue = (field: ShapeField, text: string) => {
  const typed = Number(text.replace(',', '.'));
  const value = field.kind === 'length' ? typed / 1000 : Math.round(typed);
  if (Number.isFinite(value) && value >= field.min) {
    catalog.values[catalog.kind][field.key] = value;
  }
};
</script>
