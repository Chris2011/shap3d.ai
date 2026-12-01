// Shader materials for Shap3D.ai – surfaces drawn by GLSL shaders instead of pictures.
// - shaders for wood, marble, granite, terrazzo, rust and patina, brick walls, checker and exposed concrete:
//   solid patterns in the object's own coordinates, so they run round edges without seams and move with the object
// - every shader is listed with the textures in the Materials panel; its parameters (colours, sizes, amounts)
//   are sliders and colour pickers there
// - a panel with ready-made materials (oak, walnut, Carrara …) – a click picks it for the paint bucket
// Without the plugin, materials with a shader show their colour – models stay usable.
// Scripts: s3d.shaderMaterial('oak') or s3d.material(name, colour, { shader: 'shaders.wood', params }).
import type { PluginContext, S3dPlugin } from '../../../src/plugins/types';
import S3dShaderLibrary from './S3dShaderLibrary.vue';
import { PRESETS, SHADERS } from './library';
import { ensurePreset, findPreset } from './presets';
import { composeLayers, layersOf, MIX_PREFIX } from './layers';
import { MESSAGES, t, useRuntime } from './runtime';
import { injectStyles } from './styles';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const PANEL = 'library';

const resolveMixes = (context: PluginContext) =>
  context.materials.resolveShaders(MIX_PREFIX, (id) => {
    const layers = layersOf(id);
    return (
      layers &&
      composeLayers(
        layers,
        (layer, label) => `${layer === 1 ? t('shaders.mix.base') : t('shaders.mix.layer', { number: layer })} · ${t(label)}`,
        (ids) => ids.map((shader) => t(`shaders.shader.${shader}`)).join(' + '),
      )
    );
  });

const plugin: S3dPlugin = {
  id: 'shaders',
  name: 'shaders.plugin.name',
  version: '1.0.0',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'shaders.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());

    for (const shader of SHADERS) {
      context.materials.registerShader(shader);
    }
    // mixed materials: their shader comes from their id, made again (with the labels' new language) when the language changes
    let mixes = resolveMixes(context);
    context.i18n.onChange(() => {
      mixes();
      mixes = resolveMixes(context);
    });

    context.icons.register('shaders', PLUGIN_ICON);
    context.panels.register({
      id: PANEL,
      label: 'shaders.panel.title',
      icon: 'shaders',
      width: 320,
      component: S3dShaderLibrary,
      inMaterials: true,
    });
    context.commands.register({
      id: 'open',
      label: 'shaders.commands.open',
      icon: 'shaders',
      keywords: 'shader material texture glsl wood marble granite terrazzo rust brick concrete holz marmor ziegel beton rost', // i18n-ignore – search words
      run: () => context.panels.open(PANEL),
    });

    context.script.extend(
      'shaderMaterial',
      (_api, id: string) => {
        const preset = findPreset(id);
        if (!preset) {
          throw new Error(t('shaders.script.unknown', { id, allowed: PRESETS.map((entry) => entry.id).join(', ') }));
        }
        return ensurePreset(preset);
      },
      {
        category: 'Materialien', // i18n-ignore – API category id
        returns: 'shaders.script.returns',
        signature: 's3d.shaderMaterial(preset)',
        description: 'shaders.script.description',
        example: "const oak = s3d.shaderMaterial('oak');\ns3d.box([0, 0, 0], 2, 0.8, 0.04, { material: oak });",
      },
    );
  },
};

export default plugin;
