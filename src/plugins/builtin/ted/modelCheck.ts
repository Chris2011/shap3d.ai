import type { Editor } from '../../../engine/editor';
import type { EntityRef, Instance } from '../../../core/model';
import { checkForPrinting, showFinding } from '../../../engine/commands/printCheck';
import { nearlyClosed } from './closed';

/**
 * Ted's model check on request: what the 3D printing check, loose lines and unused components say about the part
 * of the model shown, in plain words – each finding with what can be done about it.
 */

/** one thing Ted found: a message key with its numbers and names, and what his button does */
export interface Finding {
  key: string;
  params: Record<string, string | number>;
  /** "show" selects what it is about, "purge" removes the unused components */
  action?: { kind: 'show' | 'purge'; run: () => void };
}

const nameOf = (instance: Instance) => instance.name || instance.definition.name;

export const checkModel = (editor: Editor): Finding[] => {
  const findings: Finding[] = [];
  const entities = editor.entities;

  // the groups and components shown: holes in a body, edges with too many faces, faces turned inside out
  const checked = new Set<number>();
  for (const instance of entities.instances.values()) {
    const definition = instance.definition;
    if (instance.hidden || definition.faceMe || checked.has(definition.id)) {
      continue;
    }
    checked.add(definition.id);
    const check = checkForPrinting(editor, instance);
    if (!check) {
      continue;
    }
    const name = nameOf(instance);
    if (nearlyClosed(check, definition.entities.edges.size)) {
      findings.push({
        key: 'ted.check.notClosed',
        params: { name, open: check.openEdges.length + check.crowdedEdges.length },
        action: { kind: 'show', run: () => showFinding(editor, instance, { edges: [...check.openEdges, ...check.crowdedEdges] }) },
      });
    }
    if (check.flippedFaces.length && !check.openEdges.length) {
      findings.push({
        key: 'ted.check.flipped',
        params: { name, count: check.flippedFaces.length },
        action: { kind: 'show', run: () => showFinding(editor, instance, { faces: check.flippedFaces }) },
      });
    }
  }

  // lines on their own, not edges of any face
  const loose = [...entities.edges.values()].filter((edge) => !entities.facesOfEdge(edge.id).length && !edge.hidden);
  if (loose.length) {
    findings.push({
      key: 'ted.check.looseEdges',
      params: { count: loose.length },
      action: {
        kind: 'show',
        run: () => editor.select(loose.map((edge): EntityRef => ({ kind: 'edge', id: edge.id }))),
      },
    });
  }

  // groups and components no longer placed anywhere
  const unused = editor.model.unusedDefinitions().length;
  if (unused) {
    findings.push({
      key: 'ted.check.unused',
      params: { count: unused },
      action: { kind: 'purge', run: () => editor.commit('undo.purge', () => editor.model.purge()) },
    });
  }
  return findings;
};
