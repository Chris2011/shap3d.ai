<template>
  <!-- an SVG used as a mask: coloured like the portal's text, nothing in it runs -->
  <span v-if="plugin.icon" class="icon" :style="{ '--icon': `url('${plugin.icon}')` }" aria-hidden="true"></span>
</template>

<script setup lang="ts">
import type { PortalPlugin } from './catalog';

/** a plugin's icon next to its name – nothing when it has none */
defineProps<{ plugin: PortalPlugin }>();
</script>

<style scoped>
.icon {
  display: inline-block;
  flex: none;
  width: 1.5em;
  height: 1.5em;
  vertical-align: -0.35em;
  margin-inline-end: 0.35em;
  background: currentColor;
  mask: var(--icon) center / contain no-repeat;
}
</style>
