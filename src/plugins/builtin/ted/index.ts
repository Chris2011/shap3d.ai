import type { S3dPlugin } from '../../types';
import S3dTed from './S3dTed.vue';
import { bringTedBack, loadTed, tedState } from './state';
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
const tedPlugin: S3dPlugin = {
  id: 'ted',
  name: 'ted.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  description: 'ted.plugin.description',
  messages: { de: german.messages, en: english.messages, fr: french.messages, es: spanish.messages, ar: arabic.messages },

  activate(context) {
    loadTed(context);
    context.ui.addWindow(S3dTed);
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
    context.onDispose(() => {
      tedState.open = false;
    });
  },
};

export default tedPlugin;
