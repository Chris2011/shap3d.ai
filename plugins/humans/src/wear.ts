// What a human wears: clothes, hair, eyebrows, eyelashes, teeth, tongue … from the library, each an .mhclo with its
// mesh and material. They are read and their pictures made ahead (prepareWear) – the build, which runs in a script,
// then finds them ready.
import type { MaterialDef } from '../../../src/core/document';
import { colourPicturePath, libraryState } from './library';
import { fileNameOf, parseMhclo, parseMhmat, parseObjMesh, type Mhclo, type ObjMesh } from './proxy';
import { pluginContext, t } from './runtime';

export interface Garment {
  id: string;
  title: string;
  mhclo: Mhclo;
  mesh: ObjMesh;
  material: MaterialDef;
}

/** pictures of clothes are kept at this size at most – a model keeps them */
const PICTURE_SIZE = 1024;
const ready = new Map<string, Garment>();
export const garmentOf = (id: string) => ready.get(id);
export const garmentReady = (id: string) => ready.has(id);

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
/** a picture no larger than PICTURE_SIZE, as PNG when it may be see-through (hair, lace), else JPEG */
const shrink = async (picture: Blob) => {
  const bitmap = await createImageBitmap(picture);
  const scale = Math.min(1, PICTURE_SIZE / Math.max(bitmap.width, bitmap.height));
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(bitmap.width * scale)), Math.max(1, Math.round(bitmap.height * scale)));
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const seeThrough = /png|webp|gif/i.test(picture.type) || picture.size === 0;
  return blobToDataUrl(await canvas.convertToBlob({ type: seeThrough ? 'image/png' : 'image/jpeg', quality: 0.88 }));
};

/** reads a library asset's .mhclo, mesh and material, so the build can put it on */
export const prepareGarment = async (id: string) => {
  if (ready.has(id)) {
    return;
  }
  const entry = libraryState().stored.find((other) => other.id === id);
  if (!entry) {
    throw new Error(t('humans.errors.notInLibrary'));
  }
  const files = pluginContext().storage.files;
  const fileOf = (name: string) => {
    const wanted = fileNameOf(name).toLowerCase();
    const path = Object.entries(entry.files).find(([file]) => file.toLowerCase() === wanted || file.toLowerCase().endsWith(wanted))?.[1];
    return path ? files.get(path) : Promise.resolve(undefined);
  };
  const mhcloFile = await fileOf('.mhclo');
  if (!mhcloFile) {
    throw new Error(t('humans.errors.noMhclo', { title: entry.title }));
  }
  const mhclo = parseMhclo(await mhcloFile.text());
  const objFile = await fileOf(mhclo.objFile || '.obj');
  if (!objFile) {
    throw new Error(t('humans.errors.noMesh', { title: entry.title }));
  }
  const mesh = parseObjMesh(await objFile.text());
  if (mesh.vertices.length !== mhclo.refs.length) {
    throw new Error(t('humans.errors.meshMismatch', { title: entry.title }));
  }
  const mhmatFile = (mhclo.material && (await fileOf(mhclo.material))) || (await fileOf('.mhmat'));
  const read = mhmatFile ? parseMhmat(await mhmatFile.text()) : undefined;
  const fallback = colourPicturePath(entry);
  const diffuse =
    (read?.diffuse ? await fileOf(read.diffuse) : undefined) ?? (read?.diffuse && fallback ? await files.get(fallback) : undefined);
  const normal = read?.normal ? await fileOf(read.normal) : undefined;
  const material: MaterialDef = {
    name: `${entry.title}`,
    color: diffuse ? '#ffffff' : (read?.color ?? '#9aa5b1'),
    opacity: read?.opacity ?? 1,
    roughness: read ? 1 - read.shininess * 0.6 : 0.8,
    ...(diffuse ? { image: await shrink(diffuse), imageAspect: 1, textureSize: 1 } : {}),
    ...(normal ? { maps: { normal: await shrink(normal) } } : {}),
  };
  ready.set(id, { id, title: entry.title, mhclo, mesh, material });
};

export interface Topology {
  id: string;
  mhclo: Mhclo;
  mesh: ObjMesh;
}
const topologies = new Map<string, Topology>();
export const topologyOf = (id: string) => topologies.get(id);

/** reads a library proxy (.proxy + its mesh) – another topology for the body, fitted like clothes */
export const prepareTopology = async (id: string) => {
  if (topologies.has(id)) {
    return;
  }
  const entry = libraryState().stored.find((other) => other.id === id);
  if (!entry) {
    throw new Error(t('humans.errors.notInLibrary'));
  }
  const files = pluginContext().storage.files;
  const fileOf = (ending: string) => {
    const path = Object.entries(entry.files).find(([file]) => file.toLowerCase().endsWith(fileNameOf(ending).toLowerCase()))?.[1];
    return path ? files.get(path) : Promise.resolve(undefined);
  };
  const proxyFile = await fileOf('.proxy');
  if (!proxyFile) {
    throw new Error(t('humans.errors.noProxy', { title: entry.title }));
  }
  const mhclo = parseMhclo(await proxyFile.text());
  const objFile = (mhclo.objFile && (await fileOf(mhclo.objFile))) || (await fileOf('.obj'));
  if (!objFile) {
    throw new Error(t('humans.errors.noMesh', { title: entry.title }));
  }
  const mesh = parseObjMesh(await objFile.text());
  if (mesh.vertices.length !== mhclo.refs.length) {
    throw new Error(t('humans.errors.meshMismatch', { title: entry.title }));
  }
  topologies.set(id, { id, mhclo, mesh });
};

/** the library's proxies: other topologies for the body */
export const proxies = () =>
  libraryState().stored.filter((entry) => Object.keys(entry.files).some((name) => name.toLowerCase().endsWith('.proxy')));

/** what can be worn: library assets with an .mhclo (clothes, hair, eyebrows, eyelashes, teeth, tongue, body parts) */
export const wearable = () =>
  libraryState().stored.filter(
    (entry) => entry.kind !== 'proxy' && Object.keys(entry.files).some((name) => name.toLowerCase().endsWith('.mhclo')),
  );
