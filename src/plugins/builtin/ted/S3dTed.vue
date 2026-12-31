<template>
  <!-- below the toolbars (z-24 and up) and what they open, but over a plugin's workspace (z-29) -->
  <div v-if="!away" class="s3d-ted fixed" :class="workspaceState.active ? 'z-29' : 'z-23'" :style="{ left: '64px', bottom: '72px' }">
    <section
      v-if="tedState.open"
      class="s3d-panel absolute bottom-full mb-2 flex max-h-[60vh] w-[19rem] flex-col gap-2 overflow-auto p-3 text-[0.8125rem] shadow-[0_4px_18px_rgba(0,0,0,.18)]"
      role="dialog"
      :aria-label="t('ted.name')"
      @keydown.esc="tedState.open = false"
    >
      <header class="flex items-center gap-1.5">
        <span class="flex-1 truncate font-bold whitespace-nowrap text-navy">{{ t('ted.name') }}</span>
        <S3dButton small class="shrink-0" :title="t('ted.pauseHint')" @click="pauseTed">{{ t('ted.pause') }}</S3dButton>
        <S3dCloseButton size="sm" class="shrink-0" :title="t('ted.close')" @click="tedState.open = false" />
      </header>

      <!-- clicked before his voice is there: he says it aloud as soon as it is -->
      <p v-if="voiceState.kind === 'loading'" class="m-0 rounded bg-panel-2 p-2 text-ink-2" role="status">{{ t('ted.voiceSoon') }}</p>

      <!-- the message that just came up -->
      <div v-if="lastError" class="flex flex-col gap-1 rounded border border-danger/40 bg-danger/8 p-2" role="status">
        <span class="font-semibold">{{ t('ted.justNow') }}</span>
        <span class="text-ink-2 italic">{{ lastError.text }}</span>
        <p class="m-0">{{ t(`ted.error.${lastError.id}`) }}</p>
        <S3dButton small class="self-start" @click="lastError = null">{{ t('ted.gotIt') }}</S3dButton>
      </div>

      <!-- the model check, when asked -->
      <div v-if="tedState.findings" class="flex flex-col gap-1 rounded bg-panel-2 p-2" role="status">
        <span class="font-semibold">{{ t('ted.check.title') }}</span>
        <p v-if="!tedState.findings.length" class="m-0">{{ t('ted.check.clean') }}</p>
        <ul v-else class="m-0 flex list-none flex-col gap-1.5 p-0">
          <li v-for="(finding, index) in tedState.findings" :key="index" class="flex flex-col gap-1">
            <span>{{ t(finding.key, finding.params) }}</span>
            <S3dButton v-if="finding.action" small class="self-start" @click="act(finding)">
              {{ t(finding.action.kind === 'purge' ? 'ted.check.purge' : 'ted.check.show') }}
            </S3dButton>
          </li>
        </ul>
        <S3dButton small class="self-start" @click="tedState.findings = null">{{ t('ted.gotIt') }}</S3dButton>
      </div>

      <!-- what is new since the last update -->
      <div v-if="tedState.news" class="flex flex-col gap-1 rounded border border-blue/40 bg-sel p-2" role="status">
        <template v-for="version in tedState.news" :key="version.version">
          <span class="font-semibold">{{ t('ted.news.title', { version: version.version }) }}</span>
          <ul class="m-0 flex list-none flex-col gap-1 p-0">
            <li v-for="item in version.items.slice(0, NEWS_SHOWN)" :key="item.title">
              <b>{{ item.title }}</b
              ><span v-if="item.text" class="text-ink-2"> – {{ item.text }}</span>
            </li>
          </ul>
          <span v-if="version.items.length > NEWS_SHOWN || version.fixes" class="text-ink-2">
            {{ newsMore(version) }}
          </span>
        </template>
        <S3dButton small class="self-start" @click="newsSeen">{{ t('ted.gotIt') }}</S3dButton>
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

      <!-- a lesson under way: its steps, each ticked off as soon as the model shows it -->
      <div v-if="lesson" class="flex flex-col gap-1 rounded border border-blue/40 bg-sel p-2" role="status">
        <span class="font-semibold">{{ t(`ted.lesson.${lesson.id}.name`) }}</span>
        <ol class="m-0 flex list-none flex-col gap-1 p-0">
          <li
            v-for="(step, index) in lesson.steps"
            :key="step.id"
            class="flex gap-1.5"
            :class="{ 'text-ink-2': tedState.lessonDone[index], 'font-semibold': index === progress.current }"
          >
            <span class="w-4 shrink-0" aria-hidden="true">{{ tedState.lessonDone[index] ? '✓' : `${index + 1}.` }}</span>
            <span>{{ t(`ted.lesson.${lesson.id}.${step.id}`) }}</span>
          </li>
        </ol>
        <p v-if="progress.finished" class="m-0 font-semibold">{{ t('ted.lessons.finished') }}</p>
        <div class="flex gap-2">
          <S3dButton v-if="!progress.finished" small @click="editor.setTool(lesson.steps[progress.current].tool)">
            {{ t('ted.useTool') }}
          </S3dButton>
          <S3dButton small @click="endLesson">{{ t(progress.finished ? 'ted.lessons.close' : 'ted.lessons.stop') }}</S3dButton>
        </div>
      </div>
      <!-- the lessons to pick from -->
      <div v-else-if="tedState.lessonList" class="flex flex-col gap-1 rounded bg-panel-2 p-2">
        <span class="font-semibold">{{ t('ted.lessons.title') }}</span>
        <p class="m-0">{{ t('ted.lessons.pick') }}</p>
        <S3dButton
          v-for="each in LESSONS"
          :key="each.id"
          small
          class="self-start"
          @click="startLesson(editor, each.id, t(`ted.lesson.${each.id}.name`))"
        >
          {{ t(`ted.lesson.${each.id}.name`) }}<span v-if="tedState.lessonsFinished.includes(each.id)"> ✓</span>
        </S3dButton>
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
      <S3dTextInput
        v-model="question"
        type="search"
        :placeholder="t('ted.ask')"
        :aria-label="t('ted.ask')"
        @keydown.esc="tedState.open = false"
        @keydown.stop
      />
      <ul v-if="answers.length" class="m-0 flex list-none flex-col gap-2 p-0">
        <li v-for="answer in answers" :key="answer.id" class="flex flex-col gap-1 rounded bg-panel-2 p-2">
          <span class="font-semibold">{{ answer.title }}</span>
          <span class="text-ink-2">{{ answer.text }}</span>
          <S3dButton v-if="answer.tool" small class="self-start" @click="editor.setTool(answer.tool)">{{ t('ted.useTool') }}</S3dButton>
        </li>
      </ul>
      <p v-else-if="question.trim()" class="m-0 text-ink-2">{{ t('ted.unknown') }}</p>
      <div class="flex flex-wrap gap-2">
        <S3dButton @click="runCheck">{{ t('ted.check.run') }}</S3dButton>
        <S3dButton v-if="!lesson" :aria-pressed="tedState.lessonList" @click="tedState.lessonList = !tedState.lessonList">
          {{ t('ted.lessons.title') }}
        </S3dButton>
        <S3dButton v-if="aiThere" @click="askAi">{{ t('ted.askAi') }}</S3dButton>
      </div>
      <!-- the 3D figure costs graphics power; the drawing costs nothing -->
      <S3dCheckbox :model-value="tedState.figure3d" :title="t('ted.figure3dHint')" @update:model-value="setFigure3d">
        {{ t('ted.figure3d') }}
      </S3dCheckbox>
      <S3dCheckbox
        :model-value="tedState.voice && canSpeak"
        :disabled="!canSpeak"
        :title="t(canSpeak ? 'ted.voiceHint' : 'ted.noVoice', { size: VOICE_MEGABYTES })"
        @update:model-value="setVoice"
      >
        {{ t('ted.voice') }}
        <span v-if="voiceState.kind === 'failed'" class="text-ink-2" role="status"> – {{ t('ted.voiceFailed') }}</span>
      </S3dCheckbox>
    </section>

    <button
      class="s3d-ted-figure relative block border-0 bg-transparent p-0"
      :title="t('ted.figureHint')"
      :aria-label="t('ted.figureHint')"
      :aria-expanded="tedState.open"
      @click="toggle"
    >
      <!-- Ted in 3D (tedModel.ts); while he loads and without WebGL, this drawing of him -->
      <S3dTedFigure
        :key="String(tedState.figure3d)"
        :use3d="tedState.figure3d"
        :says="says"
        :spoken="spoken"
        :puzzled="puzzled"
        :happy="happy"
        :yawn="yawning"
        :hat="winter"
        :alert="!!dot && !newError"
        :shake="newError"
      >
        <svg width="166" height="190" viewBox="0 0 56 64" aria-hidden="true">
          <defs>
            <radialGradient id="s3d-ted-skin" cx="0.38" cy="0.35" r="0.75">
              <stop offset="0" stop-color="#f6d2b4" />
              <stop offset="1" stop-color="#d9a37f" />
            </radialGradient>
            <linearGradient id="s3d-ted-jacket" x1="0" x2="1">
              <stop offset="0" stop-color="#4a5a73" />
              <stop offset="0.55" stop-color="#36445a" />
              <stop offset="1" stop-color="#232d3d" />
            </linearGradient>
            <linearGradient id="s3d-ted-roll" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stop-color="#8fb8ff" />
              <stop offset="1" stop-color="#3f74d6" />
            </linearGradient>
          </defs>
          <ellipse cx="28" cy="61" rx="17" ry="2.6" fill="rgba(0,0,0,.2)" />
          <!-- jacket and shoulders -->
          <path d="M9 60 Q9 43 19 39 L28 37 L37 39 Q47 43 47 60 Z" fill="url(#s3d-ted-jacket)" />
          <!-- shirt and tie -->
          <path d="M22 38.5 L28 50 L34 38.5 Z" fill="#f4f6f8" />
          <path d="M27 40 L29 40 L30 47 L28 51 L26 47 Z" fill="#9c2b3a" />
          <path d="M22 38.5 L26 44 L24 45.5 Z M34 38.5 L30 44 L32 45.5 Z" fill="#2a3547" />
          <!-- neck -->
          <path d="M24.5 33 L31.5 33 L31 38.5 L25 38.5 Z" fill="#d49c78" />
          <!-- ears and head -->
          <ellipse cx="17.6" cy="23.5" rx="2.2" ry="3.2" fill="#dca783" />
          <ellipse cx="38.4" cy="23.5" rx="2.2" ry="3.2" fill="#d49c78" />
          <ellipse cx="28" cy="22" rx="10.5" ry="12" fill="url(#s3d-ted-skin)" />
          <!-- hair, swept to one side -->
          <path d="M17.4 20 Q16.5 9 27 8.6 Q37.8 8.4 38.8 19 Q36 13.5 30 14.6 Q24 12.8 19.8 16.2 Q18.4 17.6 17.4 20 Z" fill="#5a3a22" />
          <path d="M21 14.8 Q26 11 33 12.2" stroke="#7a5233" stroke-width="1" fill="none" stroke-linecap="round" />
          <!-- brows, eyes, smile -->
          <path
            d="M21.6 19.4 Q24 18.2 26 19.2 M30 19.2 Q32 18.2 34.4 19.4"
            stroke="#4a2f1c"
            stroke-width="1.1"
            fill="none"
            stroke-linecap="round"
          />
          <ellipse cx="24" cy="22.6" rx="1.15" ry="1.4" fill="#2b2b2b" />
          <ellipse cx="32" cy="22.6" rx="1.15" ry="1.4" fill="#2b2b2b" />
          <circle cx="24.4" cy="22.1" r="0.35" fill="#fff" />
          <circle cx="32.4" cy="22.1" r="0.35" fill="#fff" />
          <ellipse v-if="yawning" cx="28" cy="29" rx="2.2" ry="2.6" fill="#5a2a22" />
          <path v-else-if="happy" d="M23.4 27.6 Q28 33 32.6 27.6 Z" fill="#5a2a22" />
          <path v-else d="M24.2 28 Q28 31 31.8 28" stroke="#8a4b37" stroke-width="1.2" fill="none" stroke-linecap="round" />
          <!-- a hat in winter, its tip hanging down with the bobble -->
          <g v-if="winter">
            <path d="M17 17 Q18 5 29 2.6 Q40 1.4 44.5 13 L42.6 13.6 Q40 7.6 36.4 8.4 Q38.6 12 39 17 Z" fill="#b0141f" />
            <rect x="16" y="14.5" width="24" height="4" rx="2" fill="#f2efe9" />
            <circle cx="43.8" cy="14.6" r="2.6" fill="#f2efe9" />
          </g>
          <!-- a roll of plans under his arm -->
          <g transform="rotate(-24 41 50)">
            <rect x="30" y="47" width="22" height="6" rx="1" fill="url(#s3d-ted-roll)" />
            <ellipse cx="52" cy="50" rx="1.6" ry="3" fill="#cfe0ff" />
            <ellipse cx="52" cy="50" rx="0.6" ry="1.2" fill="#3f74d6" />
          </g>
          <!-- the hand holding it -->
          <ellipse cx="38.5" cy="52.5" rx="2.6" ry="2.2" fill="#d9a37f" />
        </svg>
      </S3dTedFigure>
      <span v-if="dot" class="absolute end-0 top-1 h-2.5 w-2.5 rounded-full" :class="dot.color" :title="dot.title" />
    </button>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { refDebounced, useEventListener, useIdle } from '@vueuse/core';
