<template>
  <div class="mt-2 border-t border-line-2 pt-2">
    <div class="mb-1.5 font-semibold">{{ t('printCheck.title') }}</div>
    <div class="s3d-row">
      <span class="s3d-label">{{ t('printCheck.overhang') }}</span>
      <S3dTextInput v-model.number="overhang" type="number" min="0" max="89" step="5" @keydown.stop />
    </div>
    <div class="s3d-row">
      <span class="s3d-label">{{ t('printCheck.wall') }}</span>
      <S3dTextInput v-model="wall" @keydown.stop />
    </div>
    <S3dButton @click="run">{{ t('printCheck.run') }}</S3dButton>
    <template v-if="result">
      <p v-if="!result.check" class="my-1 text-ink-2">{{ t('printCheck.noFaces') }}</p>
      <template v-else>
        <p class="my-1 font-semibold" :class="fit ? 'text-green-700' : 'text-red-600'" role="status">
          {{ t(fit ? 'printCheck.ok' : 'printCheck.notOk') }}
        </p>
        <div v-for="row in rows" :key="row.key" class="s3d-row">
          <span class="s3d-label">
            <span
              v-if="row.count"
              class="mr-1 inline-block size-2.5 rounded-full"
              :style="{ background: MARK_COLORS[row.key] }"
              aria-hidden="true"
            />{{ t(`printCheck.${row.key}`) }}
          </span>
          <span class="flex flex-wrap items-center gap-1.5">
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
import { computed, nextTick, onScopeDispose, ref, shallowRef, watch } from 'vue';
import S3dButton from '../../ui/S3dButton.vue';
import S3dTextInput from '../../ui/S3dTextInput.vue';
import type { Instance } from '../../../core/model';
import { printable, type PrintCheck } from '../../../core/printCheck';
import { formatLength, parseLength } from '../../../core/units';
import type { WallThickness } from '../../../core/wallThickness';
import { checkForPrinting, checkWalls, showFinding, turnFacesRound } from '../../../engine/commands/printCheck';
import { buildMarks, MARK_COLORS, showMarks } from '../../../engine/printMarks';
import { useEditor } from '../../keys';
import { t } from '../../../i18n';

/**
 * The selected group checked for 3D printing: open and crowded edges, faces turned round, overhangs, thin walls – in colour
 * on the body while the findings hold; each can be shown, faces turned round can be turned back.
 */
const props = defineProps<{ group: Instance }>();
const editor = useEditor();
const overhang = ref(45);
/** two lines of the usual 0.4 mm nozzle */
const wall = ref('0.8 mm'); // i18n-ignore – a length
const result = shallowRef<{ check: PrintCheck | null; walls: WallThickness | null; nested: boolean; group: Instance } | null>(null);
// another group or a change of the model: the old findings no longer hold
watch(
  () => [props.group, editor.ui.revision],
  () => (result.value = null),
);
let hideMarks: (() => void) | null = null;
const clearMarks = () => {
  hideMarks?.();
  hideMarks = null;
};
watch(result, (found) => {
  clearMarks();
  if (found?.check) {
    const world = editor.contextMatrix.clone().multiply(found.group.matrix);
    const findings = { ...found.check, thinFaces: found.walls?.thinFaces ?? [] };
    hideMarks = showMarks(editor, buildMarks(found.group.definition.entities, world, findings));
  }
});
onScopeDispose(clearMarks);
const run = () => {
  const check = checkForPrinting(editor, props.group, Math.min(89, Math.max(0, Number(overhang.value) || 0)));
  const limit = parseLength(wall.value, 'mm') ?? 0;
  const world = editor.contextMatrix.clone().multiply(props.group.matrix);
  result.value = {
    check,
    walls: check && checkWalls(props.group.definition.entities, world, check.flippedFaces, limit),
    // groups inside it are not checked (a procedure's inputs are no such groups)
    nested: [...props.group.definition.entities.instances.values()].some((child) => !child.procedureRole),
    group: props.group,
  };
};
const fit = computed(() => !!result.value?.check && printable(result.value.check) && !result.value.walls?.thinFaces.length);
const rows = computed(() => {
  const found = result.value;
  if (!found?.check) {
    return [];
  }
  const { check, walls, group } = found;
  const show = (finding: Parameters<typeof showFinding>[2]) => () => showFinding(editor, group, finding);
  return [
    {
      key: 'openEdges' as const,
      count: check.openEdges.length,
      text: String(check.openEdges.length),
      show: show({ edges: check.openEdges }),
    },
    {
      key: 'crowdedEdges' as const,
      count: check.crowdedEdges.length,
      text: String(check.crowdedEdges.length),
      show: show({ edges: check.crowdedEdges }),
    },
    {
      key: 'flippedFaces' as const,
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
      key: 'overhangFaces' as const,
      count: check.overhangFaces.length,
      text: check.overhangFaces.length ? `${check.overhangFaces.length} · ${editor.fmtArea(check.overhangArea)}` : '0',
      show: show({ faces: check.overhangFaces }),
    },
    {
      key: 'thinFaces' as const,
      count: walls?.thinFaces.length ?? 0,
      text:
        walls?.thinnest == null
          ? '–'
          : `${walls.thinFaces.length} · ${t('printCheck.thinnest', { length: formatLength(walls.thinnest, 'mm', 4) })}`,
      show: show({ faces: walls?.thinFaces }),
    },
  ];
});
</script>
