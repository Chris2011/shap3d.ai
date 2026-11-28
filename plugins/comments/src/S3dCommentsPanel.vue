<template>
  <div class="s3d-cm">
    <div class="s3d-cm-actions">
      <button class="s3d-btn" @click="editor.setTool(TOOL_ID)">{{ t('comments.panel.add') }}</button>
      <button class="s3d-btn" :disabled="!all.length" @click="copyMarkdown">{{ t('comments.panel.copy') }}</button>
    </div>
    <label class="s3d-check">
      <input type="checkbox" :checked="state.withResolved" @change="setWithResolved(($event.target as HTMLInputElement).checked)" />
      {{ t('comments.panel.withResolved', { count: resolvedCount }) }}
    </label>
    <p v-if="!shown.length" class="s3d-cm-hint">{{ t(all.length ? 'comments.panel.allDone' : 'comments.panel.none') }}</p>
    <article
      v-for="comment in shown"
      :key="comment.number"
      class="s3d-cm-item"
      :class="{ picked: comment.number === state.selected, done: comment.resolved }"
      @click="pick(comment)"
    >
      <header>
        <span class="s3d-cm-number">{{ comment.number }}</span>
        <span class="s3d-cm-date">{{ when(comment.created) }}</span>
      </header>
      <p class="s3d-cm-text">{{ comment.text }}</p>
      <p v-for="(reply, index) in comment.replies" :key="index" class="s3d-cm-reply">
        {{ reply.text }} <span class="s3d-cm-date">· {{ when(reply.created) }}</span>
      </p>
      <template v-if="comment.number === state.selected">
        <input
          class="s3d-input"
          :placeholder="t('comments.panel.reply')"
          :aria-label="t('comments.panel.reply')"
          @keydown.stop
          @keydown.enter="reply(comment, $event)"
        />
        <div class="s3d-cm-actions">
          <button class="s3d-btn" @click.stop="lookAt(editor, comment)">{{ t('comments.panel.look') }}</button>
          <button class="s3d-btn" @click.stop="resolve(comment)">
            {{ t(comment.resolved ? 'comments.panel.reopen' : 'comments.panel.resolve') }}
          </button>
          <button class="s3d-btn" @click.stop="edit(comment)">{{ t('comments.panel.edit') }}</button>
          <button class="s3d-btn" :title="t('comments.panel.remove')" @click.stop="remove(comment)">✕</button>
        </div>
      </template>
    </article>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { addReply, commentsMarkdown, editText, removeComment, setResolved, shownComments, type ModelComment } from './comments';
import { pluginContext, t } from './runtime';
import { commentsOf, lookAt, updateComments, useCommentsState } from './store';
import { TOOL_ID } from './tool';

/** Comments in the model: the list of pins, and what can be done with one – look at it, reply, mark it done, edit, delete. */
const context = pluginContext();
const editor = context.editor;
const state = useCommentsState();

// the model is not reactive – the editor bumps ui.revision after every change
const all = computed(() => {
  void editor.ui.revision;
  return commentsOf(context);
});
const shown = computed(() => shownComments(all.value, state.withResolved));
const resolvedCount = computed(() => all.value.filter((comment) => comment.resolved).length);

const when = (time: number) => new Date(time).toLocaleString(context.i18n.language(), { dateStyle: 'medium', timeStyle: 'short' });
const pick = (comment: ModelComment) => {
  state.selected = comment.number;
  editor.redraw();
};
const setWithResolved = (on: boolean) => {
  state.withResolved = on;
  editor.redraw();
};
const reply = (comment: ModelComment, event: KeyboardEvent) => {
  const input = event.target as HTMLInputElement;
  const text = input.value.trim();
  if (text) {
    updateComments(context, 'comments.undo.reply', (comments) => addReply(comments, comment.number, text, Date.now()));
    input.value = '';
  }
};
const resolve = (comment: ModelComment) =>
  updateComments(context, comment.resolved ? 'comments.undo.reopen' : 'comments.undo.resolve', (comments) =>
    setResolved(comments, comment.number, !comment.resolved),
  );
const edit = async (comment: ModelComment) => {
  const text = (await editor.prompt(t('comments.panel.edit'), comment.text, true))?.trim();
  if (text && text !== comment.text) {
    updateComments(context, 'comments.undo.edit', (comments) => editText(comments, comment.number, text));
  }
};
const remove = async (comment: ModelComment) => {
  if (await editor.confirm(t('comments.panel.confirmRemove', { number: comment.number }))) {
    updateComments(context, 'comments.undo.remove', (comments) => removeComment(comments, comment.number));
    state.selected = null;
  }
};
const copyMarkdown = async () => {
  const text = commentsMarkdown(all.value, `${t('comments.plugin.name')} – ${editor.model.name}`, t('comments.panel.done'), when);
  try {
    await navigator.clipboard.writeText(text);
    editor.toast(t('comments.panel.copied'));
  } catch {
    editor.toast(t('comments.panel.copyFailed'));
  }
};
</script>
