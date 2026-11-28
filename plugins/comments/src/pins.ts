// The comment pins over the view: a numbered circle at each comment – orange while open, grey when done, ringed when
// picked, paler where the model hides it – and which pin lies under a screen point.
import type { Overlay } from '../../../src/engine/overlay';
import type { PluginContext } from '../../../src/plugins/types';
import { shownComments, type ModelComment } from './comments';
import { THREE } from './runtime';
import { commentsOf, useCommentsState } from './store';

const RADIUS = 11;
const COLOURS = { open: '#e8590c', resolved: '#868e96', picked: '#1d4ed8' };

const shown = (context: PluginContext) => shownComments(commentsOf(context), useCommentsState().withResolved);

/** the pin under a screen point (the one drawn on top first), or null */
export const pinAt = (context: PluginContext, x: number, y: number): ModelComment | null => {
  const viewer = context.editor.viewer;
  for (const comment of [...shown(context)].reverse()) {
    const at = viewer.project(new THREE.Vector3(...comment.point));
    if (at.visible && Math.hypot(at.x - x, at.y - y) <= RADIUS + 2) {
      return comment;
    }
  }
  return null;
};

export const drawPins = (context: PluginContext, overlay: Overlay) => {
  const state = useCommentsState();
  const canvas = overlay.context;
  // done ones under open ones, the picked one on top
  const comments = [...shown(context)].reverse().sort((a, b) => Number(a.number === state.selected) - Number(b.number === state.selected));
  for (const comment of comments) {
    const point = new THREE.Vector3(...comment.point);
    const screen = overlay.screen(point);
    if (!screen) {
      continue;
    }
    canvas.save();
    canvas.globalAlpha = context.editor.viewer.isHidden(point) ? 0.45 : 1;
    canvas.beginPath();
    canvas.arc(screen.x, screen.y, RADIUS, 0, Math.PI * 2);
    canvas.fillStyle = comment.resolved ? COLOURS.resolved : COLOURS.open;
    canvas.fill();
    canvas.lineWidth = comment.number === state.selected ? 3 : 1.5;
    canvas.strokeStyle = comment.number === state.selected ? COLOURS.picked : '#ffffff';
    canvas.stroke();
    canvas.fillStyle = '#ffffff';
    canvas.font = 'bold 11px "Open Sans", "Segoe UI", sans-serif';
    canvas.textAlign = 'center';
    canvas.textBaseline = 'middle';
    canvas.fillText(String(comment.number), screen.x, screen.y + 0.5);
    canvas.restore();
  }
};
