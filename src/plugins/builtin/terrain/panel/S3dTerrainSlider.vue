<template>
  <label class="mt-1.5 grid grid-cols-[4.5rem_1fr_4.625rem] items-center gap-1.5"
    ><slot name="label">{{ label }}</slot>
    <S3dRangeSlider
      class="w-full"
      :min="min"
      :max="max"
      :step="step"
      :model-value="modelValue"
      :disabled="disabled"
      @update:model-value="emit('update:modelValue', $event)"
    /><span class="whitespace-nowrap text-end text-ink tabular-nums">{{ valueText }}</span></label
  >
</template>

<script setup lang="ts">
import S3dRangeSlider from '../../../../components/ui/S3dRangeSlider.vue';

/** A terrain setting: label (or the `label` slot, e.g. with an on/off box), slider (v-model) and its value. */
defineProps<{
  label?: string;
  modelValue: number;
  min: number | string;
  max: number | string;
  step: number | string;
  valueText: string;
  disabled?: boolean;
}>();
const emit = defineEmits<{ (event: 'update:modelValue', value: number): void }>();
</script>
