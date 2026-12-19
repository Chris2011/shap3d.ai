<template>
  <S3dModalDialog :title="t('benchmark.title')" panel-class="w-180 max-w-[96vw]" @close="close">
    <div class="grid gap-3 overflow-auto px-4.5 py-4">
      <p class="m-0 text-[0.8125rem] text-ink-2">{{ t('benchmark.intro') }}</p>
      <div class="flex flex-wrap items-center gap-2">
        <S3dSegmentedControl v-model="subject" class="min-w-72" :aria-label="t('benchmark.subject')" :options="SUBJECTS" />
        <S3dButton v-if="!progress" primary @click="start">{{ t('benchmark.start') }}</S3dButton>
        <S3dButton v-else @click="stop = true">{{ t('common.cancel') }}</S3dButton>
      </div>
      <div v-if="progress" class="grid gap-1">
        <S3dProgressBar :value="progress.share" />
        <span class="s3d-label">{{ t('benchmark.running', { level: t(`quality.${progress.quality}`) }) }}</span>
      </div>
      <div v-if="error" class="text-[0.8125rem] text-danger" role="alert">{{ error }}</div>
      <template v-if="run">
        <div class="grid grid-cols-3 gap-3 max-sm:grid-cols-1">
          <figure v-for="result in run.results" :key="result.quality" class="m-0 grid content-start gap-1.5">
            <img :src="result.image" :alt="t(`quality.${result.quality}`)" class="block w-full rounded border border-line" />
            <figcaption class="grid gap-0.5">
              <span class="font-bold">{{ t(`quality.${result.quality}`) }}</span>
              <span class="text-lg font-semibold">{{ t('benchmark.rate', { rate: formatNumber(Math.round(result.rate)) }) }}</span>
              <span class="s3d-label">{{
                t('benchmark.times', { frame: formatDecimal(result.frame, 1), slow: formatDecimal(result.slow, 1) })
              }}</span>
            </figcaption>
            <S3dButton
              small
              :primary="result.quality === best"
              :disabled="viewQuality === result.quality"
              @click="viewQuality = result.quality"
            >
              {{ viewQuality === result.quality ? t('benchmark.inUse') : t('benchmark.use') }}
            </S3dButton>
          </figure>
        </div>
        <p class="m-0 text-[0.8125rem]">{{ t('benchmark.best', { level: t(`quality.${best}`) }) }}</p>
        <p class="s3d-label m-0">{{ t('benchmark.card', { card: run.card, faces: formatNumber(run.faces) }) }}</p>
      </template>
    </div>
    <template v-if="run" #footer>
      <S3dButton class="ms-auto" @click="copy">{{ copied ? t('benchmark.copied') : t('benchmark.copy') }}</S3dButton>
    </template>
  </S3dModalDialog>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef } from 'vue';
import { useClipboard } from '@vueuse/core';
import S3dButton from './ui/S3dButton.vue';
import S3dModalDialog from './ui/S3dModalDialog.vue';
import S3dProgressBar from './ui/S3dProgressBar.vue';
import S3dSegmentedControl from './ui/S3dSegmentedControl.vue';
import { useEditor } from './keys';
import { runBenchmark, SIZE, type BenchmarkRun, type BenchmarkSubject } from '../engine/benchmark';
import { bestQuality } from '../engine/benchmarkResult';
import { viewQuality, type ViewQuality } from '../engine/viewQuality';
import { formatDecimal, formatNumber, t } from '../i18n';

/** Measures the quality levels of the view on this computer, shows them side by side and lets one be chosen. */
const editor = useEditor();
const SUBJECTS = computed(() => [
  { value: 'scene' as const, label: t('benchmark.scene') },
  { value: 'model' as const, label: t('benchmark.model') },
]);
const subject = ref<BenchmarkSubject>('scene');
const run = shallowRef<BenchmarkRun | null>(null);
const progress = ref<{ quality: ViewQuality; share: number } | null>(null);
const error = ref('');
const stop = ref(false);
const best = computed(() => bestQuality(run.value?.results ?? []));

const start = async () => {
  stop.value = false;
  error.value = '';
  run.value = null;
  progress.value = { quality: 'standard', share: 0 };
  try {
    run.value = await runBenchmark(
      editor,
      subject.value,
      (quality, share) => (progress.value = { quality, share }),
      () => stop.value,
    );
  } catch (failure) {
    error.value = (failure as Error).message;
  } finally {
    progress.value = null;
  }
};

const { copy: toClipboard, copied } = useClipboard({ legacy: true });
/** the figures as text, to lay two computers side by side */
const copy = () => {
  const { card, faces, results } = run.value!;
  const lines = results.map(
    ({ quality, rate, frame, slow }) =>
      `${t(`quality.${quality}`)}: ${t('benchmark.rate', { rate: formatNumber(Math.round(rate)) })} – ${t('benchmark.times', { frame: formatDecimal(frame, 1), slow: formatDecimal(slow, 1) })}`,
  );
  toClipboard(
    [
      `${t('benchmark.title')} (${t(`benchmark.${subject.value}`)}, ${SIZE.width} × ${SIZE.height})`,
      t('benchmark.card', { card, faces: formatNumber(faces) }),
      ...lines,
    ].join('\n'),
  );
};

const close = () => {
  editor.ui.dialog = null;
};
onUnmounted(() => (stop.value = true));
</script>