import { useEditor } from '../../../components/keys';
import S3dButton from '../../../components/ui/S3dButton.vue';
import S3dCheckbox from '../../../components/ui/S3dCheckbox.vue';
import S3dCloseButton from '../../../components/ui/S3dCloseButton.vue';
import S3dTextInput from '../../../components/ui/S3dTextInput.vue';
import { PANEL_INFO, showPanel } from '../../../components/panelState';
import { workspaceState } from '../../uiExtensions';
import { TOOL_INFO } from '../../../engine/setup';
import { hasMessage, language, t } from '../../../i18n';
import { searchHelp, type HelpEntry } from './helpSearch';
import { ERROR_IDS, matchError } from './errors';
import { FAQ_IDS } from './faq';
import {
  dismissTip,
  endLesson,
  isTedAway,
  markExplained,
  markTipGiven,
  newsSeen,
  pauseTed,
  setFigure3d,
  setVoice,
  startLesson,
  tedState,
} from './state';
import { LESSONS } from './lessons';
import type { VersionNews } from './news';
import { checkModel, type Finding } from './modelCheck';
import { TIPS } from './tips';
import { secondsOf, soundsOf } from './speech';
import { canSpeak, hush, readAloud, spoken, voiceState } from './voice';
import { VOICE_MEGABYTES } from './voiceModel';
import S3dTedFigure from './S3dTedFigure.vue';

