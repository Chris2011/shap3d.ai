// Model marketplace for Shap3D.ai – search public 3D sources and load a model into the current model.
// - each source is a small adapter (src/sources/), with the same interface (src/source.ts)
// - nothing is fetched before the user searches or clicks; keys are entered by the user and stay in this browser
// - a glTF with its parts or a zip becomes one .glb in a worker (src/archive.ts), then goes through the app's import
// - author, licence and source stay on the imported group (context.data), since most licences ask for that
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dMarketplace from './S3dMarketplace.vue';
import { MESSAGES, useRuntime } from './runtime';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const PANEL = 'browser';

const plugin: S3dPlugin = {
  id: 'marketplace',
  name: 'marketplace.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'marketplace.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    context.icons.register('marketplace', PLUGIN_ICON);
    context.panels.register({
      id: PANEL,
      label: 'marketplace.panel.title',
      icon: 'marketplace',
      width: 360,
      component: S3dMarketplace,
      tile: 'last',
    });
    context.commands.register({
      id: 'open',
      label: 'marketplace.commands.open',
      icon: 'marketplace',
      keywords: 'marketplace model download 3d search poly haven sketchfab thingiverse wikimedia openstreetmap gebäude möbel modell suchen', // i18n-ignore – search words
      run: () => context.panels.open(PANEL),
    });
  },
};

export default plugin;
