import type { S3dPlugin } from '../../types';
import S3dLineworkPanel from './S3dLineworkPanel.vue';
import { useLineworkContext } from './runtime';
import german from './i18n/de.json';
import english from './i18n/en.json';
import spanish from './i18n/es.json';
import french from './i18n/fr.json';
import arabic from './i18n/ar.json';

/**
 * Built-in plugin: walls, straight stairs and spiral stairs from drawn lines. Draw a line (or a chain, or a face's
 * outline), select it, choose the part and its sizes – the part stays editable in the panel while it is selected.
 */
/** its icon: in the plugin manager, on its tiles */
const PLUGIN_ICON =
  '<g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 18.5L9.5 6l5 8.5L20 4.5"/></g><g fill="currentColor"><circle cx="4" cy="18.5" r="1.6"/><circle cx="9.5" cy="6" r="1.6"/><circle cx="14.5" cy="14.5" r="1.6"/><circle cx="20" cy="4.5" r="1.6"/></g>';

const lineworkPlugin: S3dPlugin = {
  id: 'linework',
  name: 'linework.plugin.name',
  version: '1.1.1',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'linework.plugin.description',
  messages: { de: german.messages, en: english.messages, fr: french.messages, es: spanish.messages, ar: arabic.messages },

  activate(context) {
    useLineworkContext(context);
    // without a tile: the app adds the command "Parts from lines…" (menu Plugins, command palette)
    context.panels.register({ id: 'panel', label: 'linework.plugin.name', component: S3dLineworkPanel, icon: 'component' });
  },
};

export default lineworkPlugin;
