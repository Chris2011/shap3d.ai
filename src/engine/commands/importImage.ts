// Importing a picture: a component with one flat face on the ground, the picture its material on both sides – as a
// reference to trace (a floor plan, a photo), scaled with the Scale tool to its real size. A PDF page comes in the same
// way, at the size of its paper.
import * as THREE from 'three';
import type { Editor } from '../editor';
import { Entities, type Definition } from '../../core/model';
import type { PlaceTool } from '../../tools/place';
import { readImageFile } from '../../utils/imageFile';
import { t } from '../../i18n';
import { pdfPicture } from './pdfPage';

/** pictures the app reads itself – and PDF pages, drawn as pictures */
export const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'pdf'];

/** how wide a picture comes in (m) – it keeps its proportions */
export const IMAGE_WIDTH = 1;

/** a material name not taken yet: the file's name, else with a number */
export const freeMaterialName = (editor: Editor, base: string) => {
  const taken = new Set(editor.model.materials.map((material) => material.name));
  let name = base;
  for (let number = 2; taken.has(name); number++) {
    name = `${base} ${number}`;
  }
  return name;
};

/** which page of a PDF of several – null when cancelled or not a page of it */
const askPage = async (editor: Editor, pages: number) => {
  const answer = await editor.prompt(t('import.pdfPage', { pages }), '1');
  if (answer === null) {
    return null;
  }
  const page = Number(answer.trim());
  if (!Number.isInteger(page) || page < 1 || page > pages) {
    editor.toast(t('import.pdfNoPage', { value: answer, pages }));
    return null;
  }
  return page;
};

/**
 * Imports the picture as a component – one undo step. `onCreated` runs inside that step; with `place` the user places it
 * with the mouse, otherwise it lies at the origin.
 */
export const importImage = async (
  editor: Editor,
  file: File,
  { onCreated, place }: { onCreated?: (definition: Definition) => void; place?: boolean },
) => {
  let picture = file;
  let width = IMAGE_WIDTH;
  if (/\.pdf$/i.test(file.name)) {
    const page = await pdfPicture(file, (pages) => askPage(editor, pages)).catch(() => undefined);
    if (page === null) {
      return;
    }
    if (!page) {
      throw new Error(t('import.pdfUnreadable', { name: file.name }));
    }
    [picture, width] = [page.file, page.width];
  }
  const image = await readImageFile(picture).catch(() => null);
  if (!image) {
    throw new Error(t('import.imageUnreadable', { name: file.name }));
  }
  const base = picture.name.replace(/\.[^.]+$/, '') || t('import.imageName');
  const height = width * image.aspect;
  let created: Definition | undefined;
  editor.commit('undo.importImage', () => {
    const material = freeMaterialName(editor, base);
    editor.model.materials.push({
      name: material,
      color: '#ffffff',
      opacity: 1,
      image: image.url,
      imageAspect: image.aspect,
      textureSize: width,
      // a face facing up maps u along −y (planeBasis): turned a quarter, the picture runs along x, its top towards +y
      textureRotation: 90,
    });
    const entities = new Entities();
    const corners = [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ].map(([x, y]) => entities.addVertex(new THREE.Vector3(x, y, 0)));
    // facing up, the picture on both sides, so it reads from below too
    entities.createFaceRaw(corners, [], { material, backMaterial: material });
    created = editor.model.newDefinition(editor.model.uniqueDefName(base), true, entities);
    onCreated?.(created);
    if (!place) {
      const instance = editor.entities.addInstance(created, new THREE.Matrix4(), '');
      editor.select([{ kind: 'instance', id: instance.id }]);
    }
  });
  if (!created) {
    return;
  }
  editor.toast(t('import.imageDone', { name: file.name, width: editor.fmt(width), height: editor.fmt(height) }));
  if (place) {
    (editor.tools.get('place') as PlaceTool).start(created);
    return;
  }
  editor.zoomExtents();
};
