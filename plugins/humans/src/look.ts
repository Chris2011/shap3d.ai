// A human's look: its skin (the colour of its origins, or a skin from the library – an .mhmat with its pictures), its
// eyes (MakeHuman's eye with a colour, or eyes from the library) and make-up layers (pictures from the library laid
// over the skin, each with its strength). Pictures are read and mixed ahead (prepareLook) – the build, which runs in a
// script, then finds them made.
import type { MaterialDef } from '../../../src/core/document';
import { colourPicturePath, libraryState } from './library';
import { fileNameOf, parseMhmat } from './proxy';
import { pluginContext, t } from './runtime';
import { mapSkin, paintSkin, type SkinMap, type SkinMesh } from './skinPaint';

export interface Look {
  /** a skin from the library (its id) – missing: the colour of the origins */
  skin?: string;
  /** an eye colour (EYE_COLOURS) or eyes from the library (id) – missing: brown */
  eyes?: string;
  /** make-up: pictures from the library over the skin, 0 … 1 strong, the first lowest */
  makeup?: { id: string; strength: number }[];
}

/** colours the eyes come in: MakeHuman's brown eye, its iris turned to these */
export const EYE_COLOURS: Record<string, string> = {
  brown: '',
  blue: '#3d74c2',
  green: '#4f8f4a',
  grey: '#7e8c99',
  hazel: '#8c6b36',
  amber: '#b9802b',
  dark: '#3a2a1c',
};

/** the size skin pictures are mixed at – a model keeps them, so they stay moderate */
const SKIN_SIZE = 1024;
/** light goes into skin, and it has pores – the app shows both on its finer quality levels */
const ALIVE = { subsurface: 0.65, pores: 0.6 };
const EYE_SIZE = 512;

/** materials made ahead, by the name the build gives them */
const made = new Map<string, MaterialDef>();
export const madeMaterial = (name: string) => made.get(name);

const blobToDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
const canvasOf = (size: number) => {
  const canvas = new OffscreenCanvas(size, size);
  return { canvas, context: canvas.getContext('2d', { willReadFrequently: true })! };
};
const pictureUrl = async (canvas: OffscreenCanvas, type = 'image/png') =>
  blobToDataUrl(await canvas.convertToBlob({ type, quality: 0.88 }));

/** a picture's iris turned to another colour: its coloured pixels take the colour's hue and saturation, their own lightness */
const recolour = (pixels: Uint8ClampedArray, colour: string) => {
  const [tr, tg, tb] = [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16) / 255);
  const targetMax = Math.max(tr, tg, tb),
    targetMin = Math.min(tr, tg, tb);
  for (let k = 0; k < pixels.length; k += 4) {
    const [r, g, b] = [pixels[k] / 255, pixels[k + 1] / 255, pixels[k + 2] / 255];
    const max = Math.max(r, g, b),
      min = Math.min(r, g, b);
    const lightness = (max + min) / 2;
    // the white of the eye and the black pupil stay
    if (max - min < 0.08 || lightness > 0.85 || lightness < 0.06) {
      continue;
    }
    // the target colour scaled to this pixel's lightness
    const scale = lightness / ((targetMax + targetMin) / 2 || 1);
    pixels[k] = Math.min(255, tr * scale * 255);
    pixels[k + 1] = Math.min(255, tg * scale * 255);
    pixels[k + 2] = Math.min(255, tb * scale * 255);
  }
};

/** a library asset's file by name ending (".mhmat", ".png" …) or exact name */
const fileOf = async (id: string, name: string) => {
  const entry = libraryState().stored.find((other) => other.id === id);
  const path =
    entry &&
    Object.entries(entry.files).find(
      ([file]) => file.toLowerCase() === name.toLowerCase() || file.toLowerCase().endsWith(name.toLowerCase()),
    )?.[1];
  return path ? pluginContext().storage.files.get(path) : undefined;
};
/** a library asset's colour picture when its material's one is missing (see colourPicturePath) */
const colourPictureOf = async (id: string) => {
  const entry = libraryState().stored.find((other) => other.id === id);
  const path = entry && colourPicturePath(entry);
  return path ? pluginContext().storage.files.get(path) : undefined;
};
/** the library asset's picture to lay on: its material's diffuse picture, else its colour picture */
const pictureOf = async (id: string) => {
  const mhmat = await fileOf(id, '.mhmat');
  const read = mhmat ? parseMhmat(await mhmat.text()) : undefined;
  return {
    read,
    picture: (read?.diffuse && (await fileOf(id, fileNameOf(read.diffuse)))) || (await colourPictureOf(id)),
  };
};
const titleOf = (id: string) => libraryState().stored.find((entry) => entry.id === id)?.title ?? id;

/** the name of the skin material a look and a skin colour give – the same look shares one */
export const skinName = (look: Look, colour: string) =>
  look.skin || look.makeup?.length
    ? `${t('humans.skin')} ${[look.skin ? titleOf(look.skin) : colour, ...(look.makeup ?? []).map(({ id, strength }) => `${titleOf(id)} ${Math.round(strength * 100)}`)].join(' + ')}`
    : `${t('humans.skin')} ${colour}`;
