<template>
  <p class="s3d-label my-1">{{ t('history.hint') }}</p>
  <p v-if="!steps.length" class="s3d-label">{{ t('history.none') }}</p>
  <template v-else>
    <div class="mb-2 flex flex-wrap gap-1">
      <S3dButton small :disabled="rolledBack === -1" @click="roll(-1)">{{ t('history.beforeFirst') }}</S3dButton>
      <S3dButton small :disabled="rolledBack === null" @click="roll(null)">{{ t('history.forward') }}</S3dButton>
    </div>
    <p v-if="rolledBack !== null" class="s3d-label mb-1 text-amber-700" role="status">
      {{ t('history.rolledBack', { count: steps.length - rolledBack - 1 }) }}
    </p>
    <ol class="m-0 list-none p-0">
      <li
        v-for="(step, index) in steps"
        :key="step.instance.definition.id"
        class="mb-1 flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-hover"
        :class="{ 'opacity-50': step.instance.definition.procedure?.suppressed }"
        :style="{ paddingInlineStart: `${0.25 + step.depth * 0.75}rem` }"
      >
        <span class="w-5 shrink-0 text-end text-xs text-ink-2">{{ index + 1 }}</span>
        <button class="min-w-0 flex-1 truncate text-start" :title="t('history.select')" @click="select(step)">
          <span class="font-semibold">{{ step.instance.name || step.instance.definition.name }}</span>
          <span class="text-ink-2"> · {{ t(`history.kinds.${step.instance.definition.procedure?.kind}`) }}</span>
          <span v-if="step.instance.definition.procedure?.error" class="text-red-600" :title="t(step.instance.definition.procedure.error)">
            ⚠</span
          >
        </button>
        <S3dButton small :title="t('history.rollHereTitle')" :disabled="rolledBack === index" @click="roll(index)">{{
          t('history.rollHere')
        }}</S3dButton>
      </li>
    </ol>
  </template>
</template>

<script setup lang="ts">
import S3dButton from '../ui/S3dButton.vue';
import { useEditor } from '../keys';
import { useModel } from '../../composables/useModel';
import { procedureSteps, rollBack, rolledBackTo, type ProcedureStep } from '../../core/procedureHistory';
import { t } from '../../i18n';

/** History: the model's procedures in the order they were made – select one, or roll back to a step. */
const editor = useEditor();
const steps = useModel(() => procedureSteps(editor.model.root));
const rolledBack = useModel(() => rolledBackTo(procedureSteps(editor.model.root)));

/** opens the groups it lies in and selects it */
const select = (step: ProcedureStep) => {
  editor.setContext(step.path);
  editor.select([{ kind: 'instance', id: step.instance.id }]);
};

/** rolls back to a step (-1: before the first), or forward again (null) – one undo step */
const roll = (index: number | null) =>
  editor.commit(index === null ? 'history.undo.forward' : 'history.undo.rollBack', () => {
    rollBack(procedureSteps(editor.model.root), index);
  });
</script>
