<template>
  <!-- the clips of the selected group: the motions it has, a click plays another one -->
  <section v-if="clips.names.length || clips.keyed" class="s3d-an-section">
    <div class="s3d-an-heading">
      <span>{{ t('animation.clips.title') }}</span>
      <button type="button" class="s3d-btn" @click="edit(clipAdded(group))">{{ t('animation.clips.add') }}</button>
    </div>
    <div v-if="clips.names.length" class="s3d-an-shapes">
      <button
        v-for="name in clips.names"
        :key="name"
        type="button"
        class="s3d-an-entry"
        :class="{ active: name === clips.shown }"
        :aria-pressed="name === clips.shown"
        :title="name"
        @click="edit(clipChange(group, name))"
      >
        <span class="s3d-an-name">{{ name }}</span>
      </button>
    </div>
    <template v-if="clips.shown !== undefined">
      <input
        class="s3d-input"
        :aria-label="t('animation.clips.name')"
        :title="t('animation.clips.name')"
        :value="clips.shown"
        @change="rename($event.target as HTMLInputElement)"
        @keydown.stop
      />
      <div class="s3d-an-row">
        <button type="button" class="s3d-btn" @click="edit(clipAdded(group, undefined, true))">{{ t('animation.clips.copy') }}</button>
        <button v-if="clips.names.length > 1" type="button" class="s3d-btn" @click="edit(clipRemoved(group, clips.shown))">
          {{ t('animation.clips.remove') }}
        </button>
      </div>
      <div v-if="others.length" class="s3d-an-grid">
        <label class="s3d-an-field">
          <span>{{ t('animation.clips.blendInto') }}</span>
          <select v-model="next" class="s3d-input">
            <option v-for="name in others" :key="name" :value="name">{{ name }}</option>
          </select>
        </label>
        <label class="s3d-an-field">
          <span>{{ t('animation.clips.blendFrames') }}</span>
          <input v-model.number="frames" class="s3d-input" type="number" min="0" max="500" @keydown.stop />
        </label>
        <button type="button" class="s3d-btn" :title="t('animation.clips.blendHint')" @click="blend">
          {{ t('animation.clips.blend') }}
        </button>
      </div>
      <label v-if="others.length" class="s3d-an-check" :title="t('animation.clips.onwardHint')">
        <input v-model="onward" type="checkbox" /> {{ t('animation.clips.onward') }}
      </label>
    </template>
    <p class="s3d-an-hint">{{ t('animation.clips.hint') }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { SceneAnimation } from './data';
import { clipAdded, clipBlended, clipChange, clipRemoved, clipRenamed, clipsIn } from './fields';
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
  () => (
    void state.revision,
    void editor.ui.revision,
    group.value ? clipsIn(group.value) : { names: [] as string[], shown: undefined, keyed: false }
  ),
);

/** the clips the one that plays can go over into, the one chosen and for how many frames both are mixed */
const others = computed(() => clips.value.names.filter((name) => name !== clips.value.shown));
const next = ref('');
const frames = ref(12);
const onward = ref(true);
watch(others, (names) => names.includes(next.value) || (next.value = names[0] ?? ''), { immediate: true });

const rename = (input: HTMLInputElement) => {
  const name = input.value.trim();
  const { names, shown } = clips.value;
  if (!name || names.includes(name)) {
    input.value = shown!;
    return;
  }
  editScene(t('animation.undo.clip'), clipRenamed(group.value, shown!, name));
};
const edit = (change: (scene: SceneAnimation) => void) => {
  const { playing } = state;
  editScene(t('animation.undo.clip'), change);
  jumpTo('start');
  if (playing) {
    play();
  }
};
const blend = () =>
  edit(clipBlended(group.value, clips.value.shown!, next.value, Math.min(500, Math.max(0, Math.round(+frames.value || 0))), onward.value));
</script>
