import type { PrintCheck } from '../../../core/printCheck';

/**
 * A body meant to be closed that is not quite: most of its edges lie between two faces. A flat figure or a single
 * face has all its edges open – that is how it is drawn, not a fault.
 */
export const nearlyClosed = (check: PrintCheck, edgeCount: number) =>
  edgeCount > 0 && check.openEdges.length + check.crowdedEdges.length > 0 && check.openEdges.length <= edgeCount * 0.5;
