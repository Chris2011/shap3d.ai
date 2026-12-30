import { watch } from 'vue';
import type { S3dPlugin } from '../../types';
import { t } from '../../../i18n';
import S3dTed from './S3dTed.vue';
import { bringTedBack, checkLesson, checkNews, isTedAway, loadTed, noticeEvent, setTedShown, showNews, tedState } from './state';
import { checkModel } from './modelCheck';
import { stopVoice, voiceState, wake } from './voice';
import german from './i18n/de.json';
import english from './i18n/en.json';
import spanish from './i18n/es.json';
import french from './i18n/fr.json';
import arabic from './i18n/ar.json';

/**
 * Built-in plugin: Ted M., a companion in the corner of the 3D view. He explains the tool in hand, answers questions
 * about using the app from what he knows (and hands over to the AI assistant), and never pops up on his own – a small
 * dot on his figure at most. "Ted, take a break" sends him away until tomorrow; switching the plugin off for good.
 */
/** its icon: in the plugin manager, on its tiles */
const PLUGIN_ICON =
  '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12L4 7.5M12 12v9"/><path d="M11 5.2c.4-1.5 1.5-2.2 2.4-1.6"/></g><path d="M13.2 13.4l5.6-3.2v2c-.9 1.4-2.2 1.7-3 1.3l-.7.4c-.3 1.3-1.1 1.8-1.9 1.7z" fill="currentColor"/>';

const tedPlugin: S3dPlugin = {
  id: 'ted',
  name: 'ted.plugin.name',
  version: '1.1.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'ted.plugin.description',
  messages: { de: german.messages, en: english.messages, fr: french.messages, es: spanish.messages, ar: arabic.messages },

  activate(context) {
    loadTed(context);
    context.ui.addWindow(S3dTed);
    // his voice loads while the app starts, so it is there when he is clicked – only if he shall read aloud
    const stopWatching = watch(
      () => tedState.voice && !isTedAway(),
      (needed) => (needed ? wake() : stopVoice()),
      { immediate: true },
    );
    context.onDispose(() => {
      stopWatching();
      stopVoice();
    });
    context.ui.addStatusBarItem({
      text: () => (voiceState.value.kind === 'loading' ? t('ted.voiceStatus') : ''),
      share: () => voiceState.value.share,
    });
    // what he notices for his tips: steps taken and undone, and the tools taken
    const editor = context.editor;
    const onHistory = (kind: 'step' | 'undo' | 'redo', label: string) => {
      noticeEvent({ kind, name: label });
      checkLesson(editor);
    };
    const onTool = () => noticeEvent({ kind: 'tool', name: editor.ui.tool });
    editor.historyListeners.push(onHistory);
    editor.onToolChange.push(onTool);
    context.onDispose(() => {
      editor.historyListeners.splice(editor.historyListeners.indexOf(onHistory), 1);
      editor.onToolChange.splice(editor.onToolChange.indexOf(onTool), 1);
    });
    context.commands.register({
      id: 'ask',
      label: 'ted.command.ask',
      group: 'view',
      keywords: 'help faq ted assistant hilfe',
      run: () => {
        bringTedBack();
        tedState.open = true;
      },
    });
    context.commands.register({
      id: 'show',
      label: 'ted.command.show',
      group: 'view',
      keywords: 'ted show hide companion avatar einblenden ausblenden',
      checked: () => !isTedAway(),
      run: () => (isTedAway() ? bringTedBack() : setTedShown(false)),
    });
    context.commands.register({
      id: 'whatsNew',
      label: 'ted.command.whatsNew',
      group: 'view',
      keywords: 'news changelog update neu neuigkeiten',
      run: async () => {
        await showNews();
        bringTedBack();
        tedState.open = true;
      },
    });
    context.commands.register({
      id: 'checkModel',
      label: 'ted.command.checkModel',
      group: 'view',
      keywords: 'check model problems print holes open edges purge prüfen',
      run: () => {
        tedState.findings = checkModel(context.editor);
        bringTedBack();
        tedState.open = true;
      },
    });
    context.commands.register({
      id: 'lessons',
      label: 'ted.command.lessons',
      group: 'view',
      keywords: 'learn lesson tutorial project challenge lernen aufgabe übung',
      run: () => {
        bringTedBack();
        Object.assign(tedState, { open: true, lessonList: true });
      },
    });
    void checkNews();
    context.onDispose(() => {
      tedState.open = false;
    });
  },
};

export default tedPlugin;