/** Ted M.: a figure in the corner of the 3D view. He only speaks when clicked – a small dot at most, never a pop-up. */
const editor = useEditor();
const question = ref('');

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
/** the question once typing has paused – he reacts to that, not to every key */
const asked = refDebounced(question, 700);

const toggle = () => {
  tedState.open = !tedState.open;
};
// Esc closes his bubble wherever the focus is (inside it, the question field hands Esc on itself)
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
  if (event.key === 'Escape' && tedState.open) {
    tedState.open = false;
  }
});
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

/** the lesson under way and how far the model is */
const lesson = computed(() => LESSONS.find((each) => each.id === tedState.lesson) ?? null);
const progress = computed(() => {
  const done = tedState.lessonDone;
  return { current: done.indexOf(false), finished: done.length > 0 && done.every(Boolean) };
});

/** a question he has no answer to (once typing has paused): brows up, head tilted */
const puzzled = computed(() => !!asked.value.trim() && !searchHelp(asked.value, entries.value).length);

/** his moods: glad when the model is saved, yawning after a long pause, a bobble hat in winter */
const happy = ref(false);
const yawning = ref(false);
const winter = [11, 0, 1].includes(new Date().getMonth());
/** a gesture on for a moment – the figure starts it when it switches on */
const moment = (gesture: typeof happy, milliseconds: number) => {
  gesture.value = true;
  setTimeout(() => (gesture.value = false), milliseconds);
};
// saved, not loaded: a model just opened has no undo steps
watch(
  () => editor.ui.saved,
  (saved) => saved && editor.ui.canUndo && moment(happy, 1500),
);
/** five minutes without mouse or keys: he yawns, and again now and then until you are back */
const { idle } = useIdle(5 * 60_000);
let yawnTimer: ReturnType<typeof setInterval> | undefined;
watch(idle, (asleep) => {
  clearInterval(yawnTimer);
  if (asleep) {
    moment(yawning, 3200);
    yawnTimer = setInterval(() => moment(yawning, 3200), 45_000);
  }
});
onBeforeUnmount(() => clearInterval(yawnTimer));

