import { reactive } from 'vue';
import type { Editor } from './editor';
import type { Scene } from '../core/document';
import { newId } from '../core/model';
import { t } from '../i18n';

/** the scene last chosen – shared by the Szenen panel and the scene tabs */
export const sceneState = reactive({ active: null as number | null });

/** A small JPEG of the current view – for the scene tab preview and the project overview. */
export const viewThumbnail = (editor: Editor, width = 192): string | undefined => {
  try {
    const source = editor.viewer.canvas;
    editor.frame(); // a model changed just now is not in the view yet
    editor.viewer.render(); // the drawing buffer is only valid right after a render
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = Math.round((width * source.height) / Math.max(1, source.width));
    canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.7);
  } catch {
    return undefined; // no preview is fine
  }
};

/** what a plugin adds to scenes: what it shows now as plain JSON (undefined: nothing), and showing it again */
export interface SceneExtra {
  capture: () => unknown;
  apply: (value: unknown) => void;
}
/** by plugin id */
export const sceneExtras = new Map<string, SceneExtra>();

/** what the plugins show now – data of plugins that are off stays as `previous` has it */
const capturePlugins = (previous?: Scene['pluginData']) => {
  const data = { ...previous };
  for (const [id, extra] of sceneExtras) {
    const value = extra.capture();
    if (value === undefined) {
      delete data[id];
    } else {
      data[id] = value;
    }
  }
  return Object.keys(data).length ? data : undefined;
};

/** What a scene stores: camera, style, hidden tags, what plugins add and a preview image – `previous`: the scene it updates. */
export const captureScene = (editor: Editor, previous?: Scene): Omit<Scene, 'id' | 'name'> => ({
  camera: editor.viewer.rig.getState(),
  style: { ...editor.model.settings.style },
  hiddenTags: editor.model.tags.filter((tag) => !tag.visible).map((tag) => tag.name),
  thumbnail: viewThumbnail(editor),
  pluginData: capturePlugins(previous?.pluginData),
});

/** Adds a scene from the current view (one undo step) and makes it the active one. */
export const addScene = (editor: Editor) => {
  const scene: Scene = { id: newId(), name: t('scenes.defaultName', { number: editor.model.scenes.length + 1 }), ...captureScene(editor) };
  editor.commit('scenes.add', () => editor.model.scenes.push(scene));
  sceneState.active = scene.id;
  return scene;
};

/** Jump to a scene: camera, style, tag visibility and what plugins added (Szenen panel, scene tabs and command palette). */
export const applyScene = (editor: Editor, scene: Scene) => {
  sceneState.active = scene.id;
  editor.viewer.rig.applyState(scene.camera, true);
  editor.ui.projection = scene.camera.ortho ? 'ortho' : 'persp';
  if (scene.style) {
    Object.assign(editor.model.settings.style, scene.style);
  }
  if (scene.hiddenTags) {
    for (const tag of editor.model.tags) {
      tag.visible = !scene.hiddenTags.includes(tag.name);
    }
  }
  for (const [id, extra] of sceneExtras) {
    extra.apply(scene.pluginData?.[id]);
  }
  editor.invalidate();
};
