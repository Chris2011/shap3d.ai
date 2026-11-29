// The matched photo's colours on faces: each selected face gets its own picture, taken from the photo where the
// camera sees that face, laid out the way the app maps pictures flat onto faces – one undo step.
// shortcut: nothing hides one face from another – a face behind another gets the front one's colours; check what the
// camera can see (a depth pass) when photos of busy scenes need it.
import type { Editor } from '../../../src/engine/editor';
import type { MatchCamera } from './matchMath';
import type { Vec } from './scanMath';
import { currentPhoto } from './matchPhoto';
import { THREE } from './runtime';

/** longest side of a face's picture (px) */
const PICTURE_LIMIT = 1024;

/** the axes a face's picture runs along – as the app's planeBasis (src/core/geometry.ts), which places pictures on faces */
const faceAxes = (normal: Vec) => {
  const n = new THREE.Vector3(...normal);
  const reference = Math.abs(n.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
  const u = reference.clone().cross(n).normalize();
  return { u, v: n.clone().cross(u).normalize() };
};

/** where the camera shows a model point on the photo (pixels from its top left) – null behind the camera */
export const photoPixel = (camera: MatchCamera, [width, height]: [number, number], point: Vec): [number, number] | null => {
  const [position, forward, up] = [camera.position, camera.forward, camera.up].map((v) => new THREE.Vector3(...v));
  const local = new THREE.Vector3(...point).sub(position);
  const depth = local.dot(forward);
  if (depth <= 1e-6) {
    return null;
  }
  const right = forward.clone().cross(up);
  return [width / 2 + (camera.focal * local.dot(right)) / depth, height / 2 - (camera.focal * local.dot(up)) / depth];
};

/**
 * Puts the photo on the selected faces of the open context. Returns how many faces got it, or null when no photo is
 * matched.
 */
export const photoOnFaces = (editor: Editor, materialName: string) => {
  const photo = currentPhoto();
  if (!photo?.camera) {
    return null;
  }
  const camera = photo.camera;
  const image = photo.image;
  const size: [number, number] = [image.naturalWidth, image.naturalHeight];
  const source = document.createElement('canvas');
  [source.width, source.height] = size;
  const sourceContext = source.getContext('2d')!;
  sourceContext.drawImage(image, 0, 0);
  const pixels = sourceContext.getImageData(0, 0, size[0], size[1]).data;

  const entities = editor.entities;
  const faces = editor
    .selected()
    .filter((item) => item.kind === 'face')
    .map((item) => entities.faces.get(item.id))
    .filter((face) => !!face);
  if (!faces.length) {
    return 0;
  }
  editor.commit('photogrammetry.undo.photoOnFaces', () => {
    faces.forEach((face, number) => {
      const normal = entities.faceNormal(face);
      const { u, v } = faceAxes(normal.toArray() as Vec);
      const corners = face.outer.map((id) => entities.positionOf(id));
      const [us, vs] = [corners.map((corner) => corner.dot(u)), corners.map((corner) => corner.dot(v))];
      const [uMin, vMin] = [Math.min(...us), Math.min(...vs)];
      const [across, up] = [Math.max(...us) - uMin, Math.max(...vs) - vMin];
      if (!(across > 1e-6 && up > 1e-6)) {
        return;
      }
      // the face's plane in the open context; any point on it gives its offset along the normal
      const offset = corners[0].dot(normal);
      const scale = PICTURE_LIMIT / Math.max(across, up);
      const [columns, rows] = [Math.max(1, Math.round(across * scale)), Math.max(1, Math.round(up * scale))];
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [columns, rows];
      const context = canvas.getContext('2d')!;
      const picture = context.createImageData(columns, rows);
      const point = new THREE.Vector3();
      for (let row = 0; row < rows; row++) {
        // pictures lie on faces upside down to their pixel rows (three.js flips them): the top row is the far v
        const along = vMin + (1 - (row + 0.5) / rows) * up;
        for (let column = 0; column < columns; column++) {
          point
            .copy(u)
            .multiplyScalar(uMin + ((column + 0.5) / columns) * across)
            .addScaledVector(v, along)
            .addScaledVector(normal, offset);
          const seen = photoPixel(camera, size, editor.toWorld(point.clone()).toArray() as Vec);
          const at = (row * columns + column) * 4;
          if (!seen || seen[0] < 0 || seen[1] < 0 || seen[0] >= size[0] || seen[1] >= size[1]) {
            picture.data.set([255, 255, 255, 255], at);
            continue;
          }
          const from = (Math.floor(seen[1]) * size[0] + Math.floor(seen[0])) * 4;
          picture.data.set([pixels[from], pixels[from + 1], pixels[from + 2], 255], at);
        }
      }
      context.putImageData(picture, 0, 0);
      const taken = new Set(editor.model.materials.map((material) => material.name));
      let name = `${materialName} ${number + 1}`;
      for (let extra = 2; taken.has(name); extra++) {
        name = `${materialName} ${number + 1}.${extra}`;
      }
      editor.model.materials.push({
        name,
        color: '#ffffff',
        opacity: 1,
        image: canvas.toDataURL('image/jpeg', 0.9),
        imageAspect: up / across,
        textureSize: across,
        textureOffset: [uMin, vMin],
      });
      face.material = name;
    });
  });
  return faces.length;
};
