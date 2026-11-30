<template>
  <div class="mt-2 border-t border-line-2 pt-2">
    <div class="mb-1.5 font-semibold">{{ t('printCheck.title') }}</div>
    <div class="s3d-row">
      <span class="s3d-label">{{ t('printCheck.overhang') }}</span>
      <S3dTextInput v-model.number="overhang" type="number" min="0" max="89" step="5" @keydown.stop />
    </div>
    <S3dButton @click="run">{{ t('printCheck.run') }}</S3dButton>
    <template v-if="result">
      <p v-if="!result.check" class="my-1 text-ink-2">{{ t('printCheck.noFaces') }}</p>
      <template v-else>
        <p class="my-1 font-semibold" :class="printable(result.check) ? 'text-green-700' : 'text-red-600'" role="status">
          {{ t(printable(result.check) ? 'printCheck.ok' : 'printCheck.notOk') }}
        </p>
        <div v-for="row in rows" :key="row.key" class="s3d-row">
          <span class="s3d-label">{{ t(`printCheck.${row.key}`) }}</span>
          <span class="flex items-center gap-1.5">
            {{ row.text }}
            <S3dButton v-if="row.count && !group.definition.procedure" @click="row.show()">{{ t('printCheck.show') }}</S3dButton>
            <S3dButton v-if="row.fix && row.count && !group.definition.procedure" @click="row.fix()">
              {{ t('printCheck.turn') }}
            </S3dButton>
          </span>
        </div>
        <p v-if="result.nested" class="my-1 text-ink-2">{{ t('printCheck.nested') }}</p>
      </template>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, watch } from 'vue';
import S3dButton from '../../ui/S3dButton.vue';
import S3dTextInput from '../../ui/S3dTextInput.vue';
import type { Instance } from '../../../core/model';
import { printable, type PrintCheck } from '../../../core/printCheck';
import { checkForPrinting, showFinding, turnFacesRound } from '../../../engine/commands/printCheck';
import { useEditor } from '../../keys';
import { t } from '../../../i18n';

/**
 * The selected group checked for 3D printing: open and crowded edges, faces turned round, overhangs – each can be shown,
 * faces turned round can be turned back.
 */
const props = defineProps<{ group: Instance }>();
const editor = useEditor();
const overhang = ref(45);
const result = shallowRef<{ check: PrintCheck | null; nested: boolean; group: Instance } | null>(null);
// another group or a change of the model: the old findings no longer hold
watch(
  () => [props.group, editor.ui.revision],
  () => (result.value = null),
);
const run = () => {
  result.value = {
    check: checkForPrinting(editor, props.group, Math.min(89, Math.max(0, Number(overhang.value) || 0))),
    // groups inside it are not checked (a procedure's inputs are no such groups)
    nested: [...props.group.definition.entities.instances.values()].some((child) => !child.procedureRole),
    group: props.group,
  };
};
const rows = computed(() => {
  const found = result.value;
  if (!found?.check) {
    return [];
  }
  const { check, group } = found;
  const show = (finding: Parameters<typeof showFinding>[2]) => () => showFinding(editor, group, finding);
  return [
    { key: 'openEdges', count: check.openEdges.length, text: String(check.openEdges.length), show: show({ edges: check.openEdges }) },
    {
      key: 'crowdedEdges',
      count: check.crowdedEdges.length,
      text: String(check.crowdedEdges.length),
      show: show({ edges: check.crowdedEdges }),
    },
    {
      key: 'flippedFaces',
      count: check.flippedFaces.length,
      text: String(check.flippedFaces.length),
      show: show({ faces: check.flippedFaces }),
      // turned the right way – then checked again, once the change has cleared the old findings
      fix: () => {
        turnFacesRound(editor, group, check.flippedFaces);
        void nextTick(run);
      },
    },
    {
      key: 'overhangFaces',
      count: check.overhangFaces.length,
      text: check.overhangFaces.length ? `${check.overhangFaces.length} · ${editor.fmtArea(check.overhangArea)}` : '0',
      show: show({ faces: check.overhangFaces }),
    },
  ];
});
</script>
