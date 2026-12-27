// The picture of an imported textured material, kept in the model, and how large it lies on the faces.
import * as THREE from 'three';
import { IMAGE_LIMIT } from '../utils/imageFile';
import { uvAttribute } from './meshSimplify';
import type { MaterialDef, MaterialMapKind } from '../core/document';

/** this many triangles of a mesh are looked at to find how large the picture lies */
const MAX_SAMPLES = 2000;

export interface ImportedTile {
  /** height / width of one tile */
  imageAspect: number;
  /** width of one tile (m) */
  textureSize: number;
}
export interface ImportedImage extends ImportedTile {
  /** data URL, as the model saves material pictures */
  image: string;
}

type Drawable = CanvasImageSource & { width: number; height: number };

/** the texture's picture as something a canvas draws – raw bytes (TGA) become a canvas; null without one */
export const drawableOf = ({ image }: THREE.Texture): Drawable | null => {
  const source = image as (Drawable & { data?: unknown }) | null;
  if (!source?.width || !source.height) {
    return null;
  }
  const { data, width, height } = source;
  if (!(data instanceof Uint8Array) || data.length !== width * height * 4) {
    return source;
  }
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data), width, height), 0, 0);
  return canvas;
};

/** `mask` as the opacity of what the canvas shows: its own see-through parts, else its brightness (white stays) */
const cutBy = (mask: Drawable, canvas: HTMLCanvasElement) => {
  const { width, height } = canvas;
  const shape = document.createElement('canvas');
  [shape.width, shape.height] = [width, height];
  const context = shape.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(mask, 0, 0, width, height);
  const cut = context.getImageData(0, 0, width, height).data;
  const at = cut.some((value, k) => k % 4 === 3 && value < 250) ? 3 : 1;
  const target = canvas.getContext('2d')!;
  const pixels = target.getImageData(0, 0, width, height);
  for (let k = 0; k < cut.length; k += 4) {
    pixels.data[k + 3] = (pixels.data[k + 3] * cut[k + at]) / 255;
  }
  target.putImageData(pixels, 0, 0);
};

/** the 256 values of a colour channel (sRGB) times `factor`, multiplied in linear light as the shader does */
export const tintedValues = (factor: number) => {
  const color = new THREE.Color();
  return Uint8ClampedArray.from({ length: 256 }, (_, value) => {
    const { r } = color.setRGB(value / 255, 0, 0, THREE.SRGBColorSpace);
    return color.setRGB(Math.min(1, r * factor), 0, 0).convertLinearToSRGB().r * 255;
  });
};

/** the canvas's picture times the material's colour */
const tintBy = (tint: THREE.Color, canvas: HTMLCanvasElement) => {
  const context = canvas.getContext('2d')!;
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const channels = tint.toArray().map(tintedValues);
  for (let k = 0; k < pixels.data.length; k += 4) {
    channels.forEach((values, channel) => (pixels.data[k + channel] = values[pixels.data[k + channel]]));
  }
  context.putImageData(pixels, 0, 0);
};

/** how a material changes its colour picture: `tint` (linear) multiplies it, `mask` cuts it out */
interface PictureChange {
  tint?: THREE.Color;
  mask?: THREE.Texture | null;
}

/**
 * the texture's picture as a data URL (at most IMAGE_LIMIT px), tinted and cut out; null when it cannot be drawn or read back.
 * shortcut: the mask lies as the picture does, a texture transform of its own is not looked at.
 */
const pictureUrl = (map: THREE.Texture, seeThrough: boolean, { tint, mask }: PictureChange = {}) => {
  const image = drawableOf(map);
  if (!image) {
    return null;
  }
  const scale = Math.min(1, IMAGE_LIMIT / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  try {
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    if (tint && tint.getHex() !== 0xffffff) {
      tintBy(tint, canvas);
    }
    const shape = mask && drawableOf(mask);
    if (shape) {
      cutBy(shape, canvas);
    }
    return canvas.toDataURL(seeThrough ? 'image/png' : 'image/jpeg', 0.9);
  } catch {
    // compressed textures cannot be drawn, a picture from elsewhere cannot be read back
    return null;
  }
};

const median = (values: number[]) => {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)];
};

/**
 * Metres per texture unit along u and v, from the triangles' texture coordinates (median, so a few stretched
 * triangles do not count); null without texture coordinates.
 */