/** the text at the top of his bubble, or the answer to a question just typed */
const message = (isAnswer: boolean) => {
  if (isAnswer && asked.value.trim()) {
    return answers.value[0]?.text ?? t('ted.unknown');
  }
  if (lastError.value) {
    return t(`ted.error.${lastError.value.id}`);
  }
  if (tedState.findings) {
    return tedState.findings.length ? tedState.findings.map(({ key, params }) => t(key, params)).join('. ') : t('ted.check.clean');
  }
  if (tedState.news) {
    return tedState.news.flatMap(({ items }) => items.map(({ title }) => title)).join('. ');
  }
  if (tedState.tip) {
    return t(`ted.tip.${tedState.tip}`);
  }
  if (lesson.value) {
    const { id, steps } = lesson.value;
    return progress.value.finished ? t('ted.lessons.finished') : t(`ted.lesson.${id}.${steps[progress.value.current].id}`);
  }
  return coach.value ? [coach.value.desc, ...coach.value.steps].join(' ') : t('ted.hello');
};

/** he says it when his bubble opens, when a question has been typed and when it shows something new */
const says = ref('');
let talkTimer: ReturnType<typeof setTimeout> | undefined;
/** he greets once; opened again, his bubble shows the greeting without a word */
let greeted = false;
const quiet = () => {
  clearTimeout(talkTimer);
  hush();
  says.value = '';
};
const talk = (text: string) => {
  quiet();
  if (text === t('ted.hello')) {
    if (greeted) {
      return;
    }
    // aloud it counts once it is heard (below): his voice may still be loading
    greeted = !(tedState.voice && canSpeak);
  }
  if (tedState.voice && canSpeak) {
    void readAloud(text, language.value.split('-')[0]);
    return;
  }
  says.value = text;
  talkTimer = setTimeout(() => (says.value = ''), secondsOf(soundsOf(text)) * 1000);
};
watch(
  () =>
    [
      tedState.open,
      asked.value,
      tedState.voice,
      tedState.findings,
      tedState.tip,
      tedState.news,
      tedState.lessonDone.filter(Boolean).length,
      coach.value?.name,
    ] as const,
  ([open, latest, voice], [, before, hadVoice]) => {
    // switched on: heard at once
    greeted &&= !voice || hadVoice;
    // the question taken out again is no reason to speak
    if (open && (latest.trim() || latest === before)) {
      talk(message(latest !== before));
    } else {
      quiet();
    }
  },
);
watch(spoken, (now) => {
  greeted ||= !!now && t('ted.hello').startsWith(now.text);
});
onBeforeUnmount(quiet);

