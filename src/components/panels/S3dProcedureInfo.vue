<template>
  <!-- a procedural group: what it is made with, its parameters and its inputs -->
  <div v-if="procedure" class="mt-2 border-t border-line-2 pt-2">
    <div class="mb-1.5 font-semibold">{{ t(`procedures.kinds.${procedure.kind}`) }}</div>

    <div v-if="procedure.kind === 'solid'" class="s3d-row">
      <span class="s3d-label">{{ t('procedures.operation') }}</span>
      <S3dSelect :model-value="procedure.params.operation as string" @update:model-value="setParams({ operation: $event })">
        <option v-for="operation in PROCEDURE_SOLID_OPS" :key="operation" :value="operation">{{ t(`commands.solid-${operation}`) }}</option>
      </S3dSelect>
    </div>

    <template v-if="procedure.kind === 'edges'">
      <div class="s3d-row">
        <span class="s3d-label">{{ t('procedures.edgeTreatment') }}</span>
        <S3dSelect :model-value="procedure.params.treatment as string" @update:model-value="setParams({ treatment: $event })">
          <option value="round">{{ t('procedures.round') }}</option>
          <option value="chamfer">{{ t('procedures.chamfer') }}</option>
        </S3dSelect>
      </div>
      <div class="s3d-row">
        <span class="s3d-label">{{ t(procedure.params.treatment === 'round' ? 'procedures.radius' : 'procedures.chamferWidth') }}</span>
        <S3dTextInput :model-value="lengthText('size')" @change="setLength('size', $event)" @keydown.stop />
      </div>
    </template>

    <template v-if="procedure.kind === 'copyalong'">
      <div class="s3d-row">
        <span class="s3d-label">{{ t('procedures.distribute') }}</span>
        <S3dSelect :model-value="procedure.params.mode as string" @update:model-value="setParams({ mode: $event })">
          <option value="count">{{ t('procedures.byCount') }}</option>
          <option value="spacing">{{ t('procedures.bySpacing') }}</option>
        </S3dSelect>
      </div>
      <div v-if="procedure.params.mode === 'count'" class="s3d-row">
        <span class="s3d-label">{{ t('procedures.count') }}</span>
        <S3dTextInput
          type="number"
          min="1"
          step="1"
          :model-value="procedure.params.count as number"
          @change="setCount($event)"
          @keydown.stop
        />
      </div>
      <div v-else class="s3d-row">
        <span class="s3d-label">{{ t('procedures.spacing') }}</span>
        <S3dTextInput :model-value="lengthText('spacing')" @change="setLength('spacing', $event)" @keydown.stop />
      </div>
      <S3dCheckbox :model-value="!!procedure.params.align" @update:model-value="setParams({ align: $event })">
        {{ t('procedures.align') }}
      </S3dCheckbox>
    </template>

    <template v-if="procedure.kind === 'shell'">
      <div class="s3d-row">
        <span class="s3d-label">{{ t('procedures.thickness') }}</span>
        <S3dTextInput :model-value="lengthText('thickness')" @change="setLength('thickness', $event)" @keydown.stop />
      </div>
      <div class="s3d-row">
        <span class="s3d-label">{{ t('procedures.openFaces') }}</span>
        <span>{{ JSON.parse(String(procedure.params.open ?? '[]')).length }}</span>
      </div>
    </template>

    <S3dHoleParams v-if="procedure.kind === 'solid' && procedure.params.operation === 'subtract'" />
    <S3dMirrorParams v-if="procedure.kind === 'mirror'" />
    <S3dPatternParams v-if="procedure.kind === 'pattern'" />
    <S3dSketchParams v-if="procedure.kind === 'sketch'" />

    <div v-if="hasInputs(procedure)" class="s3d-row">
      <span class="s3d-label">{{ t('procedures.inputs') }}</span>
      <span class="min-w-0 truncate" :title="inputNames">{{ inputNames }}</span>
    </div>
    <p v-if="procedure.error" class="my-1 text-red-600" role="alert">{{ t(procedure.error) }}</p>
    <p v-if="hasInputs(procedure)" class="my-1 text-ink-2">{{ t('procedures.editHint') }}</p>
    <div v-if="hasInputs(procedure)" class="mt-1.5 flex flex-wrap gap-1.5">
      <S3dButton @click="runCommand(editor, 'editGroup')">{{ t('procedures.editInputs') }}</S3dButton>
      <S3dButton @click="runCommand(editor, 'explodeToInputs')">{{ t('commands.explodeToInputs') }}</S3dButton>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import S3dHoleParams from './procedures/S3dHoleParams.vue';
import S3dMirrorParams from './procedures/S3dMirrorParams.vue';
import S3dPatternParams from './procedures/S3dPatternParams.vue';
import S3dSketchParams from './procedures/S3dSketchParams.vue';
import S3dButton from '../ui/S3dButton.vue';
import S3dCheckbox from '../ui/S3dCheckbox.vue';
import S3dSelect from '../ui/S3dSelect.vue';
import S3dTextInput from '../ui/S3dTextInput.vue';
import { hasInputs, isProcedureInput } from '../../core/model';
import { PROCEDURE_SOLID_OPS } from '../../core/procedures';
import { runCommand } from '../../engine/commands';
import { useProcedureParams } from '../../composables/useProcedureParams';
import { t } from '../../i18n';

const { editor, instance, procedure, setParams, setCount, setLength, lengthText } = useProcedureParams();
const inputNames = computed(() =>
  [...(instance.value?.definition.entities.instances.values() ?? [])]
    .filter(isProcedureInput)
    .map((input) => input.name || input.definition.name)
    .join(', '),
);
</script>
