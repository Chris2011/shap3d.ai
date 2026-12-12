// Laying a picture on a terrain from straight above, like an aerial photo – or another thing's material: the ground
// takes it over. A picture selected with the terrain lies where it lies over it (an area of the site plan), one from
// a file covers the whole terrain; a material without a picture covers the ground as it is. One undo step – the
// ground's own layers come back with "auto texture" in its settings. s3d.terrainPhoto() for scripts.
import * as THREE from 'three';
import type { MaterialDef } from '../../../core/document';
import type { Instance } from '../../../core/model';
import type { Editor } from '../../../engine/editor';
import { pickFile } from '../../../engine/commands/files';
import { freeMaterialName } from '../../../engine/commands/importImage';
import type { GroupHandle, ScriptApi } from '../../../scripting/api';
import { readImageFile } from '../../../utils/imageFile';
import { t } from '../../../i18n';
import { terrainAndOthers } from './maskCommand';
import type { Point2 } from './stamp';
import { rebuild } from './stampCommand';
import { terrainInstance, terrainOf } from './terrainData';

export const PHOTO_LABEL = 'terrain.photo.command';

/** the material on the thing (its faces' or its own), and the rectangle it covers in the terrain's x/y */
const sourceOf = (terrain: Instance, source: Instance) => {
  const { entities } = source.definition;
  // shortcut: the rectangle around a turned picture, not the turned picture – turn the material too when that is asked for
  const toTerrain = terrain.matrix.clone().invert().multiply(source.matrix);
  const box = new THREE.Box3();
  let material = source.material;
  for (const face of entities.faces.values()) {
    material ??= face.material;
    for (const vertex of face.outer) {
      box.expandByPoint(entities.positionOf(vertex).clone().applyMatrix4(toTerrain));
    }
  }
  return material ? { material, box } : null;
};

/** the ground in the material: a picture from above over the rectangle (x, y, width, depth), anything else as it is */
export const layOn = (editor: Editor, terrain: Instance, from: MaterialDef, [x, y, width, depth]: number[]) => {
  let name = from.name;
  if (from.image) {
    name = freeMaterialName(editor, from.name);
    editor.model.materials.push({
      name,
      color: '#ffffff',
      opacity: 1,
      image: from.image,
      // stretched over the rectangle, whatever the picture's own proportions
      imageAspect: depth / width,
      textureSize: width,
      textureOffset: [x, y],
      projection: 'top',
    });
  }
  const data = terrainOf(terrain.definition)!;
  if (x <= 0 && y <= 0 && x + width >= data.width && y + depth >= data.depth) {
    rebuild(editor, terrain, { ...data, layers: { ...data.layers, auto: false, grass: name } }, data.heights);
    return;
  }
  // only where it lies: an area of the site plan, cut in exactly – the ground around keeps its layers
  // shortcut: laid over the plan's own areas both are drawn there – cut them apart when that is asked for
  const area = {
    loops: [
      [
        [x, y],
        [x + width, y],
        [x + width, y + depth],
        [x, y + depth],
      ] as Point2[],
    ],
    material: name,
  };
  const plan = { areas: [...(data.plan?.areas ?? []), area], lines: data.plan?.lines ?? [] };
  rebuild(editor, terrain, { ...data, plan }, data.heights);
};

/** the material of a thing and where it lies, ready for layOn – an error message when there is none */
const fromThing = (editor: Editor, terrain: Instance, thing: Instance) => {
  const found = sourceOf(terrain, thing);
  const material = found && editor.model.material(found.material);
  if (!found || !material) {
    return t('terrain.photo.noMaterial');
  }
  const { min, max } = found.box;
  if (material.image && !(max.x - min.x > 1e-3 && max.y - min.y > 1e-3)) {
    return t('terrain.photo.flat');
  }
  return { material, rect: [min.x, min.y, max.x - min.x, max.y - min.y] };
};

export const canPhoto = (editor: Editor) => {
  const chosen = terrainAndOthers(editor);
  return !!chosen && chosen.others.length <= 1 && chosen.others.every(({ kind }) => kind === 'instance');
};

export const startPhoto = async (editor: Editor) => {
  const chosen = terrainAndOthers(editor);
  if (!chosen) {
    return;
  }
  const [other] = chosen.others;
  if (other) {
    const found = fromThing(editor, chosen.terrain, editor.entities.instances.get(other.id)!);
    if (typeof found === 'string') {
      editor.toast(found);
      return;
    }
    editor.commit(PHOTO_LABEL, () => {
      layOn(editor, chosen.terrain, found.material, found.rect);
      // the picture would hide what it became
      editor.entities.instances.get(other.id)!.hidden ||= !!found.material.image;
    });
    return;
  }
  const id = chosen.terrain.id;
  const file = await pickFile('image/*');
  const image = file && (await readImageFile(file).catch(() => null));
  if (!file || !image) {
    if (file) {
      editor.toast(t('import.imageUnreadable', { name: file.name }));
    }
    return;
  }
  // the model may have changed while the file was chosen
  const terrain = terrainInstance(editor.entities, id);
  if (!terrain) {
    return;
  }
  const { width, depth } = terrainOf(terrain.definition)!;
  const name = file.name.replace(/\.[^.]+$/, '') || t('terrain.photo.name');
  editor.commit(PHOTO_LABEL, () => layOn(editor, terrain, { name, color: '#ffffff', opacity: 1, image: image.url }, [0, 0, width, depth]));
};

/**
 * s3d.terrainPhoto – lays a material on a terrain group: a group or component gives its material, a picture lying
 * from above where it lies over the terrain; a material's name covers the whole terrain. Returns the terrain.
 */
export const terrainPhoto = (api: ScriptApi, terrain: GroupHandle, source: GroupHandle | string) => {
  const instance = terrain?.inst;
  const data = instance && terrainOf(instance.definition);
  if (!data) {
    throw new Error(t('terrain.stamp.notTerrain'));
  }
  const { editor } = api;
  if (typeof source === 'string') {
    const material = editor.model.material(source);
    if (!material) {
      throw new Error(t('terrain.photo.noMaterial'));
    }
    layOn(editor, instance, material, [0, 0, data.width, data.depth]);
    return terrain;
  }
  const found = source?.inst ? fromThing(editor, instance, source.inst) : t('terrain.photo.noMaterial');
  if (typeof found === 'string') {
    throw new Error(found);
  }
  layOn(editor, instance, found.material, found.rect);
  return terrain;
};
