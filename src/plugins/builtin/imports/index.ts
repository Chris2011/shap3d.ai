import { download } from '../../../engine/commands/files';
import type { S3dPlugin } from '../../types';
import { fitsOnSheet, PAPERS, placeOnSheet, SCALES, sheetPdf, type Paper } from './viewPdf';
import german from './i18n/de.json';
import english from './i18n/en.json';
import spanish from './i18n/es.json';
import french from './i18n/fr.json';
import arabic from './i18n/ar.json';

/** The formats and what they are – the loaders themselves come in only when such a file is imported. */
// i18n-ignore-start – format names (with a key where they need a translation)
const FORMATS: { extensions: string[]; label: string }[] = [
  { extensions: ['fbx'], label: 'FBX (3ds Max, Maya, Blender)' },
  { extensions: ['dae'], label: 'Collada' },
  { extensions: ['kmz'], label: 'KMZ (Google Earth / SketchUp)' },
  { extensions: ['3ds'], label: '3DS (3ds Max)' },
  { extensions: ['ply'], label: 'imports.formats.ply' },
  { extensions: ['3mf'], label: 'imports.formats.3mf' },
  { extensions: ['amf'], label: 'imports.formats.amf' },
  { extensions: ['wrl', 'vrml'], label: 'VRML' },
  { extensions: ['usdz', 'usda', 'usdc', 'usd'], label: 'USD / USDZ' },
  { extensions: ['blend'], label: 'Blender' },
  { extensions: ['svg'], label: 'imports.formats.svg' },
];
// i18n-ignore-end

/** loaded on first use – keeps about half a megabyte of loaders out of the start-up bundle */
const loaders = () => import('./loaders');

/**
 * Built-in plugin: import formats beyond OBJ, STL, glTF and SketchUp. Registers only the file
 * types; the readers are loaded the first time such a file is opened. The app turns the read
 * scene into faces (units, axes, placement, one undo step).
 */
