// The nesting as a file – SVG or DXF, shared by the panel's buttons and File › Export.
import type { PluginContext } from '../../../src/plugins/types';
import { cutList } from './boards';
import { collectBoards } from './collect';
import { DEFAULT_SHEET, nestStock, type SheetSettings } from './nesting';
import { sheetsDxf, sheetsSvg, type TitledSheet } from './sheetFiles';
import { t } from './runtime';

/** the sheet settings kept in the model, or the defaults */
export const sheetSettings = (context: PluginContext): SheetSettings => ({
  ...DEFAULT_SHEET,
  ...context.data.getModel<{ sheet?: Partial<SheetSettings> }>()?.sheet,
});

export const nestingFileName = (context: PluginContext, extension: 'svg' | 'dxf') =>
  `${context.editor.model.name || t('woodshop.nesting.file')}-${t('woodshop.nesting.file')}.${extension}`;

export const nestingFile = (context: PluginContext, format: 'svg' | 'dxf') => {
  const settings = sheetSettings(context);
  const sheets: TitledSheet[] = nestStock(cutList(collectBoards(context)), settings).flatMap((group) =>
    group.sheets.map((sheet, index) => ({
      title: `${t('woodshop.nesting.group', { material: group.material || '–', thickness: context.editor.fmt(group.thickness) })} · ${t(
        'woodshop.nesting.sheet',
        { number: index + 1, usage: `${Math.round(sheet.usage * 100)} %` },
      )}`,
      pieces: sheet.pieces,
    })),
  );
  if (!sheets.length) {
    throw new Error(t('woodshop.cutList.empty'));
  }
  return format === 'svg' ? sheetsSvg(sheets, settings) : sheetsDxf(sheets, settings);
};
