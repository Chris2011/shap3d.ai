<template>
  <!-- the clips of the selected group: the motions its file has, a click plays another one -->
  <section v-if="clips.names.length > 1" class="s3d-an-section">
    <div class="s3d-an-heading">
      <span>{{ t('animation.clips.title') }}</span>
    </div>
    <div class="s3d-an-shapes">
      <button
        v-for="name in clips.names"
        :key="name"
        type="button"
        class="s3d-an-entry"
        :class="{ active: name === clips.shown }"
        :aria-pressed="name === clips.shown"
        :title="name"
        @click="show(name)"
      >
        <span class="s3d-an-name">{{ name }}</span>
      </button>
    </div>
    <p class="s3d-an-hint">{{ t('animation.clips.hint') }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { clipChange, clipsIn } from './fields';
import { editScene, selectedInstances } from './keying';
import { jumpTo, play } from './player';
import { pluginContext, t } from './runtime';
import { useAnimationState } from './state';

const editor = pluginContext().editor;
const state = useAnimationState();

// the model is not reactive – the editor bumps these after changes and selections
const group = computed(() => {
  void state.revision;
  void editor.ui.revision;
  void editor.ui.selRev;
  return selectedInstances()[0];
});
const clips = computed(
  () => (void state.revision, void editor.ui.revision, group.value ? clipsIn(group.value) : { names: [], shown: undefined }),
);

const show = (name: string) => {
  const { playing } = state;
  editScene(t('animation.undo.clip'), clipChange(group.value, name));
  jumpTo('start');
  if (playing) {
    play();
  }
};
</script>
