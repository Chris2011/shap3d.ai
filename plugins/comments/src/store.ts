// The comments of the model shown (kept in the model's plugin data, so they are saved with it) and what the panel
// and the pins share: the comment picked and whether done ones are shown. Every change is one undo step.
import { reactive } from 'vue';
import type { Editor } from '../../../src/engine/editor';
import type { PluginContext } from '../../../src/plugins/types';
import type { CameraView, ModelComment } from './comments';

let state: { selected: number | null; withResolved: boolean } | null = null;
/** made on first use (the package's `vue` is the app's only once the plugin runs) */
export const useCommentsState = () => (state ??= reactive({ selected: null as number | null, withResolved: false }));

export const commentsOf = (context: PluginContext) => context.data.getModel<{ comments?: ModelComment[] }>()?.comments ?? [];

/** changes the comments – one undo step named `label` (a message key) */
export const updateComments = (context: PluginContext, label: string, change: (comments: ModelComment[]) => ModelComment[]) =>
  context.editor.commit(label, () => {
    const model = context.data.getModel<Record<string, unknown>>() ?? {};
    context.data.setModel({ ...model, comments: change(commentsOf(context)) });
  });

/** the view as it is now, to come back to */
export const currentView = (editor: Editor): CameraView => {
  const { position, target, fov, ortho } = editor.viewer.rig.getState();
  return { position, target, fov, ortho };
};

/** flies the camera to where the comment was written */
export const lookAt = (editor: Editor, comment: ModelComment) => editor.viewer.rig.applyState({ ...comment.view }, true);
