<template>
  <div class="s3d-pm">
    <template v-if="selected && data">
      <div class="s3d-pm-heading">{{ selected.definition.name }}</div>
      <p class="s3d-pm-hint">{{ t('parametric.panel.copies', { count: copies }) }}</p>
      <label v-for="param in data.spec" :key="param.name" class="s3d-pm-field">
        <span>{{ labelOf(param) }}</span>
        <input
          v-if="param.type !== 'material'"
          class="s3d-input"
          type="number"
          :step="param.type === 'count' ? 1 : 10"
          :value="shown(param)"
          @change="change(param, ($event.target as HTMLInputElement).value)"
          @keydown.stop
        />
        <select
          v-else
          class="s3d-input"
          :value="data.values[param.name]"
          @change="change(param, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">{{ t('parametric.panel.noMaterial') }}</option>
          <option v-for="name in materials" :key="name" :value="name">{{ name }}</option>
        </select>
      </label>
      <p v-if="error" class="s3d-pm-hint s3d-pm-error">{{ error }}</p>
      <p class="s3d-pm-hint">{{ t('parametric.panel.code') }}</p>
      <button class="s3d-btn" @click="context.script.openInEditor('js', data.code)">{{ t('parametric.panel.showCode') }}</button>
    </template>
    <p v-else class="s3d-pm-hint">{{ t('parametric.panel.select') }}</p>
    <div class="s3d-pm-heading">{{ t('parametric.panel.new') }}</div>
    <div class="s3d-pm-presets">
      <button v-for="preset in PRESETS" :key="preset.id" class="s3d-btn" @click="place(preset)">{{ t(preset.name) }}</button>
    </div>
    <p class="s3d-pm-hint">{{ t('parametric.panel.own') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import type { Entities, Instance } from '../../../src/core/model';
import { parametricOf } from './build';
import { rebuildScript, type ParamSpec } from './params';
import { PRESETS, type Preset } from './presets';
import { pluginContext, t } from './runtime';

/** Parametric components: the selected one's values to change, and ready ones to place. */
const context = pluginContext();
const editor = context.editor;
const error = ref('');

// the selection and the model are not reactive – the editor bumps ui.selRev and ui.revision
const selected = computed(() => {
  void editor.ui.selRev;
  void editor.ui.revision;
  const selection = editor.selected();
  return selection.length === 1 && selection[0].kind === 'instance' ? editor.entities.instances.get(selection[0].id) : undefined;
});
const data = computed(() => {
  void editor.ui.revision;
  return selected.value && parametricOf(selected.value);
});
const materials = computed(() => {
  void editor.ui.revision;
  return editor.model.materials.map((material) => material.name);
});
/** how many copies of the component the model has – all of them change */
const copies = computed(() => {
  void editor.ui.revision;
  const definition = selected.value?.definition;
  let total = 0;
  const walk = (entities: Entities) => {
    for (const instance of entities.instances.values() as Iterable<Instance>) {
      total += instance.definition === definition ? 1 : 0;
      walk(instance.definition.entities);
    }
  };
  walk(editor.model.root);
  return total;
});

const labelOf = (param: ParamSpec) => (param.type === 'length' ? `${t(param.label)} (mm)` : t(param.label));
const shown = (param: ParamSpec) => {
  const value = Number(data.value!.values[param.name]);
  return param.type === 'length' ? Math.round(value * 1000) : value;
};

/** a value changed: the component is built again (one undo step), the selection stays on it */
const change = (param: ParamSpec, text: string) => {
  const instance = selected.value!;
  const current = data.value!;
  const value = param.type === 'material' ? text : Number(text.replace(',', '.')) / (param.type === 'length' ? 1000 : 1);
  const result = context.script.run(rebuildScript(instance.id, { ...current.values, [param.name]: value }, current.code));
  error.value = result.ok ? '' : (result.error ?? '');
  editor.select([{ kind: 'instance', id: instance.id }]);
};

/** a ready component at the origin, selected */
const place = (preset: Preset) => {
  const result = context.script.run(`s3d.parametric(${JSON.stringify(t(preset.name))}, ${JSON.stringify(preset.spec)}, ${preset.code});`);
  error.value = result.ok ? '' : (result.error ?? '');
  const made = [...editor.entities.instances.values()].pop();
  if (result.ok && made) {
    editor.select([{ kind: 'instance', id: made.id }]);
  }
};
</script>
