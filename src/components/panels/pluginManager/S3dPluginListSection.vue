<template>
  <section>
    <div class="sticky top-0 z-10 flex items-center gap-1 border-b border-line bg-panel py-1 ps-2 pe-3 text-navy">
      <button
        type="button"
        class="flex min-w-0 flex-1 items-center gap-1 border-0 bg-transparent p-0 text-start text-navy"
        :aria-expanded="open"
        @click="open = !open"
      >
        <S3dIcon :name="open ? 'chevronDown' : 'chevron'" :size="14" />
        <span class="s3d-caption truncate">{{ title }}</span>
        <span v-if="count !== undefined" class="rounded-full bg-surface-2 px-1.5 text-[0.625rem] font-semibold text-ink-2">{{
          count
        }}</span>
      </button>
      <slot name="actions" />
    </div>
    <div v-show="open"><slot /></div>
  </section>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import S3dIcon from '../../S3dIcon.vue';

/** One list of the plugin manager (installed, discover, examples): a heading that stays on top while the list scrolls, folds like in VS Code. */
defineProps<{ title: string; count?: number }>();
const open = ref(true);
</script>
