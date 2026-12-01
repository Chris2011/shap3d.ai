<template>
  <!-- installing and the search stay on top – only the lists scroll -->
  <div class="flex-none border-b border-line px-3.5 pt-2 pb-2.5">
    <S3dPluginInstallBar :updatable="updatable" />
    <S3dTextInput v-model="search" type="search" :placeholder="t('pluginManager.search')" :aria-label="t('pluginManager.search')" />
  </div>
  <div class="min-h-0 flex-1 overflow-auto">
    <S3dInstalledPlugins :can-update="canUpdate" />
    <S3dPluginCatalog />
    <S3dPluginExamples />
    <p class="mx-3.5 my-3 text-xs text-ink-2">{{ t('pluginManager.howTo') }} <code>src/plugins/examples/</code>.</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { useEventListener } from '@vueuse/core';
import S3dTextInput from '../ui/S3dTextInput.vue';
import S3dInstalledPlugins from './pluginManager/S3dInstalledPlugins.vue';
import S3dPluginCatalog from './pluginManager/S3dPluginCatalog.vue';
import S3dPluginExamples from './pluginManager/S3dPluginExamples.vue';
import S3dPluginInstallBar from './pluginManager/S3dPluginInstallBar.vue';
import { plugins } from '../../plugins/registry';
import { providePluginManagerState } from '../../composables/usePluginManagerState';
import { t } from '../../i18n';

/** Plugin manager like VS Code's extensions: install and search on top, below the lists that scroll – installed, catalogs to discover more, examples. */
const { search, busy, folders, checkUrlUpdates } = providePluginManagerState();
const hasFolder = (id: string) => folders.folderIds.value.has(id) && !!plugins.find((entry) => entry.id === id)?.package;
/** "Update" only when the folder holds something new – or when it can't be read without asking */
const canUpdate = (id: string) => hasFolder(id) && !folders.upToDate[id];
const updatable = computed(() => plugins.some((plugin) => canUpdate(plugin.id)));
// silent check: only folders that are already readable, never a permission prompt –
// again when the window gets the focus back (e.g. after npm run build)
const checkFolders = () => {
  if (!busy.value) {
    folders.checkSilently();
  }
};
onMounted(() => {
  checkFolders();
  void checkUrlUpdates();
});
useEventListener(window, 'focus', checkFolders);
</script>
