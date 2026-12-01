<template>
  <div v-if="!away" class="s3d-ted fixed z-50" :style="{ left: '64px', bottom: '72px' }">
    <section
      v-if="tedState.open"
      class="s3d-panel absolute bottom-full mb-2 flex max-h-[60vh] w-[19rem] flex-col gap-2 overflow-auto p-3 text-[0.8125rem] shadow-[0_4px_18px_rgba(0,0,0,.18)]"
      role="dialog"
      :aria-label="t('ted.name')"
    >
      <header class="flex items-center gap-2">
        <span class="flex-1 font-bold text-navy">{{ t('ted.name') }}</span>
        <S3dButton small :title="t('ted.pauseHint')" @click="pauseTed">{{ t('ted.pause') }}</S3dButton>
        <S3dCloseButton size="sm" :title="t('ted.close')" @click="tedState.open = false" />
      </header>

      <!-- the message that just came up -->
      <div v-if="lastError" class="flex flex-col gap-1 rounded border border-danger/40 bg-danger/8 p-2" role="status">
        <span class="font-semibold">{{ t('ted.justNow') }}</span>
        <span class="text-ink-2 italic">{{ lastError.text }}</span>
        <p class="m-0">{{ t(`ted.error.${lastError.id}`) }}</p>
        <S3dButton small class="self-start" @click="lastError = null">{{ t('ted.gotIt') }}</S3dButton>
      </div>

      <!-- a tip for the way the model is built, once -->
      <div v-if="tedState.tip" class="flex flex-col gap-1 rounded border border-ok/40 bg-ok-bg p-2" role="status">
        <span class="font-semibold">{{ t('ted.tipTitle') }}</span>
        <p class="m-0">{{ t(`ted.tip.${tedState.tip}`) }}</p>
        <div class="flex gap-2">
          <S3dButton v-if="tipTool" small @click="takeTipTool">{{ t('ted.useTool') }}</S3dButton>
          <S3dButton small @click="dismissTip">{{ t('ted.gotIt') }}</S3dButton>
        </div>
      </div>

      <!-- the tool in hand -->
      <div v-if="coach" class="flex flex-col gap-1">
        <div class="font-semibold">
          {{ coach.name }}<span v-if="coach.key" class="text-ink-2 font-normal"> · {{ coach.key }}</span>
        </div>
        <p class="m-0">{{ coach.desc }}</p>
        <ol v-if="coach.steps.length" class="m-0 ps-5 text-ink-2">
          <li v-for="(step, index) in coach.steps" :key="index">{{ step }}</li>
        </ol>
      </div>
      <p v-else class="m-0">{{ t('ted.hello') }}</p>

      <!-- ask -->
      <S3dTextInput v-model="question" type="search" :placeholder="t('ted.ask')" :aria-label="t('ted.ask')" @keydown.stop />
      <ul v-if="answers.length" class="m-0 flex list-none flex-col gap-2 p-0">
        <li v-for="answer in answers" :key="answer.id" class="flex flex-col gap-1 rounded bg-panel-2 p-2">
          <span class="font-semibold">{{ answer.title }}</span>
          <span class="text-ink-2">{{ answer.text }}</span>
          <S3dButton v-if="answer.tool" small class="self-start" @click="editor.setTool(answer.tool)">{{ t('ted.useTool') }}</S3dButton>
        </li>
      </ul>
      <p v-else-if="question.trim()" class="m-0 text-ink-2">{{ t('ted.unknown') }}</p>
      <S3dButton v-if="aiThere" class="self-start" @click="askAi">{{ t('ted.askAi') }}</S3dButton>
    </section>

    <button
      class="s3d-ted-figure relative block border-0 bg-transparent p-0"
      :class="{ 's3d-ted-thinking': thinking }"
      :title="t('ted.figureHint')"
      :aria-label="t('ted.figureHint')"
      :aria-expanded="tedState.open"
      @click="toggle"
    >
      <!-- Ted: a cube with sunglasses and a grin -->
      <svg width="52" height="56" viewBox="0 0 52 56" aria-hidden="true">
        <ellipse cx="26" cy="53" rx="15" ry="3" fill="rgba(0,0,0,.18)" />
        <polygon points="26,4 47,15 26,26 5,15" fill="#3b5bdb" />
        <polygon points="5,15 26,26 26,50 5,39" fill="#1f2f8a" />
        <polygon points="26,26 47,15 47,39 26,50" fill="#2c41b3" />
        <!-- sunglasses on the right face -->
        <path d="M28 29 L45 20.5 L45 25 Q41 29 37 27.5 L35 28.5 Q33 33 29 33 Z" fill="#111" />
        <path d="M30.5 29.5 L34 27.8" stroke="#6e7fff" stroke-width="1" stroke-linecap="round" />
        <!-- the grin -->
        <path d="M31 38 Q36 39 41 34" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" />
        <!-- a tuft on top -->
        <path d="M24 6 Q26 0 29 5" stroke="#f59f00" stroke-width="2" fill="none" stroke-linecap="round" />
      </svg>
      <span
        v-if="newError || (!tedState.open && (tedState.tip || newTool))"
        class="absolute end-0 top-1 h-2.5 w-2.5 rounded-full"
        :class="newError ? 'bg-danger' : tedState.tip ? 'bg-ok' : 'bg-[#f59f00]'"
        :title="newError ? t('ted.newError') : tedState.tip ? t('ted.newTip') : t('ted.newTool')"
      />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useEditor } from '../../../components/keys';
