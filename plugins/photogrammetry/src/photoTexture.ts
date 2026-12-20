// The matched photo's colours on faces: each selected face gets its own picture, taken from the photo where the
// camera sees that face, laid out the way the app maps pictures flat onto faces – one undo step. Parts of a face that
// other faces hide from the camera stay white instead of taking the front face's colours.
// shortcut: what is hidden is tested on a grid of CELL px, so the edge of a hidden part is blocky – test each pixel
// near such an edge when photos of busy scenes need sharper ones.
import type { Editor } from '../../../src/engine/editor';
import type { MatchCamera } from './matchMath';
import type { Vec } from './scanMath';
import { currentPhoto } from './matchPhoto';
import { THREE } from './runtime';

/** longest side of a face's picture (px) */
const PICTURE_LIMIT = 1024;
/** size of the grid cells whose centre is tested for being hidden (px of the face's picture) */
const CELL = 16;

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
  // hidden from the camera: a ray from the camera hits another face before the point
  const meshes = editor.viewer.pickMeshes.filter((mesh) => mesh.visible && mesh.parent?.visible !== false);
  const raycaster = new THREE.Raycaster();
  (raycaster as { firstHitOnly?: boolean }).firstHitOnly = true;
  const eye = new THREE.Vector3(...camera.position);
  const hidden = (world: InstanceType<typeof THREE.Vector3>) => {
    const towards = world.clone().sub(eye);
    const distance = towards.length();
    raycaster.set(eye, towards.divideScalar(distance));
    // short of the point itself, so its own face does not count
    raycaster.far = distance * (1 - 1e-3) - 1e-3;
    return raycaster.intersectObjects(meshes, false).length > 0;
  };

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
      /** the model point at a place in the face's picture (px, rows from the top) */
      const worldAt = (column: number, row: number) =>
        editor.toWorld(
          point
            .copy(u)
            .multiplyScalar(uMin + (column / columns) * across)
            .addScaledVector(v, vMin + (1 - row / rows) * up)
            .addScaledVector(normal, offset)
            .clone(),
        );
      const [cellColumns, cellRows] = [Math.ceil(columns / CELL), Math.ceil(rows / CELL)];
      const hiddenCells: boolean[] = [];
      for (let cellRow = 0; cellRow < cellRows; cellRow++) {
        for (let cellColumn = 0; cellColumn < cellColumns; cellColumn++) {
          hiddenCells.push(hidden(worldAt(Math.min(columns, (cellColumn + 0.5) * CELL), Math.min(rows, (cellRow + 0.5) * CELL))));
        }
      }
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
          if (
            hiddenCells[Math.floor(row / CELL) * cellColumns + Math.floor(column / CELL)] ||
            !seen ||
            seen[0] < 0 ||
            seen[1] < 0 ||
            seen[0] >= size[0] ||
            seen[1] >= size[1]
          ) {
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
      // a picture it brought along lies elsewhere
      face.uv = undefined;
    });
  });
  return faces.length;
};