/** the dot on his figure: a message to explain, a tip, news, a tool new to him – in that order; he nods when it comes */
const dot = computed(() => {
  if (newError.value) {
    return { color: 'bg-danger', title: t('ted.newError') };
  }
  if (tedState.open) {
    return null;
  }
  if (tedState.tip) {
    return { color: 'bg-ok', title: t('ted.newTip') };
  }
  if (tedState.news) {
    return { color: 'bg-blue', title: t('ted.news.dot') };
  }
  return newTool.value ? { color: 'bg-[#f59f00]', title: t('ted.newTool') } : null;
});

/** news per version: the first few, then how many more and the fixes */
const NEWS_SHOWN = 6;
const newsMore = (version: VersionNews) =>
  [
    version.items.length > NEWS_SHOWN ? t('ted.news.more', { count: version.items.length - NEWS_SHOWN }) : '',
    version.fixes ? t('ted.news.fixes', { count: version.fixes }) : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** the model check: asked again after each fix, so the list shows what is left */
const runCheck = () => {
  tedState.findings = checkModel(editor);
};
const act = (finding: Finding) => {
  finding.action!.run();
  if (finding.action!.kind === 'purge') {
    runCheck();
  }
};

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
}
/* the drawing bobs; the 3D figure moves by itself */
.s3d-ted-figure svg {
  animation: s3d-ted-bob 3.2s ease-in-out infinite;
}
.s3d-ted-figure:focus-visible {
  outline: 2px solid var(--s3d-accent, #1c7ed6);
  border-radius: 0.5rem;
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
@media (prefers-reduced-motion: reduce) {
  .s3d-ted-figure svg {
    animation: none;
  }
}
</style>
