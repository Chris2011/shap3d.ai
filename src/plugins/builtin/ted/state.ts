import { reactive } from 'vue';
import type { PluginContext } from '../../types';
import { tipFor, WINDOW, type TedEvent, type TipId } from './tips';
import { compareVersions, newsSince, type VersionNews } from './news';
import type { Finding } from './modelCheck';
import type { Editor } from '../../../engine/editor';
import { openNewTab } from '../../../engine/modelTabs';
import { LESSONS, lessonProgress, modelFacts } from './lessons';

/**
 * Ted's state: whether his bubble is open, until when he takes a break (he stays away until then), and the tools he has
 * explained already – a new one gets the small dot on his figure, once. A tip he has for the way the model is built
 * shows the same way, once each (`tipsGiven`).
 */
export const tedState = reactive({
  open: false,
  pausedUntil: 0,
  explained: [] as string[],
  tip: null as TipId | null,
  tipsGiven: [] as string[],
  /** what is new since the version last seen – shown as a dot until "Got it" */
  news: null as VersionNews[] | null,
  /** what the model check found – null until asked */
  findings: null as Finding[] | null,
  /** Ted as a 3D figure (WebGL, drawn 30 times a second) or as a drawing that needs nothing */
  figure3d: true,
  /** he reads his texts aloud – off until switched on */
  voice: false,
  /** switched off in View › Show Ted – away until switched on again */
  hidden: false,
  /** the lesson under way (its id) and which of its steps the model shows done */
  lesson: null as string | null,
  lessonDone: [] as boolean[],
  /** the lessons finished once – kept, they get a tick */
  lessonsFinished: [] as string[],
  /** the list of lessons to pick from, shown in his bubble */
  lessonList: false,
});

/** what happened lately – only kept in memory */
const events: TedEvent[] = [];

let storage: PluginContext['storage'] | null = null;

/** reads what Ted keeps between sessions – called when the plugin starts */
export const loadTed = (context: PluginContext) => {
  storage = context.storage;
  tedState.pausedUntil = Number(storage.get('pausedUntil', 0)) || 0;
  tedState.explained = (storage.get('explained', []) as string[]).filter((id) => typeof id === 'string');
  tedState.tipsGiven = (storage.get('tipsGiven', []) as string[]).filter((id) => typeof id === 'string');
  tedState.figure3d = storage.get<boolean>('figure3d', true);
  tedState.voice = storage.get<boolean>('voice', false);
  tedState.hidden = storage.get<boolean>('hidden', false);
  tedState.lessonsFinished = (storage.get('lessonsFinished', []) as string[]).filter((id) => typeof id === 'string');
};

/** 3D figure or drawing – kept for next time */
export const setFigure3d = (on: boolean) => {
  tedState.figure3d = on;
  storage?.set('figure3d', on);
};

/** reading aloud on or off – kept for next time */
export const setVoice = (on: boolean) => {
  tedState.voice = on;
  storage?.set('voice', on);
};

/** the CHANGELOG, loaded only when there is news – it is too big to always come along */
const changelog = async () => (await import('../../../../CHANGELOG.md?raw')).default;

/**
 * After an update: the news since the version last seen. The very first start only remembers the version – someone
 * new to the app needs no list of changes.
 */
export const checkNews = async () => {
  const seen = String(storage?.get('seenVersion', '') ?? '');
  if (!seen) {
    storage?.set('seenVersion', __APP_VERSION__);
  } else if (compareVersions(seen, __APP_VERSION__) < 0) {
    const news = newsSince(await changelog(), seen, __APP_VERSION__);
    tedState.news = news.length ? news : null;
  }
};

/** "What's new?" asked: the news of the version running */
export const showNews = async () => {
  tedState.news = newsSince(await changelog(), '0', __APP_VERSION__).slice(0, 1);
};

/** "Got it": the news go until the next update */
export const newsSeen = () => {
  tedState.news = null;
  storage?.set('seenVersion', __APP_VERSION__);
};

/** Ted notices a step or a tool – a tip that fits waits as a dot on his figure */
export const noticeEvent = (event: TedEvent) => {
  events.push(event);
  events.splice(0, Math.max(0, events.length - WINDOW));
  tedState.tip ??= tipFor(events, tedState.tipsGiven);
};

/** the tip was shown: never again */
export const markTipGiven = () => {
  if (tedState.tip && !tedState.tipsGiven.includes(tedState.tip)) {
    tedState.tipsGiven.push(tedState.tip);
    storage?.set('tipsGiven', [...tedState.tipsGiven]);
  }
};

/** "Got it": the tip goes */
export const dismissTip = () => {
  markTipGiven();
  tedState.tip = null;
};

/** "Ted, Pause": away until the start of tomorrow */
export const pauseTed = () => {
  const tomorrow = new Date();
  tomorrow.setHours(24, 0, 0, 0);
  Object.assign(tedState, { open: false, pausedUntil: tomorrow.getTime() });
  storage?.set('pausedUntil', tedState.pausedUntil);
};

/** shown or hidden for good (until switched on again) – also ends a break */
export const setTedShown = (shown: boolean) => {
  tedState.hidden = !shown;
  storage?.set('hidden', !shown);
  if (!shown) {
    tedState.open = false;
  }
};

export const bringTedBack = () => {
  tedState.pausedUntil = 0;
  storage?.set('pausedUntil', 0);
  setTedShown(true);
};

export const isTedAway = () => tedState.hidden || Date.now() < tedState.pausedUntil;

/** the tool counts as explained once Ted's bubble showed it */
export const markExplained = (tool: string) => {
  if (!tedState.explained.includes(tool)) {
    tedState.explained.push(tool);
    storage?.set('explained', [...tedState.explained]);
  }
};

/** checks the lesson under way against the model – after every step taken or undone */
export const checkLesson = (editor: Editor) => {
  const lesson = LESSONS.find((each) => each.id === tedState.lesson);
  if (!lesson) {
    return;
  }
  const progress = lessonProgress(lesson, modelFacts(editor.model.root));
  tedState.lessonDone = progress.done;
  if (progress.finished && !tedState.lessonsFinished.includes(lesson.id)) {
    tedState.lessonsFinished.push(lesson.id);
    storage?.set('lessonsFinished', [...tedState.lessonsFinished]);
  }
};

/** a lesson starts in a model tab of its own, empty, so nothing already drawn counts */
export const startLesson = (editor: Editor, id: string, name: string) => {
  openNewTab(editor, name);
  Object.assign(tedState, { lesson: id, lessonList: false });
  checkLesson(editor);
};

export const endLesson = () => {
  tedState.lesson = null;
  tedState.lessonDone = [];
};
