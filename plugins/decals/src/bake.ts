// Putting a decal onto a surface: projected straight along the surface's facing at the point clicked, onto every face
// of that group or component it reaches – each such face gets its own picture, its material with the decal laid over
// it, laid out the way the app maps pictures flat onto faces. Saved with the model, one undo step.
import type { Editor } from '../../../src/engine/editor';
import type { FaceHit } from '../../../src/engine/viewer';
import type { MaterialDef } from '../../../src/core/document';
import type { Vector3 } from 'three';
import { decalFrame, decalPoint, over, picturePlace, type Vec } from './decalMath';
import { THREE } from './runtime';

/** the decal's picture, as pixels */
export interface DecalPicture {
  name: string;
  pixels: ImageData;
}

/** longest side of a face's new picture (px) */
const PICTURE_LIMIT = 2048;
/** faces turned further than this from the decal's facing (cos of the angle) are left out – their side would smear */
const FACING = 0.2;

/** the axes a face's picture runs along – as the app's planeBasis (src/core/geometry.ts), which places pictures on faces */
const faceAxes = (normal: Vector3) => {
  const reference = Math.abs(normal.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const u = reference.clone().cross(normal).normalize();
  return { u, v: normal.clone().cross(u).normalize() };
};

/** pictures of materials, read once – a face's own picture under the decal */
const materialPixels = new Map<string, ImageData>();

const pixelsOf = (image: CanvasImageSource, width: number, height: number) => {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
};

/** reads the pictures of these materials, so the decal can lie over them (call before bakeDecal) */
export const readMaterialPictures = async (materials: (MaterialDef | undefined)[]) => {
  for (const material of materials) {
    if (material?.image && !materialPixels.has(material.image)) {
      const image = new Image();
      image.src = material.image;
      await image.decode().catch(() => undefined);
      if (image.naturalWidth) {
        materialPixels.set(material.image, pixelsOf(image, image.naturalWidth, image.naturalHeight));
      }
    }
  }
};

/** the colour of a material at a point of a face (its own coordinates along the face's axes) – r, g, b 0 … 255 */
const materialColour = (
  material: MaterialDef | undefined,
  fallback: string,
  along: number,
  across: number,
  /** where the face itself shows the picture, for one that came with a file */
  own: ((along: number, across: number) => [number, number]) | null,
): [number, number, number] => {
  const pixels = material?.image ? materialPixels.get(material.image) : undefined;
  if (material && pixels) {
    // as the app lays a picture on a face (textureTile, tileUv in src/core/textures.ts)
    const width = material.textureSize ?? 1;
    const height = width * (material.imageAspect ?? 1);
    const angle = ((material.textureRotation ?? 0) * Math.PI) / 180;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    const [u, v] = own?.(along, across) ?? [
      (along * cos + across * sin - (material.textureOffset?.[0] ?? 0)) / width,
      (across * cos - along * sin - (material.textureOffset?.[1] ?? 0)) / height,
    ];
    const fraction = (value: number) => value - Math.floor(value);
    const x = Math.min(pixels.width - 1, Math.floor(fraction(u) * pixels.width));
    const y = Math.min(pixels.height - 1, Math.floor((1 - fraction(v)) * pixels.height));
    const at = (y * pixels.width + x) * 4;
    return [pixels.data[at], pixels.data[at + 1], pixels.data[at + 2]];
  }
  const colour = new THREE.Color(material?.color ?? fallback);
  return [colour.r * 255, colour.g * 255, colour.b * 255].map((value) => Math.round(value)) as [number, number, number];
};

/** the materials the faces under a decal show now – to read their pictures first */
export const materialsUnder = (editor: Editor, hit: FaceHit) => {
  const inherited = hit.context.path[hit.context.path.length - 1]?.material;
  return [...hit.context.entities.faces.values()].map((face) => editor.model.material(face.material ?? inherited));
};

/**
 * Lays the decal (`width` metres wide, turned `turn` degrees) onto the surface at `hit`. Returns how many faces got
 * it.
 */
export const bakeDecal = (editor: Editor, hit: FaceHit, decal: DecalPicture, width: number, turn: number) => {
  const { entities, world, path } = hit.context;
  const pixels = decal.pixels;
  const height = (width * pixels.height) / pixels.width;
  const frame = decalFrame(hit.point.toArray() as Vec, hit.normal.toArray() as Vec, width, height, turn);
  const depth = Math.max(width, height) / 2;
  const facing = new THREE.Vector3(...frame.normal);
  const turnNormals = new THREE.Matrix3().getNormalMatrix(world);
  const inherited = path[path.length - 1]?.material;
  const fallback = editor.model.settings.style.frontColor;
  // as fine as the decal's own pixels
  const perMetre = pixels.width / width;
  const point = new THREE.Vector3();
  const seen = new THREE.Vector3();
  const taken = new Set(editor.model.materials.map((material) => material.name));
  let count = 0;

  editor.commit('decals.undo.place', () => {
    for (const face of entities.faces.values()) {
      const normal = entities.faceNormal(face);
      if (normal.clone().applyMatrix3(turnNormals).normalize().dot(facing) < FACING) {
        continue;
      }
      const corners = face.outer.map((id) => entities.positionOf(id));
      // reached at all? one of the face's corners or its middle in the rectangle – or the decal's centre on the face
      const middle = corners.reduce((sum, corner) => sum.add(corner), new THREE.Vector3()).divideScalar(corners.length);
      const inDecal = (local: Vector3) => decalPoint(frame, seen.copy(local).applyMatrix4(world).toArray() as Vec, depth);
      if (!corners.some(inDecal) && !inDecal(middle) && face.id !== hit.faceId) {
        continue;
      }
      const { u, v } = faceAxes(normal);
      const [us, vs] = [corners.map((corner) => corner.dot(u)), corners.map((corner) => corner.dot(v))];
      const [uMin, vMin] = [Math.min(...us), Math.min(...vs)];
      const [across, up] = [Math.max(...us) - uMin, Math.max(...vs) - vMin];
      if (!(across > 1e-6 && up > 1e-6)) {
        continue;
      }
      const offset = corners[0].dot(normal);
      const scale = Math.min(perMetre, PICTURE_LIMIT / Math.max(across, up));
      const [columns, rows] = [Math.max(1, Math.round(across * scale)), Math.max(1, Math.round(up * scale))];
      const material = editor.model.material(face.material ?? inherited);
      const own = face.uv ? picturePlace(us, vs, face.uv) : null;
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [columns, rows];
      const context = canvas.getContext('2d')!;
      const picture = context.createImageData(columns, rows);
      for (let row = 0; row < rows; row++) {
        // pictures lie on faces upside down to their pixel rows (three.js flips them): the top row is the far v
        const alongV = vMin + (1 - (row + 0.5) / rows) * up;
        for (let column = 0; column < columns; column++) {
          const alongU = uMin + ((column + 0.5) / columns) * across;
          let colour = materialColour(material, fallback, alongU, alongV, own);
          point.copy(u).multiplyScalar(alongU).addScaledVector(v, alongV).addScaledVector(normal, offset).applyMatrix4(world);
          const place = decalPoint(frame, point.toArray() as Vec, depth);
          if (place) {
            const x = Math.min(pixels.width - 1, Math.floor(place[0] * pixels.width));
            const y = Math.min(pixels.height - 1, Math.floor(place[1] * pixels.height));
            const at = (y * pixels.width + x) * 4;
            colour = over(colour, [pixels.data[at], pixels.data[at + 1], pixels.data[at + 2], pixels.data[at + 3]]);
          }
          picture.data.set([colour[0], colour[1], colour[2], 255], (row * columns + column) * 4);
        }
      }
      context.putImageData(picture, 0, 0);
      let name = `${decal.name} ${++count}`;
      for (let extra = 2; taken.has(name); extra++) {
        name = `${decal.name} ${count}.${extra}`;
      }
      taken.add(name);
      editor.model.materials.push({
        name,
        color: '#ffffff',
        opacity: 1,
        image: canvas.toDataURL('image/jpeg', 0.92),
        imageAspect: up / across,
        textureSize: across,
        textureOffset: [uMin, vMin],
      });
      face.material = name;
      face.uv = undefined;
    }
  });
  return count;
};

/** the four corners of the decal at `hit`, in the model – for the tool's preview */
export const decalCorners = (hit: FaceHit, aspect: number, width: number, turn: number) => {
  const frame = decalFrame(hit.point.toArray() as Vec, hit.normal.toArray() as Vec, width, width * aspect, turn);
  const [right, up] = [new THREE.Vector3(...frame.right), new THREE.Vector3(...frame.up)];
  return [
    [-1, 1],
    [1, 1],
    [1, -1],
    [-1, -1],
  ].map(([x, y]) =>
    hit.point
      .clone()
      .addScaledVector(right, (x * width) / 2)
      .addScaledVector(up, (y * width * aspect) / 2),
  );
};

/** reads a picture file into a decal (at most 1024 px, its see-through parts kept) */
export const readDecal = async (file: Blob, name: string): Promise<DecalPicture> => {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight));
    return {
      name,
      pixels: pixelsOf(image, Math.max(1, Math.round(image.naturalWidth * scale)), Math.max(1, Math.round(image.naturalHeight * scale))),
    };
  } finally {
    URL.revokeObjectURL(url);
  }
};

/** a canvas or a loaded picture as a decal – for scripts */
export const decalFromImage = (image: HTMLCanvasElement | HTMLImageElement, name: string): DecalPicture => {
  const [width, height] = image instanceof HTMLCanvasElement ? [image.width, image.height] : [image.naturalWidth, image.naturalHeight];
  return { name, pixels: pixelsOf(image, width, height) };
};
