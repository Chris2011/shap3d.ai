// IFC (BIM) for Shap3D.ai – reads IFC files with web-ifc (WebAssembly) and writes IFC4 and IFC 2x3.
// - opens .ifc files (Import… / drag & drop): IFC 2x3, IFC 4, IFC 4.3
// - the spatial structure and one group per element, the IFC class as tag, GlobalId and property sets on the group
// - exports the model as IFC4 or IFC 2x3
// - the "IFC properties" panel to see and set the IFC class of a group
// web-ifc is not part of this module: it ships next to it in the package (web-ifc-api.js, web-ifc.wasm)
// and is loaded on the first import. All texts are message keys (i18n/<language>.json).
import type { Editor } from '../../../src/engine/editor';
import type { Instance } from '../../../src/core/model';
import type { S3dPlugin } from '../../../src/plugins/types';
import type { ScriptApi } from '../../../src/scripting/api';
import { exportIfc, type IfcSchema } from './exportIfc';
import { ensureClassTag, IFC_PLUGIN, ifcHolder, ifcOf, setIfc, type IfcData } from './ifcData';
import { scriptValue, withProperty, type ScriptValue } from './ifcProperties';
import { importIfc } from './importIfc';
import { createPanel } from './panel';
import { MESSAGES, t, useRuntime } from './runtime';
// its icon – docs/icon.svg, which the plugin catalog and portal show too
import PLUGIN_ICON from '../docs/icon.svg?raw';

const VERSION = '1.2.0';

const oneGroupSelected = (editor: Editor) => {
  const selection = editor.selected();
  return selection.length === 1 && selection[0].kind === 'instance';
};

/** what a script says about a group; everything left out stays as it is */
type IfcCall = Partial<Pick<IfcData, 'class' | 'predefinedType' | 'objectType' | 'description' | 'longName' | 'material'>> & {
  properties?: Record<string, Record<string, ScriptValue | null>>;
};

const plugin: S3dPlugin = {
  id: IFC_PLUGIN,
  name: 'ifc.plugin.name',
  version: VERSION,
  author: 'Shap3D.ai (web-ifc: That Open Company)',
  icon: PLUGIN_ICON,
  description: 'ifc.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);

    context.files.registerImporter({
      extensions: ['ifc'],
      label: 'IFC (BIM)', // i18n-ignore – format name
      import: importIfc,
    });

    const registerExport = (id: string, label: string, schema: IfcSchema) =>
      context.files.registerExporter({
        id,
        label,
        fileName: (editor) => `${editor.model.name || 'model'}.ifc`, // i18n-ignore – file name
        mimeType: 'application/x-step',
        export: (editor) => exportIfc(editor, `Shap3D.ai IFC plugin ${VERSION}`, schema), // i18n-ignore – application name in the file
      });
    registerExport('ifc4', 'IFC4', 'IFC4');
    registerExport('ifc2x3', 'IFC 2x3', 'IFC2X3');

    context.panels.register({ id: 'properties', label: 'ifc.panel.title', icon: 'tags', component: createPanel(context), tile: 'last' });

    /** IFC class, attributes and properties of a group; null takes a property away. Returns the group's IFC data. */
    const scriptIfc = (_api: ScriptApi, group: { inst?: Instance }, { properties = {}, ...attributes }: IfcCall = {}) => {
      const instance = group?.inst;
      if (!instance) {
        throw new Error(t('ifc.errors.noGroup'));
      }
      const previous = ifcOf(instance);
      const given = Object.keys(attributes).length || Object.keys(properties).length;
      if (!given) {
        return previous;
      }
      let data: IfcData = { class: 'IfcBuildingElementProxy', ...previous, ...attributes };
      for (const [setName, values] of Object.entries(properties)) {
        for (const [name, value] of Object.entries(values)) {
          data = withProperty(data, setName, name, value === null ? undefined : scriptValue(value));
        }
      }
      setIfc(ifcHolder(instance), data);
      instance.tag = ensureClassTag(context.editor.model, data.class);
      return data;
    };
    context.script.extend('ifc', scriptIfc, {
      category: 'Plugins',
      signature: 's3d.ifc(group, { class, predefinedType, objectType, description, longName, material, properties })',
      description: 'ifc.script.ifc',
      example:
        "const wall = s3d.box([0, 0, 0], 4, 0.24, 2.5);\ns3d.ifc(wall, { class: 'IfcWall', properties: { Pset_WallCommon: { FireRating: 'F90', LoadBearing: true } } });",
    });

    context.ui.addContextMenuEntry({
      label: 'ifc.panel.contextEntry',
      when: oneGroupSelected,
      run: () => context.panels.open('properties'),
    });
  },
};

export default plugin;