const metresPerUnit = (map: THREE.Texture, geometry: THREE.BufferGeometry, start: number, count: number, matrix: THREE.Matrix4) => {
  const uv = uvAttribute(geometry, map);
  const position = geometry.getAttribute('position');
  if (!uv || !position) {
    return null;
  }
  map.updateMatrix();
  const index = geometry.getIndex();
  const corner = (i: number) => (index ? index.getX(i) : i);
  const points = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const coords = [new THREE.Vector2(), new THREE.Vector2(), new THREE.Vector2()];
  const alongU: number[] = [];
  const alongV: number[] = [];
  const step = Math.max(1, Math.ceil(count / 3 / MAX_SAMPLES)) * 3;
  for (let i = start; i + 2 < start + count; i += step) {
    for (let k = 0; k < 3; k++) {
      points[k].fromBufferAttribute(position as THREE.BufferAttribute, corner(i + k)).applyMatrix4(matrix);
      coords[k].fromBufferAttribute(uv, corner(i + k)).applyMatrix3(map.matrix);
    }
    const edge1 = points[1].clone().sub(points[0]),
      edge2 = points[2].clone().sub(points[0]);
    const [du1, dv1, du2, dv2] = [
      coords[1].x - coords[0].x,
      coords[1].y - coords[0].y,
      coords[2].x - coords[0].x,
      coords[2].y - coords[0].y,
    ];
    const det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-12) {
      continue;
    }
    // how far the surface runs for one unit of u and of v
    alongU.push(edge1.clone().multiplyScalar(dv2).sub(edge2.clone().multiplyScalar(dv1)).length() / Math.abs(det));
    alongV.push(edge2.clone().multiplyScalar(du1).sub(edge1.clone().multiplyScalar(du2)).length() / Math.abs(det));
  }
  return alongU.length ? { u: median(alongU), v: median(alongV) } : null;
};

/** the size of a picture's tile from where `geometry` uses it (triangles `start` … `start + count`, placed by `matrix`) */
export const importedTile = (
  map: THREE.Texture,
  geometry: THREE.BufferGeometry,
  start: number,
  count: number,
  matrix: THREE.Matrix4,
): ImportedTile | null => {
  const size = metresPerUnit(map, geometry, start, count, matrix);
  return size && size.u > 1e-6 && size.v > 1e-6 ? { textureSize: size.u, imageAspect: size.v / size.u } : null;
};

/**
 * The picture of a textured material and its tile size from where `geometry` uses it (triangles `start` … `start + count`,
 * placed by `matrix`). Null when the picture cannot be read – the caller then keeps the mean colour.
 * Where each face shows its part of the picture goes along as texture coordinates; the size is for faces drawn later.
 */
export const importedImage = (
  map: THREE.Texture,
  geometry: THREE.BufferGeometry,
  start: number,
  count: number,
  matrix: THREE.Matrix4,
  seeThrough: boolean,
  change?: PictureChange,
): ImportedImage | null => {
  const image = pictureUrl(map, seeThrough, change);
  const tile = image ? importedTile(map, geometry, start, count, matrix) : null;
  return image && tile ? { image, ...tile } : null;
};

/** where three.js' materials have the further pictures of ours */
export const MAP_SLOTS = {
  normal: 'normalMap',
  roughness: 'roughnessMap',
  metalness: 'metalnessMap',
  ao: 'aoMap',
  glow: 'emissiveMap',
} as const;

/** the picture whose texture coordinates count: the colour's, else the first of the further ones */
export const leadingMap = (material: THREE.Material): THREE.Texture | null => {
  const source = material as THREE.MeshStandardMaterial;
  return source.map ?? Object.values(MAP_SLOTS).reduce<THREE.Texture | null>((found, slot) => found ?? source[slot] ?? null, null);
};

// files keep values as short floats: 0.1 comes as 0.10000000149
const tidy = (value: number) => Math.round(value * 1e4) / 1e4;

/** it glows just as its colour picture looks – one picture is enough for both then */
const glowsAsShown = ({ map, color, emissive, emissiveMap }: THREE.MeshStandardMaterial) =>
  !!map && map.source === emissiveMap?.source && color.getHex() === 0xffffff && emissive.getHex() === 0xffffff;