const importsPlugin: S3dPlugin = {
  id: 'imports',
  name: 'imports.plugin.name',
  version: '1.17.0',
  author: 'Shap3D.ai',
  icon: 'import',
  description: 'imports.plugin.description',
  messages: { de: german.messages, en: english.messages, fr: french.messages, es: spanish.messages, ar: arabic.messages },

  activate(context) {
    context.files.registerExporter({
      id: 'usdz',
      label: 'imports.export.usdz',
      fileName: (editor) => `${editor.model.name || 'model'}.usdz`, // i18n-ignore – file name
      mimeType: 'model/vnd.usdz+zip',
      export: async (editor) => (await loaders()).exportUsdz(editor),
    });
    context.files.registerExporter({
      id: 'fbx',
      label: 'imports.export.fbx',
      fileName: (editor) => `${editor.model.name || 'model'}.fbx`, // i18n-ignore – file name
      export: async (editor) => (await loaders()).exportFbx(editor),
    });
    context.script.extend('exportFbx', () => context.commands.run('export-imports.fbx'), {
      category: 'Plugins',
      signature: 's3d.exportFbx()',
      description: 'imports.script.fbx',
      example: "s3d.box([0, 0, 0], 2, 1, 1, { material: 'Holz' });\ns3d.exportFbx();",
    });
    context.files.registerExporter({
      id: 'view-svg',
      label: 'imports.export.svg',
      fileName: (editor) => `${editor.model.name || 'model'}.svg`, // i18n-ignore – file name
      mimeType: 'image/svg+xml',
      options: [
        {
          id: 'width',
          label: 'imports.export.size',
          value: 'view',
          choices: [
            { value: 'view', label: 'imports.export.current' },
            { value: '1920', label: '1920 px' }, // i18n-ignore – size
            { value: '3840', label: '3840 px' }, // i18n-ignore – size
          ],
        },
        { id: 'thick', label: 'imports.export.thick', value: true },
      ],
      export: (editor, options) => {
        const viewer = editor.viewer;
        const width = options.width === 'view' ? viewer.width : Number(options.width);
        const height = Math.round((width * viewer.height) / viewer.width);
        const lines = context.render.lines({ camera: viewer.rig.getState(), width, height });
        const path = (list: number[][]) =>
          list.map(([x1, y1, x2, y2]) => `M${x1.toFixed(2)} ${y1.toFixed(2)}L${x2.toFixed(2)} ${y2.toFixed(2)}`).join('');
        // i18n-ignore-next-line – markup
        return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="#fff"/><g fill="none" stroke="#000" stroke-linecap="round"><path stroke-width="1" d="${path(lines.edges)}"/><path stroke-width="${options.thick ? 2.5 : 1}" d="${path(lines.profiles)}"/></g></svg>`;
      },
    });
    const pdfName = () => `${context.editor.model.name || 'model'}.pdf`; // i18n-ignore – file name
    /** the view on a sheet; `scale` 50 for 1:50, which draws it in parallel projection */
    const viewPdf = ({ paper = 'a4', scale, thick = true }: { paper?: Paper; scale?: number; thick?: boolean }) => {
      const { viewer, model } = context.editor;
      // a script's or a click's view still moves
      viewer.rig.finish();
      const place = placeOnSheet(viewer, paper, scale);
      const { width, height, orthoHeight } = place;
      const { edges, profiles } = context.render.lines({ camera: viewer.rig.getState(), width, height, orthoHeight });
      if (scale) {
        // as the camera sees it: the middle of the view at 0
        viewer.rig.persp.updateMatrixWorld();
        const { min, max } = model.root.bounds(undefined, viewer.rig.persp.matrixWorldInverse, model.hiddenTags());
        const reach = { x: Math.max(-min.x, max.x), y: Math.max(-min.y, max.y) };
        if (!fitsOnSheet(place, reach, scale)) {
          const wider = SCALES.find((candidate) => candidate > scale && fitsOnSheet(place, reach, candidate));
          context.ui.toast(
            [context.i18n.t('imports.export.cut', { scale }), wider && context.i18n.t('imports.export.cutFits', { scale: wider })]
              .filter(Boolean)
              .join(' '),
          );
        }
      }
      const groups = [
        { lines: edges, width: 0.18 },
        { lines: profiles, width: thick ? 0.45 : 0.18 },
      ];
      return sheetPdf(place, groups, scale ? `1:${scale}` : '');
    };
    context.files.registerExporter({
      id: 'view-pdf',
      label: 'imports.export.pdf',
      fileName: pdfName,
      mimeType: 'application/pdf',
      options: [
        {
          id: 'paper',
          label: 'imports.export.paper',
          value: 'a4',
          choices: Object.keys(PAPERS).map((value) => ({ value, label: value.toUpperCase() })),
        },
        {
          id: 'scale',
          label: 'imports.export.scale',
          value: 'fit',
          choices: [
            { value: 'fit', label: 'imports.export.fit' },
            ...SCALES.map((scale) => ({ value: String(scale), label: `1:${scale}` })),
          ],
        },
        { id: 'thick', label: 'imports.export.thick', value: true },
      ],
      export: (_editor, { paper, scale, thick }) =>
        viewPdf({ paper: paper as Paper, scale: scale === 'fit' ? undefined : Number(scale), thick: !!thick }),
    });
    context.script.extend(
      'exportPdf',
      (_api, options: { paper?: Paper; scale?: number; thick?: boolean } = {}) => {
        if (options.paper && !Object.keys(PAPERS).includes(options.paper)) {
          throw new Error(context.i18n.t('imports.errors.paper', { paper: options.paper, papers: Object.keys(PAPERS).join(', ') }));
        }
        if (options.scale !== undefined && !(options.scale > 0)) {
          throw new Error(context.i18n.t('imports.errors.scale', { scale: options.scale }));
        }
        // once the script is done: what it built and the camera it set are in the view then
        setTimeout(() => download(pdfName(), viewPdf(options), 'application/pdf'));
      },
      {
        category: 'Plugins',
        signature: "s3d.exportPdf({ paper: 'a4' | 'a3' | 'a2' | 'a1' | 'a0', scale, thick })",
        description: 'imports.script.pdf',
        example: "s3d.box([0, 0, 0], 2, 1, 1);\ns3d.view('front');\ns3d.exportPdf({ paper: 'a4', scale: 20 });",
      },
    );
    context.files.registerExporter({
      id: 'dxf',
      label: 'imports.export.dxf',
      fileName: (editor) => `${editor.model.name || 'model'}.dxf`, // i18n-ignore – file name
      mimeType: 'image/vnd.dxf',
      // lines alone are what laser cutters and plans need
      options: [{ id: 'faces', label: 'imports.export.faces', value: false }],
      export: async ({ model }, { faces }) => {
        const { dxfText, modelBlocks, modelSegments } = await import('./dxfExport');
        const hidden = model.hiddenTags();
        if (!faces) {
          return dxfText({ segments: modelSegments(model.root, hidden) });
        }
        const { drawing, blocks } = modelBlocks(model.root, hidden, (material) => model.material(material)?.color);
        return dxfText(drawing, blocks);
      },
    });
    // DXF: lines become edges, not faces of a mesh – imported by the plugin itself
    context.files.registerImporter({
      extensions: ['dxf'],
      label: 'imports.formats.dxf',
      import: async (file, editor) => (await import('./dxfImport')).importDxf(file, editor),
    });
    for (const format of FORMATS) {
      context.files.registerImporter({
        extensions: format.extensions,
        label: format.label,
        loadScene: async (file, companions) => (await loaders()).loadScene(file.name.split('.').pop()!.toLowerCase(), file, companions),
      });
    }
  },
};

export default importsPlugin;
