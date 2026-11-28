<template>
  <S3dSectionTitle>{{ t('versions.title') }}</S3dSectionTitle>
  <p class="s3d-label my-1">{{ t('versions.hint') }}</p>
  <div class="mb-2 flex items-center gap-1">
    <S3dTextInput v-model="name" class="min-w-0 flex-1" :aria-label="t('versions.name')" :placeholder="suggested" @keydown.stop />
    <S3dButton small :disabled="busy" @click="save">{{ t('versions.save') }}</S3dButton>
  </div>
  <p v-if="!versions.length" class="s3d-label">{{ t('versions.none') }}</p>
  <div v-for="version in versions" :key="version.id" class="mb-2 flex gap-2">
    <img v-if="version.thumbnail" :src="version.thumbnail" alt="" class="h-10 w-14 shrink-0 rounded object-cover" />
    <div class="min-w-0 flex-1">
      <div class="truncate font-semibold" :title="version.name">{{ version.name }}</div>
      <div class="s3d-label">{{ when(version.created) }}</div>
      <div class="s3d-label truncate" :title="differences(version)">{{ differences(version) }}</div>
      <div class="mt-1 flex flex-wrap gap-1">
        <S3dButton small :disabled="busy" @click="restore(version)">{{ t('versions.restore') }}</S3dButton>
        <S3dButton small :disabled="busy" @click="openCopy(version)">{{ t('versions.openCopy') }}</S3dButton>
        <S3dButton small :disabled="busy" :title="t('commands.delete')" @click="remove(version)">✕</S3dButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import S3dButton from '../ui/S3dButton.vue';
import S3dSectionTitle from '../ui/S3dSectionTitle.vue';
import S3dTextInput from '../ui/S3dTextInput.vue';
import { useEditor } from '../keys';
import { useModel } from '../../composables/useModel';
import { signed, statsChanges } from '../../core/versionStats';
import {
  listVersions,
  modelStats,
  openVersionCopy,
  removeVersion,
  restoreVersion,
  saveVersion,
  type VersionEntry,
} from '../../engine/versions';
import { language, t } from '../../i18n';

/** Versions of the model: keep the state as it is now under a name, compare, bring back, or open one as a copy. */
const editor = useEditor();
const versions = ref<VersionEntry[]>([]);
const name = ref('');
const busy = ref(false);
const now = useModel(() => modelStats(editor));
const projectId = useModel(() => editor.model.settings.projectId);
const suggested = computed(() => t('versions.suggested', { number: versions.value.length + 1 }));

const reload = async () => {
  versions.value = await listVersions(editor).catch(() => []);
};
watch(projectId, reload, { immediate: true });

/** runs one action at a time; storage that fails says so instead of failing silently */
const run = async (action: () => Promise<unknown>) => {
  busy.value = true;
  try {
    await action();
  } catch (error) {
    editor.toast(t('versions.failed', { message: String((error as Error).message ?? error) }));
  } finally {
    busy.value = false;
    await reload();
  }
};

const save = () =>
  run(async () => {
    const saved = await saveVersion(editor, name.value.trim() || suggested.value);
    name.value = '';
    editor.toast(t('versions.saved', { name: saved.name }));
  });
const restore = (version: VersionEntry) =>
  run(async () => {
    await restoreVersion(editor, version);
    editor.toast(t('versions.restored', { name: version.name }));
  });
const openCopy = (version: VersionEntry) =>
  run(async () => {
    if (editor.ui.saved || (await editor.confirm(t('confirm.discardChanges')))) {
      await openVersionCopy(editor, version, t('versions.copyName', { model: editor.model.name, version: version.name }));
    }
  });
const remove = (version: VersionEntry) =>
  run(async () => {
    if (await editor.confirm(t('versions.confirmRemove', { name: version.name }))) {
      await removeVersion(version.id);
    }
  });

const when = (time: number) => new Date(time).toLocaleString(language.value, { dateStyle: 'medium', timeStyle: 'short' });
/** how the model now differs from the version, e.g. "Faces +12 · Materials −1" */
const differences = (version: VersionEntry) => {
  const changes = statsChanges(version.stats, now.value);
  return changes.length
    ? changes.map((change) => `${t(`versions.stats.${change.key}`)} ${signed(change.change)}`).join(' · ')
    : t('versions.same');
};
</script>
