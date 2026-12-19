<template>
  <S3dBenchmark v-if="dialog?.kind === 'benchmark'" />
  <S3dModalDialog v-else-if="dialog" panel-class="w-95 overflow-auto px-4.5 py-4" @close="cancel">
    <!-- prompt -->
    <template v-if="dialog.kind === 'prompt'">
      <div class="mb-3 text-[0.9375rem] font-semibold">{{ dialog.data.title }}</div>
      <textarea
        v-if="dialog.data.multiline"
        ref="first"
        v-model="val"
        class="s3d-input h-17.5 resize-y px-2 py-1.5"
        @keydown.enter.exact.prevent="ok"
        @keydown.esc="cancel"
      ></textarea>
      <S3dTextInput v-else :ref="keepFirst" v-model="val" @keydown.enter="ok" @keydown.esc="cancel" />
      <div class="mt-3.5 flex justify-end gap-2">
        <S3dButton @click="cancel">{{ t('common.cancel') }}</S3dButton
        ><S3dButton primary @click="ok">{{ t('common.ok') }}</S3dButton>
      </div>
    </template>
    <!-- confirm -->
    <template v-else-if="dialog.kind === 'confirm'">
      <div class="mb-3 text-[0.9375rem] font-semibold">{{ dialog.data.title }}</div>
      <div class="mt-3.5 flex justify-end gap-2">
        <S3dButton @click="answer(false)">{{ t('common.no') }}</S3dButton
        ><S3dButton :ref="keepFirst" primary @click="answer(true)">{{ t('common.yes') }}</S3dButton>
      </div>
    </template>
    <!-- a question with a few answers -->
    <template v-else-if="dialog.kind === 'choose'">
      <div class="mb-2 text-[0.9375rem] font-semibold">{{ dialog.data.title }}</div>
      <p class="m-0 text-[0.8125rem] text-ink-2">{{ dialog.data.text }}</p>
      <div class="mt-3.5 flex flex-wrap justify-end gap-2">
        <S3dButton @click="dialog.data.resolve(null)">{{ t('common.cancel') }}</S3dButton>
        <S3dButton
          v-for="(choice, index) in dialog.data.choices"
          :key="choice.id"
          :ref="index === dialog.data.choices.length - 1 ? keepFirst : undefined"
          :primary="index === dialog.data.choices.length - 1"
          @click="dialog.data.resolve(choice.id)"
          >{{ choice.label }}</S3dButton
        >
      </div>
    </template>
    <!-- a few options -->
    <template v-else-if="dialog.kind === 'options'">
      <div class="mb-3 text-[0.9375rem] font-semibold">{{ dialog.data.title }}</div>
      <div class="grid gap-2">
        <template v-for="option in dialog.data.options" :key="option.id">
          <label v-if="option.choices" class="grid gap-1">
            <span class="s3d-label">{{ localize(option.label) }}</span>
            <S3dSelect :model-value="optionValues[option.id] as string" @update:model-value="optionValues[option.id] = $event">
              <option v-for="choice in option.choices" :key="choice.value" :value="choice.value">{{ localize(choice.label) }}</option>
            </S3dSelect>
          </label>
          <S3dCheckbox v-else :model-value="optionValues[option.id] as boolean" @update:model-value="optionValues[option.id] = $event">
            {{ localize(option.label) }}</S3dCheckbox
          >
        </template>
      </div>
      <div class="mt-3.5 flex justify-end gap-2">
        <S3dButton @click="dialog.data.resolve(null)">{{ t('common.cancel') }}</S3dButton
        ><S3dButton :ref="keepFirst" primary @click="dialog.data.resolve({ ...optionValues })">{{ t('common.ok') }}</S3dButton>
      </div>
    </template>
    <!-- help -->
    <template v-else-if="dialog.kind === 'help'">
      <div class="mb-3 text-[0.9375rem] font-semibold">{{ t('dialogs.helpTitle') }}</div>
      <div class="grid gap-1">
        <div v-for="row in HELP" :key="row[0]" class="flex items-baseline gap-2.5">
          <kbd class="min-w-32 rounded-[3px] border border-line-2 bg-surface-2 px-1.5 text-center font-mono text-[0.6875rem]/[1.6]">{{
            row[0]
          }}</kbd
          ><span>{{ row[1] }}</span>
        </div>
      </div>
      <div class="mt-3.5 flex justify-end gap-2">
        <S3dButton :ref="keepFirst" primary @click="editor.ui.dialog = null">{{ t('common.close') }}</S3dButton>
      </div>
    </template>
  </S3dModalDialog>
