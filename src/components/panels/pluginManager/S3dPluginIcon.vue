<template>
  <span class="flex size-9 flex-none items-center justify-center rounded bg-surface-2 text-navy">
    <S3dIcon v-if="name" :name="name" :size="24" />
    <!-- an icon from a catalog: an SVG used as a mask, coloured like the app's icons – nothing in it runs -->
    <span v-else-if="url" class="size-6 bg-current" :style="{ mask: `url('${url}') center / contain no-repeat` }" aria-hidden="true" />
    <S3dIcon v-else name="plugin" :size="24" />
  </span>
</template>

<script setup lang="ts">
import S3dIcon from '../../S3dIcon.vue';

/** A plugin's icon in the plugin manager: its own (`name` for S3dIcon), the SVG its catalog gives (`url`), or the plugin icon. */
defineProps<{ name?: string; url?: string }>();
</script>
