<template>
  <S3dSectionTitle>{{ t('materials.physical') }}</S3dSectionTitle>
  <S3dFieldRow v-for="value in PBR_VALUES" :key="value.key" :label="t(value.label)" :title="value.hint && t(value.hint)">
    <S3dRangeSlider
      class="flex-1"
      min="0"
      :max="value.max ?? 1"
      step="0.01"
      :aria-label="t(value.label)"
      :model-value="shown[value.key] ?? standardOf(value)"
      @update:model-value="liveEdit(() => (material[value.key] = $event))"
    /><span class="w-9 text-end tabular-nums">{{ (shown[value.key] ?? standardOf(value)).toFixed(2) }}</span>
  </S3dFieldRow>
  <S3dFieldRow v-if="shown.glow || shown.maps?.glow" :label="t('materials.glowColor')" :title="t('materials.glowColorHint')">
    <S3dColorPicker
      :aria-label="t('materials.glowColor')"
      :model-value="shown.glowColor ?? (shown.maps?.glow || shown.image ? '#ffffff' : shown.color)"
      @update:model-value="liveEdit(() => (material.glowColor = $event))"
    />
    <S3dButton v-if="shown.glowColor" small :title="t('materials.glowColorHint')" @click="liveEdit(() => (material.glowColor = undefined))"
      >×</S3dButton
    >
  </S3dFieldRow>
  <S3dCheckbox
    v-if="shown.image"
    :title="t('materials.hairHint')"
    :model-value="!!shown.hair"
    @update:model-value="liveEdit(() => (material.hair = $event || undefined))"
    >{{ t('materials.hair') }}</S3dCheckbox
  >
  <S3dFieldRow v-for="map in PBR_MAPS" :key="map.key" :label="t(map.label)">
    <S3dButton small @click="loadMap(map.key)">
      {{ shown.maps?.[map.key] ? t('materials.replaceImage') : t('materials.loadMap') }}
    </S3dButton>
    <S3dButton v-if="shown.maps?.[map.key]" small :title="t('materials.removeMap')" @click="removeMap(map.key)">×</S3dButton>
  </S3dFieldRow>
</template>

<script setup lang="ts">
import S3dButton from '../../ui/S3dButton.vue';
import S3dColorPicker from '../../ui/S3dColorPicker.vue';
import S3dCheckbox from '../../ui/S3dCheckbox.vue';
import S3dFieldRow from '../../ui/S3dFieldRow.vue';
import S3dRangeSlider from '../../ui/S3dRangeSlider.vue';
import S3dSectionTitle from '../../ui/S3dSectionTitle.vue';
import type { MaterialDef, MaterialMapKind } from '../../../core/document';
import { pickFile } from '../../../engine/commands';
import { readImageFile } from '../../../utils/imageFile';
import { useModel } from '../../../composables/useModel';
import { useLiveEdit } from '../../../composables/useLiveEdit';
import { t } from '../../../i18n';

/** Physically based values (roughness, metalness, skin) and their picture maps. */
const props = defineProps<{ material: MaterialDef }>();
interface PbrValue {
  key: 'roughness' | 'metalness' | 'wet' | 'glow' | 'subsurface' | 'pores';
  label: string;
  standard: number;
  max?: number;
  hint?: string;
}
const PBR_VALUES: PbrValue[] = [
  { key: 'roughness', label: 'materials.roughness', standard: 0.8 },
  { key: 'metalness', label: 'materials.metalness', standard: 0 },
  { key: 'wet', label: 'materials.wet', standard: 0, hint: 'materials.wetHint' },
  { key: 'glow', label: 'materials.glow', standard: 0, max: 5, hint: 'materials.glowHint' },
  { key: 'subsurface', label: 'materials.subsurface', standard: 0, hint: 'materials.subsurfaceHint' },
  { key: 'pores', label: 'materials.pores', standard: 0, hint: 'materials.poresHint' },
];
const PBR_MAPS = [
  { key: 'normal', label: 'materials.mapNormal' },
  { key: 'roughness', label: 'materials.roughness' },
  { key: 'metalness', label: 'materials.metalness' },
  { key: 'ao', label: 'materials.mapAo' },
  { key: 'glow', label: 'materials.glow' },
] as const;
const shown = useModel(() => ({ ...props.material }));
const liveEdit = useLiveEdit();
/** a value picture without a value counts in full where it makes the material glow */
const standardOf = (value: PbrValue) => (value.key === 'glow' && shown.value.maps?.glow ? 1 : value.standard);
const loadMap = async (key: MaterialMapKind) => {
  const file = await pickFile('image/*');
  if (file) {
    const url = (await readImageFile(file)).url;
    liveEdit(() => (props.material.maps = { ...props.material.maps, [key]: url }));
  }
};
const removeMap = (key: MaterialMapKind) => {
  const maps = props.material.maps;
  if (maps) {
    liveEdit(() => delete maps[key]);
  }
};
</script>
