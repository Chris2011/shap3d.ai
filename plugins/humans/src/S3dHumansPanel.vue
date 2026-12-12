<template>
  <div class="s3d-hm">
    <p v-if="!ready" class="s3d-hm-hint">{{ error || t('humans.panel.loading') }}</p>
    <template v-if="selected && values">
      <div class="s3d-hm-heading">{{ selected.definition.name }}</div>
      <label v-for="field in FIELDS" :key="field" class="s3d-hm-field">
        <span>{{ t(`humans.fields.${field}`) }}</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="values[field]"
          :aria-label="t(`humans.fields.${field}`)"
          @change="change({ [field]: Number(($event.target as HTMLInputElement).value) })"
        />
        <output>{{ shown(field) }}</output>
      </label>
      <div class="s3d-hm-heading">{{ t('humans.panel.origin') }}</div>
      <label v-for="origin in ORIGINS" :key="origin" class="s3d-hm-field">
        <span>{{ t(`humans.fields.${origin}`) }}</span>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          :value="values[origin]"
          :aria-label="t(`humans.fields.${origin}`)"
          @change="changeOrigin(origin, Number(($event.target as HTMLInputElement).value))"
        />
        <output>{{ Math.round(values[origin] * 100) }} %</output>
      </label>
    </template>
    <p v-else class="s3d-hm-hint">{{ t('humans.panel.select') }}</p>
    <div class="s3d-hm-buttons">
      <button class="s3d-btn" :disabled="!ready" @click="add(false)">{{ t('humans.panel.add') }}</button>
      <button class="s3d-btn" :disabled="!ready" @click="selected && values ? change(randomValues()) : add(true)">
        {{ t('humans.panel.random') }}
      </button>
    </div>
    <p v-if="error && ready" class="s3d-hm-hint s3d-hm-error">{{ error }}</p>
    <p class="s3d-hm-hint">{{ t('humans.panel.credit') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { humanDataReady, humanOf, loadHumanData } from './build';
import { randomValues, yearsOf, type HumanValues } from './macro';
import { pluginContext, t } from './runtime';

/** Humans: the selected one's sliders, and buttons for a new one. A slider shapes the human again when let go. */
// shortcut: the body is shaped when a slider is let go, not while it moves – a live preview needs the mesh moved in place
const context = pluginContext();
const editor = context.editor;
const FIELDS = ['gender', 'age', 'muscle', 'weight', 'height', 'proportions'] as const;
const ORIGINS = ['african', 'asian', 'caucasian'] as const;
const error = ref('');
const ready = ref(humanDataReady());
loadHumanData().then(
  () => (ready.value = true),
  (failure: Error) => (error.value = failure.message),
);

// the selection and the model are not reactive – the editor bumps ui.selRev and ui.revision
const selected = computed(() => {
  void editor.ui.selRev;
  void editor.ui.revision;
  const selection = editor.selected();
  const instance = selection.length === 1 && selection[0].kind === 'instance' ? editor.entities.instances.get(selection[0].id) : undefined;
  return instance && humanOf(instance) ? instance : undefined;
});
const values = computed(() => {
  void editor.ui.revision;
  return selected.value && humanOf(selected.value)?.values;
});

const shown = (field: (typeof FIELDS)[number]) => {
  const value = values.value![field];
  if (field === 'age') {
    return t('humans.panel.years', { years: Math.round(yearsOf(value)) });
  }
  if (field === 'gender') {
    return t('humans.panel.male', { percent: Math.round(value * 100) });
  }
  return `${Math.round(value * 100)} %`;
};

const run = (code: string) => {
  const result = context.script.run(code);
  error.value = result.ok ? '' : (result.error ?? '');
  return result.ok;
};

/** values changed: the human is shaped again (one undo step), the selection stays on it */
const change = (changed: Partial<HumanValues>) => {
  const instance = selected.value!;
  run(`s3d.humanRebuild(${instance.id}, ${JSON.stringify(changed)});`);
  editor.select([{ kind: 'instance', id: instance.id }]);
};

/** one origin moved: the others make room in proportion, so the three keep adding up to one */
const changeOrigin = (origin: (typeof ORIGINS)[number], share: number) => {
  const current = values.value!;
  const others = ORIGINS.filter((name) => name !== origin);
  const rest = others.reduce((total, name) => total + current[name], 0);
  const next: Partial<HumanValues> = { [origin]: share };
  for (const name of others) {
    next[name] = rest > 0 ? (current[name] / rest) * (1 - share) : (1 - share) / 2;
  }
  change(next);
};

/** a new human at the origin – the default one or a random one – selected */
const add = (random: boolean) => {
  if (run(`s3d.human(${random ? JSON.stringify(randomValues()) : '{}'});`)) {
    const made = [...editor.entities.instances.values()].pop();
    if (made) {
      editor.select([{ kind: 'instance', id: made.id }]);
    }
  }
};
</script>
