// Shell: a closed body made hollow with walls of a set thickness – the result stays editable as a procedure.
import type { Editor } from '../editor';
import { isProcedureInput, type Instance } from '../../core/model';
import { createShellProcedure } from '../../core/procedures';
import { openFaceSpecOf, type OpenFaceSpec } from '../../core/shellProcedure';
import { isSolid } from '../../core/solids';
import { parseLength } from '../../core/units';
import { t } from '../../i18n';

/** the thickness asked for last, offered again */
let lastThickness = 0.003;

/**
 * Asks for the wall thickness and turns a closed group into a shell procedure: the selected group (closed all round), or
 * the open group with the faces selected in it left open.
 */
export const shellSelection = async (editor: Editor) => {
  const open = editor.activePath[editor.activePath.length - 1];
  const selected = editor.selected();
  let group: Instance | undefined;
  let openFaces: OpenFaceSpec[] = [];
  if (open && selected.some((entityRef) => entityRef.kind === 'face')) {
    group = open;
    openFaces = selected
      .filter((entityRef) => entityRef.kind === 'face')
      .map((entityRef) => openFaceSpecOf(editor.entities, entityRef.id))
      .filter((spec) => spec !== null);
  } else if (selected.length === 1 && selected[0].kind === 'instance') {
    group = editor.entities.instances.get(selected[0].id);
  }
  if (!group) {
    editor.toast(t('toast.selectShell'));
    return;
  }
  if (group.definition.procedure || isProcedureInput(group)) {
    editor.toast(t('toast.edgesNotInProcedure'));
    return;
  }
  if (!group.definition.entities.faces.size || !isSolid(group.definition.entities)) {
    editor.toast(t('toast.notASolid', { name: group.name || group.definition.name }));
    return;
  }
  const text = await editor.prompt(t('procedures.thicknessPrompt'), editor.fmt(lastThickness));
  const thickness = text == null ? null : parseLength(text, editor.model.settings.units);
  if (thickness == null || thickness <= 0) {
    return;
  }
  lastThickness = thickness;
  if (group === open) {
    editor.exitContext();
  }
  try {
    editor.commit('commands.shell', () => {
      const procedure = createShellProcedure(editor.model, editor.entities, group, thickness, openFaces);
      editor.select([{ kind: 'instance', id: procedure.id }]);
    });
  } catch {
    // commit has put everything back and said so
  }
};