/** what a material shines by itself; `kept` is what the model has of its pictures – one that is not readable does not glow */
export const importedGlow = (
  material: THREE.Material,
  kept: Pick<MaterialDef, 'image' | 'maps'>,
): Pick<MaterialDef, 'glow' | 'glowColor'> => {
  const source = material as THREE.MeshStandardMaterial;
  const { emissive, emissiveMap, emissiveIntensity = 1, map, color } = source;
  if (!emissive || (emissiveMap && !kept.maps?.glow && !(kept.image && glowsAsShown(source)))) {
    return {};
  }
  // a colour brighter than white is white and a stronger glow
  const peak = Math.max(1, ...emissive.toArray());
  const glow = tidy(emissiveIntensity * peak);
  const look = emissive.clone().multiplyScalar(1 / peak);
  if (glow <= 0 || look.getHex() === 0) {
    return {};
  }
  const same = emissiveMap ? look.getHex() === 0xffffff : !map && look.getHex() === color?.getHex();
  return { glow, ...(!same && { glowColor: `#${look.getHexString()}` }) };
};

/**
 * Roughness and metalness of a material without such pictures, where they say something: metal, or glossy. The rest looks
 * as it always did; both at 1 is what glTF assumes when the file says nothing.
 */
export const importedShine = (material: THREE.Material): Pick<MaterialDef, 'roughness' | 'metalness'> => {
  const { roughness, metalness } = material as THREE.MeshStandardMaterial;
  if (roughness === undefined || metalness === undefined || (roughness === 1 && metalness === 1)) {
    return {};
  }
  const within = (value: number) => tidy(THREE.MathUtils.clamp(value, 0, 1));
  return metalness > 0.01 || roughness < 0.5 ? { roughness: within(roughness), metalness: within(metalness) } : {};
};

/** how a texture lies on: by which coordinates, moved, turned and repeated how */
const layOf = (texture: THREE.Texture) => {
  texture.updateMatrix();
  return [texture.channel, texture.flipY, ...texture.matrix.elements.map((part) => part.toFixed(5))].join(' ');
};

/** the first of the further pictures that lies otherwise than the leading one (ao over the whole object, a fine relief) */
export const secondMap = (material: THREE.Material): THREE.Texture | null => {
  const leading = leadingMap(material);
  const others = Object.values(MAP_SLOTS).map((slot) => (material as THREE.MeshStandardMaterial)[slot]);
  return (leading && others.find((texture) => texture && layOf(texture) !== layOf(leading))) ?? null;
};

/**
 * The material's normal, roughness, metalness, ao and glow pictures – they lie on like its colour picture or by a second
 * set of coordinates. With a roughness or
 * metalness picture its factor comes along, as three multiplies the two (glTF keeps both in one picture, green and blue).
 * shortcut: a picture that lies in a third way lies like the colour picture – more sets when such files show up.
 */
export const importedMaps = (material: THREE.Material): Pick<MaterialDef, 'maps' | 'uv2Maps' | 'roughness' | 'metalness'> => {
  const source = material as THREE.MeshStandardMaterial;
  const second = secondMap(material);
  const uv2Maps: MaterialMapKind[] = [];
  const maps: NonNullable<MaterialDef['maps']> = {};
  const urls = new Map<THREE.Texture, string | null>();
  for (const [kind, slot] of Object.entries(MAP_SLOTS) as [MaterialMapKind, (typeof MAP_SLOTS)[MaterialMapKind]][]) {
    const texture = source[slot];
    // without a colour it does not glow at all
    if (!texture || (kind === 'glow' && (glowsAsShown(source) || source.emissive.getHex() === 0))) {
      continue;
    }
    if (!urls.has(texture)) {
      urls.set(texture, pictureUrl(texture, false));
    }
    const url = urls.get(texture);
    if (url) {
      maps[kind] = url;
      if (second && layOf(texture) === layOf(second)) {
        uv2Maps.push(kind);
      }
    }
  }
  if (!Object.keys(maps).length) {
    return {};
  }
  return {
    maps,
    ...(uv2Maps.length && { uv2Maps }),
    ...(maps.roughness && { roughness: THREE.MathUtils.clamp(source.roughness, 0, 1) }),
    ...(maps.metalness && { metalness: THREE.MathUtils.clamp(source.metalness, 0, 1) }),
  };
};
