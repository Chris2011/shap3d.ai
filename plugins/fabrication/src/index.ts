// Sections for fabrication for Shap3D.ai: the selected body cut by planes at a fixed spacing into numbered plates, laid
// out on the laser's bed and saved as SVG (red: cut, blue: engrave) – the cuts are drawn in the model while the panel is
// open. s3d.slices() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dFabricationPanel from './S3dFabricationPanel.vue';
import { currentPlates, saveSettings, type FabricationSettings } from './model';
import { drawCuts } from './preview';
import { MESSAGES, t, useRuntime } from './runtime';
import { sheetsSvg } from './sheets';
import { injectStyles } from './styles';

// its icon – docs/icon.svg, also shown by the plugin catalog and portal
import PLUGIN_ICONSvg from '../docs/icon.svg?raw';

const PLUGIN_ICON = PLUGIN_ICONSvg;

const fabricationPlugin: S3dPlugin = {
  id: 'fabrication',
  name: 'fabrication.plugin.name',
  version: '1.0.1',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'fabrication.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    // without a tile: the app adds the command "Sections for fabrication…" (menu Plugins, command palette)
    context.panels.register({ id: 'panel', label: 'fabrication.plugin.name', component: S3dFabricationPanel, icon: 'section' });
    context.overlay.draw((overlay) => drawCuts(context, overlay));
    context.files.registerExporter({
      id: 'svg',
      label: 'fabrication.export',
      mimeType: 'image/svg+xml',
      fileName: (editor) => `${editor.model.name || t('fabrication.file')}-${t('fabrication.file')}.svg`,
      export: () => {
        const { plates, layout, settings } = currentPlates(context);
        if (!plates.length) {
          throw new Error(t('fabrication.panel.select'));
        }
        return sheetsSvg(layout, settings, (number) => String(number));
      },
    });
    /** the settings from a script (sizes in metres) – the cuts of what is selected follow */
    context.script.extend(
      'slices',
      (_api, settings: Partial<FabricationSettings> = {}) => {
        saveSettings(context, settings);
        return currentPlates(context).plates.length;
      },
      {
        category: 'Plugins',
        signature: "s3d.slices({ axis: 'x' | 'y' | 'z', spacing, width, height, gap })",
        description: 'fabrication.script.slices',
        example: "s3d.slices({ axis: 'z', spacing: 0.006, width: 0.6, height: 0.4 });",
      },
    );
  },
};

export default fabricationPlugin;
