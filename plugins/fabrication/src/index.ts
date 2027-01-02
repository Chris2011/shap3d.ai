// Sections for fabrication for Shap3D.ai: the selected body cut by planes at a fixed spacing into numbered plates, laid
// out on the laser's bed and saved as SVG or DXF (red: cut, blue: engrave) – the cuts are drawn in the model while the panel is
// open. s3d.slices() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import S3dFabricationPanel from './S3dFabricationPanel.vue';
import { currentPlates, saveSettings, type FabricationSettings } from './model';
import { drawCuts } from './preview';
import { MESSAGES, t, useRuntime } from './runtime';
import { sheetsDxf, sheetsSvg } from './sheets';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const fabricationPlugin: S3dPlugin = {
  id: 'fabrication',
  name: 'fabrication.plugin.name',
  version: '1.1.0',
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
    const writers = [
      { id: 'svg', label: 'fabrication.export', mimeType: 'image/svg+xml', write: sheetsSvg },
      { id: 'dxf', label: 'fabrication.exportDxf', mimeType: 'image/vnd.dxf', write: sheetsDxf },
    ];
    for (const { id, label, mimeType, write } of writers) {
      context.files.registerExporter({
        id,
        label,
        mimeType,
        fileName: (editor) => `${editor.model.name || t('fabrication.file')}-${t('fabrication.file')}.${id}`,
        export: () => {
          const { plates, layout, settings } = currentPlates(context);
          if (!plates.length) {
            throw new Error(t('fabrication.panel.select'));
          }
          return write(layout, settings, (number) => String(number));
        },
      });
    }
    /** the settings from a script (sizes in metres) – the cuts of what is selected follow */
    context.script.extend(
      'slices',
      (_api, settings: Partial<FabricationSettings> = {}) => {
        saveSettings(context, settings);
        return currentPlates(context).plates.length;
      },
      {
        category: 'Plugins',
        signature: "s3d.slices({ axis: 'x' | 'y' | 'z', cross: '' | 'x' | 'y' | 'z', spacing, thickness, width, height, gap })",
        description: 'fabrication.script.slices',
        example:
          "s3d.slices({ axis: 'z', cross: '', spacing: 0.006, width: 0.6, height: 0.4 });\n// two stacks that plug together\ns3d.slices({ axis: 'x', cross: 'y', spacing: 0.04, thickness: 0.004 });",
      },
    );
  },
};

export default fabricationPlugin;