</template>

<script setup lang="ts">
import S3dBenchmark from './S3dBenchmark.vue';
import S3dButton from './ui/S3dButton.vue';
import S3dCheckbox from './ui/S3dCheckbox.vue';
import S3dModalDialog from './ui/S3dModalDialog.vue';
import S3dSelect from './ui/S3dSelect.vue';
import S3dTextInput from './ui/S3dTextInput.vue';
import { ref, shallowRef, computed, watch, nextTick, reactive } from 'vue';
import { useEditor } from './keys';
import { t, localize, shortcutLabel } from '../i18n';

const editor = useEditor();
const dialog = computed(() => editor.ui.dialog);
const val = ref('');
const optionValues = ref<Record<string, string | boolean>>({});
const first = shallowRef<HTMLElement | null>(null);
/** the element to focus – a library component hands over its root element */
const keepFirst = (target: unknown) => {
  first.value = (target as { $el?: HTMLElement } | null)?.$el ?? (target as HTMLElement | null);
};
watch(dialog, (current) => {
  if (current?.kind === 'prompt') {
    val.value = current.data.value ?? '';
  }
  if (current?.kind === 'options') {
    optionValues.value = Object.fromEntries(
      current.data.options.map((option: { id: string; value: string | boolean }) => [option.id, option.value]),
    );
  }
  nextTick(() => {
    (first.value as any)?.focus?.();
    (first.value as any)?.select?.();
  });
});
const ok = () => {
  dialog.value?.data.resolve(val.value);
};
const cancel = () => {
  const current = dialog.value;
  if (!current) {
    return;
  }
  if (current.kind === 'prompt' || current.kind === 'options' || current.kind === 'choose') {
    current.data.resolve(null);
  } else if (current.kind === 'confirm') {
    current.data.resolve(false);
  } else {
    editor.ui.dialog = null;
  }
};
const answer = (accepted: boolean) => {
  dialog.value?.data.resolve(accepted);
};
/** [keys, what they do]; texts from `dialogs.help.*` */
const HELP = computed((): [string, string][] => [
  [shortcutLabel('Space'), t('tools.select')],
  ['L', t('tools.line')],
  ['R', t('tools.rectangle')],
  ['C', t('tools.circle')],
  ['A', t('dialogs.help.arc2')],
  ['P', t('tools.pushpull')],
  ['F', t('tools.offset')],
  ['M', t('dialogs.help.move')],
  ['Q', t('tools.rotate')],
  ['S', t('tools.scale')],
  ['T', t('tools.tape')],
  ['E', t('tools.eraser')],
  ['B', t('tools.paint')],
  [t('dialogs.help.orbitKeys'), t('tools.orbit')],
  [t('dialogs.help.panKeys'), t('tools.pan')],
  [t('dialogs.help.zoomKeys'), t('dialogs.help.zoom')],
  [shortcutLabel('Shift+Z'), t('commands.zoomExtents')],
  ['G', t('undo.makeComponent')],
  [t('dialogs.help.arrowKeys'), t('dialogs.help.lockAxis')],
  [t('dialogs.help.shiftHold'), t('dialogs.help.lockDirection')],
  [t('dialogs.help.typeNumbers'), t('dialogs.help.vcb')],
  [t('dialogs.help.doubleClick'), t('dialogs.help.doubleClickAction')],
  [t('dialogs.help.tripleClick'), t('dialogs.help.tripleClickAction')],
  [shortcutLabel('Esc'), t('dialogs.help.escape')],
  [`${shortcutLabel('Ctrl+Z')} / ${shortcutLabel('Ctrl+Y')}`, t('dialogs.help.undoRedo')],
  [shortcutLabel('Del'), t('dialogs.help.deleteSelection')],
  ['Alt+K', t('commands.xray')],
]);
</script>