import S3dButton from '../../../components/ui/S3dButton.vue';
import S3dCloseButton from '../../../components/ui/S3dCloseButton.vue';
import S3dTextInput from '../../../components/ui/S3dTextInput.vue';
import { PANEL_INFO, showPanel } from '../../../components/panelState';
import { TOOL_INFO } from '../../../engine/setup';
import { hasMessage, t } from '../../../i18n';
import { searchHelp, type HelpEntry } from './helpSearch';
import { ERROR_IDS, matchError } from './errors';
import { FAQ_IDS } from './faq';
import { dismissTip, isTedAway, markExplained, markTipGiven, pauseTed, tedState } from './state';
import { TIPS } from './tips';

/** Ted M.: a figure in the corner of the 3D view. He only speaks when clicked – a small dot at most, never a pop-up. */
const editor = useEditor();
const question = ref('');
const thinking = ref(false);

// he is away while paused; checked again when the bubble or the tool changes
const away = computed(() => {
  void tedState.pausedUntil;
  void editor.ui.tool;
  return isTedAway();
});

/** tools that need no explaining – moving the view */
const PLAIN_TOOLS = new Set(['select', 'orbit', 'pan', 'zoom']);

const numbered = (tool: string) => {
  const lines: string[] = [];
  for (let index = 1; hasMessage(`instructor.${tool}.step${index}`); index++) {
    lines.push(t(`instructor.${tool}.step${index}`));
  }
  return lines;
};

/** the tool in hand, explained – as the Instructor panel does, in short */
const coach = computed(() => {
  const tool = editor.ui.tool;
  if (PLAIN_TOOLS.has(tool) || !hasMessage(`instructor.${tool}.desc`)) {
    return null;
  }
  const info = TOOL_INFO[tool];
  return { name: info?.name ?? tool, key: info?.key, desc: t(`instructor.${tool}.desc`), steps: numbered(tool) };
});
const newTool = computed(() => !!coach.value && !tedState.explained.includes(editor.ui.tool));

/** what Ted knows: his questions and answers, and every tool with its explanation */
const entries = computed<HelpEntry[]>(() => [
  ...FAQ_IDS.map((id) => ({ id: `faq.${id}`, title: t(`ted.faq.${id}.q`), text: t(`ted.faq.${id}.a`) })),
  ...Object.values(TOOL_INFO)
    .filter((info) => hasMessage(`instructor.${info.id}.desc`))
    .map((info) => ({ id: `tool.${info.id}`, title: info.name, text: t(`instructor.${info.id}.desc`), tool: info.id })),
]);
const answers = computed(() => searchHelp(question.value, entries.value));
// a short turn while he looks something up
watch(question, () => {
  thinking.value = true;
  setTimeout(() => (thinking.value = false), 400);
});

const toggle = () => {
  tedState.open = !tedState.open;
};
// what the bubble shows counts as explained
watch(
  () => [tedState.open, editor.ui.tool] as const,
  ([open, tool]) => {
    if (open && coach.value) {
      markExplained(tool);
    }
  },
);

/** the last message Ted can explain – a red dot until his bubble showed it */
const lastError = ref<{ id: string; text: string } | null>(null);
const errorSeen = ref(false);
const newError = computed(() => !!lastError.value && !errorSeen.value);
const errorTexts = computed(() => Object.fromEntries(ERROR_IDS.map((id) => [id, t(`toast.${id}`)])));
watch(
  () => editor.ui.toast,
  (toast) => {
    const id = toast ? matchError(toast, errorTexts.value) : null;
    if (id) {
      lastError.value = { id, text: toast };
      errorSeen.value = tedState.open;
    }
  },
);
watch(
  () => tedState.open,
  (open) => {
    if (open && lastError.value) {
      errorSeen.value = true;
    }
  },
);

// a tip shown counts as given – it stays until his bubble closes or "Got it"
const tipTool = computed(() => TIPS.find((tip) => tip.id === tedState.tip)?.tool ?? null);
const takeTipTool = () => {
  editor.setTool(tipTool.value!);
  dismissTip();
};
watch(
  () => [tedState.open, tedState.tip] as const,
  ([open, tip], [wasOpen]) => {
    if (open && tip) {
      markTipGiven();
    } else if (!open && wasOpen && tip && tedState.tipsGiven.includes(tip)) {
      tedState.tip = null;
    }
  },
);

const AI_PANEL = 'ai.chat';
const aiThere = computed(() => PANEL_INFO.some((panel) => panel.id === AI_PANEL));
const askAi = () => {
  showPanel(AI_PANEL);
  tedState.open = false;
};
</script>

<style scoped>
.s3d-ted-figure {
  cursor: pointer;
  animation: s3d-ted-bob 3.2s ease-in-out infinite;
}
.s3d-ted-figure:focus-visible {
  outline: 2px solid var(--s3d-accent, #1c7ed6);
  border-radius: 0.5rem;
}
.s3d-ted-thinking svg {
  animation: s3d-ted-think 0.4s ease-in-out;
}
@keyframes s3d-ted-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-3px);
  }
}
@keyframes s3d-ted-think {
  50% {
    transform: rotate(-8deg) scale(1.04);
  }
}
@media (prefers-reduced-motion: reduce) {
  .s3d-ted-figure,
  .s3d-ted-thinking svg {
    animation: none;
  }
}
</style>
