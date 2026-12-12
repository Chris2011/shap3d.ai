<template>
  <div class="s3d-hm">
    <div class="s3d-hm-row">
      <input
        v-model="query"
        class="s3d-input"
        type="search"
        :placeholder="t('humans.library.search')"
        :aria-label="t('humans.library.search')"
        @keydown.stop
      />
      <select v-model="kind" class="s3d-input s3d-hm-kind" :aria-label="t('humans.library.kind')">
        <option value="">{{ t('humans.library.allKinds') }}</option>
        <option v-for="entry in KINDS" :key="entry" :value="entry">{{ t(`humans.kinds.${entry}`) }}</option>
      </select>
    </div>
    <div class="s3d-hm-buttons">
      <button class="s3d-btn" :disabled="!!library.busy" @click="loadIndex(!!library.index)">
        {{ library.index ? t('humans.library.refresh') : t('humans.library.online') }}
      </button>
      <button class="s3d-btn" :disabled="!!library.busy" @click="pick(false)">{{ t('humans.library.openZip') }}</button>
      <button class="s3d-btn" :disabled="!!library.busy" @click="pick(true)">{{ t('humans.library.openFolder') }}</button>
    </div>
    <p v-if="library.busy" class="s3d-hm-hint">{{ library.busy }}</p>
    <p v-if="library.error" class="s3d-hm-hint s3d-hm-error">{{ library.error }}</p>
    <p v-if="note" class="s3d-hm-hint">{{ note }}</p>

    <div class="s3d-hm-heading">{{ t('humans.library.mine', { count: library.stored.length }) }}</div>
    <p v-if="!library.stored.length" class="s3d-hm-hint">{{ t('humans.library.empty') }}</p>
    <ul class="s3d-hm-assets">
      <li v-for="entry in mine" :key="entry.id" class="s3d-hm-asset">
        <img v-if="pictures[entry.id]" :src="pictures[entry.id]" alt="" loading="lazy" />
        <div>
          <div class="s3d-hm-asset-title">{{ entry.title }}</div>
          <div class="s3d-hm-hint">{{ t(`humans.kinds.${entry.kind}`) }} · {{ credit(entry) }}</div>
        </div>
        <div class="s3d-hm-asset-actions">
          <button v-if="entry.kind === 'model'" class="s3d-btn" @click="openModel(entry)">{{ t('humans.library.asHuman') }}</button>
          <button
            class="s3d-btn"
            :aria-label="t('humans.library.remove')"
            :title="t('humans.library.remove')"
            @click="removeStored(entry.id)"
          >
            ✕
          </button>
        </div>
      </li>
    </ul>

    <template v-if="library.index">
      <div class="s3d-hm-heading">{{ t('humans.library.community', { count: found.length }) }}</div>
      <ul class="s3d-hm-assets">
        <li v-for="entry in found" :key="entry.id" class="s3d-hm-asset">
          <img v-if="entry.picture" :src="entry.picture" alt="" loading="lazy" referrerpolicy="no-referrer" />
          <div>
            <div class="s3d-hm-asset-title" :title="entry.description">{{ entry.title }}</div>
            <div class="s3d-hm-hint">{{ t(`humans.kinds.${entry.kind}`) }} · {{ credit(entry) }}</div>
          </div>
          <div class="s3d-hm-asset-actions">
            <span v-if="isStored(entry.id)" class="s3d-hm-hint">✓</span>
            <button v-else class="s3d-btn" :disabled="!!library.busy" @click="download(entry)">{{ t('humans.library.get') }}</button>
          </div>
        </li>
      </ul>
    </template>
    <p class="s3d-hm-hint">{{ t('humans.library.credit') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watchEffect } from 'vue';
import { KINDS, searchEntries, type AssetEntry, type AssetKind } from './assets';
import { download, importFiles, isStored, libraryState, loadIndex, pictureOf, removeStored, storedText } from './library';
import { pluginContext, t } from './runtime';

/** The asset library: the community's assets to search and download, zips and folders from the disk, what is kept. */
const context = pluginContext();
const library = libraryState();
const query = ref('');
const kind = ref<AssetKind | ''>('');
const note = ref('');

const found = computed(() => (library.index ? searchEntries(library.index, query.value, kind.value) : []));
const mine = computed(() => searchEntries(library.stored, query.value, kind.value, 500));

/** the kept assets' pictures, as object URLs */
const pictures = reactive<Record<string, string>>({});
watchEffect(() => {
  for (const entry of mine.value) {
    if (!(entry.id in pictures)) {
      pictures[entry.id] = '';
      pictureOf(entry).then((url) => (pictures[entry.id] = url));
    }
  }
});

/** who made it, under which licence – CC-BY wants the name */
const credit = (entry: AssetEntry) =>
  [entry.license || t('humans.library.noLicense'), entry.author && t('humans.library.by', { author: entry.author })]
    .filter(Boolean)
    .join(' · ');

/** a zip or a folder from the disk into the library */
const pick = (folder: boolean) => {
  const input = document.createElement('input');
  input.type = 'file';
  if (folder) {
    input.webkitdirectory = true;
  } else {
    input.accept = '.zip';
    input.multiple = true;
  }
  input.onchange = async () => {
    const count = await importFiles([...(input.files ?? [])]);
    note.value = count == null ? '' : t('humans.library.imported', { count });
  };
  input.click();
};

/** a kept .mhm becomes a human */
const openModel = async (entry: AssetEntry) => {
  const path = Object.entries(entry.files).find(([name]) => name.toLowerCase().endsWith('.mhm'))?.[1];
  const text = path && (await storedText(path));
  if (!text) {
    return;
  }
  const result = context.script.run(`s3d.humanMhm(${JSON.stringify(text)});`);
  library.error = result.ok ? '' : (result.error ?? '');
};
</script>
