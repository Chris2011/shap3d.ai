<template>
  <div class="s3d-ff">
    <template v-if="selected && data">
      <div class="s3d-ff-heading">{{ selected.definition.name }}</div>
      <span class="s3d-ff-hint">{{ t('freeform.panel.level') }}</span>
      <div class="s3d-ff-row">
        <button
          v-for="level in LEVELS"
          :key="level"
          class="s3d-btn"
          :class="{ active: level === data.level }"
          :title="t('freeform.panel.faces', { count: facesAt(level) })"
          @click="run(`s3d.freeformLevel(${selected.id}, ${level});`)"
        >
          {{ level }}
        </button>
      </div>
      <button class="s3d-btn" :class="{ active: editing }" @click="editor.setTool(editing ? 'select' : EDIT_TOOL)">
        {{ t('freeform.panel.edit') }}
      </button>
      <div v-if="editing" class="s3d-ff-row">
        <button
          v-for="mode in EDIT_MODES"
          :key="mode"
          class="s3d-btn"
          :class="{ active: editMode.mode === mode }"
          :title="t(`freeform.panel.modeHints.${mode}`)"
          @click="chooseMode(mode)"
        >
          {{ t(`freeform.panel.modes.${mode}`) }}
        </button>
      </div>
      <button class="s3d-btn" @click="run(`s3d.freeformToMesh(${selected.id});`)">{{ t('freeform.panel.toMesh') }}</button>
      <p class="s3d-ff-hint">{{ t('freeform.panel.toMeshHint') }}</p>
    </template>
    <p v-else class="s3d-ff-hint">{{ t('freeform.panel.select') }}</p>
    <div class="s3d-ff-heading">{{ t('freeform.panel.new') }}</div>
    <label class="s3d-ff-field">
      <span>{{ t('freeform.panel.size') }}</span>
      <input v-model.number="size" class="s3d-input" type="number" min="1" step="10" @keydown.stop />
    </label>
    <div class="s3d-ff-row">
      <button v-for="kind in CAGE_KINDS" :key="kind" class="s3d-btn" @click="place(kind)">{{ t(`freeform.kinds.${kind}`) }}</button>
    </div>
    <p v-if="error" class="s3d-ff-hint s3d-ff-error">{{ error }}</p>
    <p class="s3d-ff-hint">{{ t('freeform.panel.hint') }}</p>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { freeformOf } from './build';
import { pluginContext, t } from './runtime';
import { CAGE_KINDS, MAX_LEVEL, type CageKind } from './subd';
import { EDIT_MODES, useEditMode, type EditMode } from './mode';
import { EDIT_TOOL } from './tool';

/** Freeform bodies: the selected one's smoothing level, and new ones to start from a box, cylinder or sphere. */
const context = pluginContext();
const editor = context.editor;
const LEVELS = Array.from({ length: MAX_LEVEL + 1 }, (_, level) => level);
const error = ref('');
/** the size of a new body in mm: a box's edge, a cylinder's and a sphere's diameter */
const size = ref(400);

// the selection and the model are not reactive – the editor bumps ui.selRev and ui.revision
const selected = computed(() => {
  void editor.ui.selRev;
  void editor.ui.revision;
  const selection = editor.selected();
  return selection.length === 1 && selection[0].kind === 'instance' ? editor.entities.instances.get(selection[0].id) : undefined;
});
const data = computed(() => {
  void editor.ui.revision;
  return selected.value && freeformOf(selected.value);
});
/** Edit cage is the tool: the modes show */
const editing = computed(() => editor.ui.tool === EDIT_TOOL);
const editMode = useEditMode();
const chooseMode = (mode: EditMode) => {
  editMode.mode = mode;
  editor.refreshStatus();
  editor.redraw();
};
/** how many faces the body has at a level: each one makes four of every face */
const facesAt = (level: number) => data.value!.cage.faces.reduce((sum, face) => sum + (level ? face.length * 4 ** (level - 1) : 1), 0);

/** a script as one undo step; the selection stays where it was */
const run = (code: string) => {
  const keep = editor.selected();
  const result = context.script.run(code);
  error.value = result.ok ? '' : (result.error ?? '');
  editor.select(keep);
};

/** a new body at the origin, selected */
const place = (kind: CageKind) => {
  const metres = Math.max(1, Number(size.value) || 400) / 1000;
  const sizes = kind === 'box' ? { width: metres, height: metres } : { radius: metres / 2, height: metres };
  const result = context.script.run(`s3d.freeform(${JSON.stringify(kind)}, ${JSON.stringify(sizes)});`);
  error.value = result.ok ? '' : (result.error ?? '');
  const made = [...editor.entities.instances.values()].pop();
  if (result.ok && made) {
    editor.select([{ kind: 'instance', id: made.id }]);
  }
};
</script>
