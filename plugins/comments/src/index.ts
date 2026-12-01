// Comments for Shap3D.ai: numbered pins in the model with a text, the view they were written in, replies and a done
// mark – saved with the model, every change one undo step. The list goes out as Markdown; s3d.comment() for scripts.
import type { S3dPlugin } from '../../../src/plugins/types';
import type { ScriptApi } from '../../../src/scripting/api';
import S3dCommentsPanel from './S3dCommentsPanel.vue';
import { addComment, addReply, commentsMarkdown, setResolved, type CameraView } from './comments';
import { drawPins } from './pins';
import { MESSAGES, t, useRuntime } from './runtime';
import { commentsOf, currentView, updateComments } from './store';
import { injectStyles } from './styles';
import { createPinTool } from './tool';

type CommentCall = { at?: [number, number, number]; view?: CameraView; resolved?: boolean; replies?: string[] };

// its icon – docs/icon.svg, also shown by the plugin catalog and portal
import PLUGIN_ICONSvg from '../docs/icon.svg?raw';

const PLUGIN_ICON = PLUGIN_ICONSvg;

const commentsPlugin: S3dPlugin = {
  id: 'comments',
  name: 'comments.plugin.name',
  version: '1.0.1',
  author: 'Shap3D.ai',
  icon: PLUGIN_ICON,
  description: 'comments.plugin.description',
  messages: MESSAGES,

  activate(context) {
    useRuntime(context);
    context.onDispose(injectStyles());
    context.tools.register({ id: 'pin', name: 'comments.tool.name', icon: 'text', create: createPinTool });
    context.panels.register({ id: 'panel', label: 'comments.plugin.name', component: S3dCommentsPanel, icon: 'text', tile: 'last' });
    // also in the menu Plugins and the command palette
    context.commands.register({ id: 'open', label: 'comments.panel.open', icon: 'text', run: () => context.panels.open('panel') });
    context.overlay.draw((overlay) => drawPins(context, overlay));
    context.files.registerExporter({
      id: 'markdown',
      label: 'comments.export',
      mimeType: 'text/markdown;charset=utf-8',
      fileName: (editor) => `${editor.model.name || t('comments.plugin.name')}-${t('comments.plugin.name')}.md`,
      export: (editor) =>
        commentsMarkdown(commentsOf(context), `${t('comments.plugin.name')} – ${editor.model.name}`, t('comments.panel.done'), (time) =>
          new Date(time).toLocaleString(context.i18n.language()),
        ),
    });

    /** a comment from a script: a pin at `at` with the text, the view as it is now (or `view`), optionally done and with replies */
    const scriptComment = (_api: ScriptApi, text: string, call: CommentCall = {}) => {
      const view = call.view ?? currentView(context.editor);
      let number = 0;
      updateComments(context, 'comments.undo.add', (comments) => {
        let changed = addComment(comments, call.at ?? [0, 0, 0], String(text), view, Date.now());
        number = changed[changed.length - 1].number;
        for (const reply of call.replies ?? []) {
          changed = addReply(changed, number, String(reply), Date.now());
        }
        return call.resolved ? setResolved(changed, number, true) : changed;
      });
      return number;
    };
    context.script.extend('comment', scriptComment, {
      category: 'Plugins',
      signature: 's3d.comment(text, { at: [x, y, z], view, resolved, replies })',
      description: 'comments.script.comment',
      example: "s3d.comment('Is this window big enough?', { at: [2, 0, 1.5], replies: ['Yes, 1.26 m'] });",
    });
  },
};

export default commentsPlugin;
