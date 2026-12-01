<template>
  <div class="border-b border-line">
    <!-- the row: icon, name, one line of description, the switch – a click shows the details -->
    <div
      class="flex cursor-pointer items-start gap-2.5 px-3 py-2 hover:bg-hover"
      :class="{ 'bg-active': open }"
      role="button"
      tabindex="0"
      :aria-expanded="open"
      @click="open = !open"
      @keydown.enter.self="open = !open"
      @keydown.space.self.prevent="open = !open"
    >
      <span
        class="flex size-9 flex-none items-center justify-center rounded bg-surface-2 text-navy"
        :class="{ 'opacity-50': !plugin.enabled }"
      >
        <S3dIcon :name="plugin.icon ?? 'plugin'" :size="24" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex items-baseline gap-1.5">
          <span class="truncate font-semibold text-navy">{{ localize(plugin.name) }}</span>
          <span v-if="plugin.version" class="flex-none text-[0.6875rem] text-ink-2">{{ plugin.version }}</span>
        </div>
        <p v-if="plugin.description" class="truncate text-xs text-ink-2" :title="localize(plugin.description)">
          {{ localize(plugin.description) }}
        </p>
        <p class="truncate text-[0.6875rem] text-muted">
          <template v-if="plugin.builtin">{{ t('pluginManager.builtin') }}</template
          ><template v-if="plugin.builtin && plugin.author"> · </template
          ><template v-if="plugin.author">{{ t('pluginManager.by', { author: plugin.author }) }}</template>
        </p>
        <p v-if="plugin.error" class="mt-0.5 text-xs text-danger">{{ t('pluginManager.error', { error: plugin.error }) }}</p>
        <p v-if="folders.updateHints[plugin.id]" class="mt-0.5 text-xs font-semibold text-navy">{{ folders.updateHints[plugin.id] }}</p>
        <div v-if="urlUpdates[plugin.id] || canUpdate" class="mt-1 flex gap-1.5">
          <S3dButton
            v-if="urlUpdates[plugin.id]"
            small
            class="flex items-center gap-1"
            :disabled="busy"
            :title="plugin.package?.source"
            @click.stop="updateFromUrl"
          >
            <S3dIcon name="refresh" :size="13" /> {{ t('pluginManager.updateTo', { version: urlUpdates[plugin.id] }) }}
          </S3dButton>
          <S3dButton
            v-if="canUpdate"
            small
            class="flex items-center gap-1"
            :disabled="busy"
            :title="t('pluginManager.updateTitle')"
            @click.stop="runBusy(() => folders.updateFromFolder(plugin.id))"
          >
            <S3dIcon name="refresh" :size="13" /> {{ t('pluginManager.update') }}
          </S3dButton>
        </div>
      </div>
      <S3dToggleSwitch
        class="mt-0.5"
        :model-value="plugin.enabled"
        :label="plugin.enabled ? t('pluginManager.switchOff') : t('pluginManager.switchOn')"
        @click.stop
        @update:model-value="(value) => setPluginEnabled(plugin.id, value)"
      />
    </div>

    <!-- the details -->
    <div v-if="open" class="flex flex-col gap-1 bg-active pb-2 ps-14.5 pe-3 text-xs">
      <p v-if="plugin.description" class="m-0 text-ink-2">{{ localize(plugin.description) }}</p>
      <p class="m-0 text-[0.6875rem] text-ink-2">
        <code>{{ plugin.id }}</code>
      </p>
      <p v-if="plugin.package" class="m-0 text-[0.6875rem] text-ink-2">
        {{ t('pluginManager.package', { name: plugin.package.name })
        }}<template v-if="plugin.package.bundle"> · {{ t('pluginManager.fromBundle', { name: plugin.package.bundle }) }}</template> ·
        {{ t('pluginManager.files', { count: plugin.package.files }) }}, {{ megabytes(plugin.package.bytes)
        }}<template v-if="plugin.package.license"> · {{ t('pluginManager.license', { license: plugin.package.license }) }}</template>
      </p>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5">
        <button v-for="panel in panels" :key="panel.id" type="button" class="s3d-link" @click="showPanel(panel.id)">
          {{ t('pluginManager.openPanel', { panel: panel.label }) }}
        </button>
        <button v-if="!plugin.builtin" type="button" class="s3d-link" @click="downloadSource">{{ t('pluginManager.source') }}</button>
        <button v-if="!plugin.builtin" type="button" class="s3d-link" @click="remove">{{ t('pluginManager.remove') }}</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import S3dIcon from '../../S3dIcon.vue';
import S3dButton from '../../ui/S3dButton.vue';
import S3dToggleSwitch from '../../ui/S3dToggleSwitch.vue';
import { useEditor } from '../../keys';
import { PANEL_INFO, showPanel } from '../../panelState';
import { download } from '../../../engine/commands';
import { pluginSource, removePlugin, setPluginEnabled, type PluginEntry } from '../../../plugins/registry';
import { usePluginManagerState } from '../../../composables/usePluginManagerState';
import { t, localize, formatNumber } from '../../../i18n';

/** One installed plugin as a row like in VS Code: icon, name, a line of description, switch, updates; a click shows details, its panels, source and remove. */
const props = defineProps<{ plugin: PluginEntry; canUpdate: boolean }>();
const editor = useEditor();
const { busy, message, folders, runBusy, installFromUrl, urlUpdates } = usePluginManagerState();
const open = ref(false);
const megabytes = (bytes: number) => `${formatNumber(bytes / 1024 / 1024, { maximumFractionDigits: 1 })} MB`;
// panels that belong to a mode open there, not from here
const panels = computed(() => PANEL_INFO.filter((panel) => panel.id.startsWith(props.plugin.id + '.') && !panel.inMode));

const updateFromUrl = async () => {
  const source = props.plugin.package?.source;
  if (source) {
    await installFromUrl(source);
    delete urlUpdates[props.plugin.id];
  }
};
const downloadSource = () => download(`${props.plugin.id}.js`, pluginSource(props.plugin.id), 'text/javascript');
const remove = async () => {
  const { id, name } = props.plugin;
  if (!(await editor.confirm(t('pluginManager.confirmRemove', { name: localize(name) })))) {
    return;
  }
  removePlugin(id);
  delete folders.updateHints[id];
  folders.forgetFolder(id);
  message.value = { text: t('pluginManager.removed', { name: localize(name) }), error: false };
};
</script>
