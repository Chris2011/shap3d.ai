<template>
  <S3dPluginListSection v-if="shown.length" :title="t('pluginManager.examples')" :count="shown.length">
    <div v-for="example in shown" :key="example.file" class="flex items-start gap-2.5 border-b border-line px-3 py-2 hover:bg-hover">
      <span class="flex size-9 flex-none items-center justify-center rounded bg-surface-2 text-navy">
        <S3dIcon name="script" :size="24" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="truncate font-semibold text-navy">{{ example.name }}</div>
        <p class="truncate text-xs text-ink-2" :title="example.description">{{ example.description }}</p>
      </div>
      <S3dButton small class="flex-none" :disabled="busy" @click="install(example.code)">
        {{ example.installed ? t('pluginManager.update') : t('pluginManager.install') }}
      </S3dButton>
    </div>
  </S3dPluginListSection>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import S3dIcon from '../../S3dIcon.vue';
import S3dButton from '../../ui/S3dButton.vue';
import S3dPluginListSection from './S3dPluginListSection.vue';
import { plugins, pluginSource, EXAMPLE_PLUGINS } from '../../../plugins/registry';
import { usePluginManagerState } from '../../../composables/usePluginManagerState';
import { t } from '../../../i18n';

/** The example plugins in the repository that are new, or changed since they were installed. */
const { busy, install, matches } = usePluginManagerState();
/** reads a metadata string field from source without running it */
const field = (code: string, name: string) => new RegExp(`\\b${name}:\\s*'([^']*)'`).exec(code)?.[1] ?? '';
const examples = computed(() =>
  EXAMPLE_PLUGINS.map((example) => ({
    ...example,
    id: field(example.code, 'id'),
    name: field(example.code, 'name'),
    description: field(example.code, 'description'),
  }))
    .map((example) => ({ ...example, installed: plugins.some((plugin) => plugin.id === example.id) }))
    // new examples, or bundled ones that changed since they were installed
    .filter((example) => !example.installed || pluginSource(example.id) !== example.code),
);
const shown = computed(() => examples.value.filter((example) => matches(example.name, example.description, example.id)));
</script>
