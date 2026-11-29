<template>
  <div class="s3d-sun">
    <p class="s3d-sun-hint">{{ t('sunstudy.panel.where', { latitude: latitude.toFixed(1) }) }}</p>
    <div class="s3d-sun-heading">{{ t('sunstudy.days.title') }}</div>
    <div class="s3d-sun-days">
      <button
        v-for="day in DAYS"
        :key="day.month"
        class="s3d-btn"
        :class="{ 's3d-sun-on': month === day.month }"
        @click="pickDay(day.month)"
      >
        {{ t(day.label) }}
      </button>
    </div>
    <label class="s3d-sun-field">
      <span>{{ t('sunstudy.panel.month') }}</span>
      <select class="s3d-input" :value="month" @change="pickDay(Number(($event.target as HTMLSelectElement).value))">
        <option v-for="number in 12" :key="number" :value="number">{{ monthName(number) }}</option>
      </select>
    </label>
    <div class="s3d-sun-heading">{{ t('sunstudy.hours.title') }}</div>
    <p class="s3d-sun-hint">{{ t('sunstudy.hours.hint') }}</p>
    <button class="s3d-btn" :disabled="state.busy !== null" @click="study">
      {{ state.busy === null ? t('sunstudy.hours.run') : t('sunstudy.hours.busy', { percent: Math.round(state.busy * 100) }) }}
    </button>
    <template v-if="state.result">
      <div class="s3d-sun-legend" />
      <div class="s3d-sun-scale">
        <span>0 h</span>
        <span>{{ t('sunstudy.hours.possible', { hours: state.result.possible.toFixed(1) }) }}</span>
      </div>
      <p class="s3d-sun-hint">{{ t('sunstudy.hours.most', { hours: state.result.most.toFixed(1), points: state.result.points }) }}</p>
      <button class="s3d-btn" @click="hide">{{ t('sunstudy.hours.hide') }}</button>
    </template>
    <p v-else-if="state.stale" class="s3d-sun-hint s3d-sun-strong">{{ t('sunstudy.hours.stale') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { pluginContext, t } from './runtime';
import { clearResult, studyInSteps, useStudyState } from './study';

/** Sun study: the shadows on the key days of the year, and the hours of sun on every face as colours. */
const context = pluginContext();
const editor = context.editor;
const state = useStudyState();
/** the solstices and the equinox – their months, as the app's shadows count the year */
const DAYS = [
  { month: 3, label: 'sunstudy.days.equinox' },
  { month: 6, label: 'sunstudy.days.summer' },
  { month: 12, label: 'sunstudy.days.winter' },
];
const latitude = computed(() => {
  void editor.ui.revision;
  return editor.model.settings.latitude;
});
const month = ref(state.result?.month ?? editor.model.settings.shadowMonth);

const monthName = (number: number) =>
  new Intl.DateTimeFormat(context.i18n.language(), { month: 'long' }).format(new Date(2026, number - 1, 15));

/** a day: the model's shadows show it (switched on), and the study looks at it */
const pickDay = (number: number) => {
  month.value = number;
  editor.commit('sunstudy.undo.day', () => {
    editor.model.settings.shadowMonth = number;
    editor.model.settings.shadows = true;
  });
  editor.invalidate();
};

const study = () => studyInSteps(editor, month.value);
const hide = () => {
  clearResult();
  state.result = null;
  editor.invalidate();
};
</script>