export const eyeName = (look: Look) =>
  `${t('humans.eyes')} ${look.eyes && !EYE_COLOURS[look.eyes] && look.eyes !== 'brown' ? titleOf(look.eyes) : t(`humans.eyeColours.${look.eyes ?? 'brown'}`)}`;

let skinMesh: SkinMesh | null = null;
let skinMap: SkinMap | null = null;
/** the base mesh the plugin's own skin is worked out on */
export const useSkinMesh = (mesh: SkinMesh) => {
  skinMesh = mesh;
};
/** the plugin's own skin in a colour */
const paintedSkin = (colour: string) => {
  const { canvas, context } = canvasOf(SKIN_SIZE);
  skinMap ??= mapSkin(skinMesh!, SKIN_SIZE);
  context.putImageData(new ImageData(paintSkin(skinMap, colour), SKIN_SIZE, SKIN_SIZE), 0, 0);
  return canvas;
};

/** the skin material: the skin's picture (or its colour), the make-up laid over it, its normal map */
const makeSkin = async (look: Look, colour: string): Promise<MaterialDef> => {
  const name = skinName(look, colour);
  if (!look.skin && !look.makeup?.length) {
    return {
      name,
      color: colour,
      opacity: 1,
      ...ALIVE,
      image: await pictureUrl(paintedSkin(colour), 'image/jpeg'),
      imageAspect: 1,
      textureSize: 1,
    };
  }
  const { canvas, context } = canvasOf(SKIN_SIZE);
  let normal: string | undefined;
  let roughness: number | undefined;
  if (look.skin) {
    const { read, picture } = await pictureOf(look.skin);
    if (picture) {
      context.drawImage(await createImageBitmap(picture), 0, 0, SKIN_SIZE, SKIN_SIZE);
    } else {
      context.fillStyle = read?.color ?? colour;
      context.fillRect(0, 0, SKIN_SIZE, SKIN_SIZE);
    }
    const normalFile = read?.normal && (await fileOf(look.skin, fileNameOf(read.normal)));
    normal = normalFile ? await blobToDataUrl(normalFile) : undefined;
    roughness = read ? 1 - read.shininess * 0.6 : undefined;
  } else {
    context.drawImage(paintedSkin(colour), 0, 0, SKIN_SIZE, SKIN_SIZE);
  }
  for (const layer of look.makeup ?? []) {
    const { picture } = await pictureOf(layer.id);
    if (picture) {
      context.globalAlpha = Math.min(1, Math.max(0, layer.strength));
      context.drawImage(await createImageBitmap(picture), 0, 0, SKIN_SIZE, SKIN_SIZE);
      context.globalAlpha = 1;
    }
  }
  return {
    name,
    color: '#ffffff',
    opacity: 1,
    image: await pictureUrl(canvas, 'image/jpeg'),
    imageAspect: 1,
    textureSize: 1,
    ...ALIVE,
    ...(roughness !== undefined ? { roughness } : {}),
    ...(normal ? { maps: { normal } } : {}),
  };
};

let brownEye: Promise<ImageBitmap> | null = null;
/** the eye material: MakeHuman's eye in a colour, or eyes from the library */
const makeEyes = async (look: Look): Promise<MaterialDef> => {
  const name = eyeName(look);
  const { canvas, context } = canvasOf(EYE_SIZE);
  const fromLibrary = look.eyes && !(look.eyes in EYE_COLOURS) ? (await pictureOf(look.eyes)).picture : undefined;
  if (fromLibrary) {
    context.drawImage(await createImageBitmap(fromLibrary), 0, 0, EYE_SIZE, EYE_SIZE);
  } else {
    brownEye ??= createImageBitmap(pluginContext().assets.blob('eyes/brown_eye.png')!);
    context.drawImage(await brownEye, 0, 0, EYE_SIZE, EYE_SIZE);
    const colour = EYE_COLOURS[look.eyes ?? 'brown'];
    if (colour) {
      const pixels = context.getImageData(0, 0, EYE_SIZE, EYE_SIZE);
      recolour(pixels.data, colour);
      context.putImageData(pixels, 0, 0);
    }
  }
  // wet: the tear film mirrors the room and the sun – the light in the eyes (core 0.30.0)
  return { name, color: '#ffffff', opacity: 1, image: await pictureUrl(canvas), imageAspect: 1, textureSize: 1, roughness: 0.25, wet: 1 };
};

/** reads and mixes a look's pictures, so the build finds its materials made */
export const prepareLook = async (look: Look, skinColour: string) => {
  for (const material of [await makeSkin(look, skinColour), await makeEyes(look)]) {
    made.set(material.name, material);
  }
};
export const lookReady = (look: Look, skinColour: string) => made.has(skinName(look, skinColour)) && made.has(eyeName(look));
