import type { Editor, PEvt } from '../../../src/engine/editor';
import type { Overlay } from '../../../src/engine/overlay';
import type { FaceHit } from '../../../src/engine/viewer';
import type { Vector3 } from 'three';
import { bakeDecal, decalCorners, materialsUnder, readMaterialPictures, type DecalPicture } from './bake';
import { reactive } from 'vue';
import { pluginContext, t, THREE } from './runtime';

/** the decal being placed – its pixels kept out of Vue */
let picture: DecalPicture | null = null;
let shared: { name: string; aspect: number; width: number; turn: number } | null = null;
/** what the panel shows and sets – made on first use, since at import the plugin does not have the app's Vue yet */
export const useDecalState = () => (shared ??= reactive({ name: '', aspect: 1, width: 0.2, turn: 0 }));

export const setDecal = (decal: DecalPicture) => {
  picture = decal;
  Object.assign(useDecalState(), { name: decal.name, aspect: decal.pixels.height / decal.pixels.width });
};

/** the face hit's facing turned towards `from` – a face drawn the other way round still takes the decal on the seen side */
export const towardsViewer = (hit: FaceHit, from: Vector3) => {
  if (hit.normal.dot(from.clone().sub(hit.point)) < 0) {
    hit.normal.negate();
  }
  return hit;
};

/** puts the decal on at `hit` – reading the pictures of the materials under it first. Returns how many faces got it. */
export const placeDecal = async (editor: Editor, hit: FaceHit) => {
  if (!picture) {
    return 0;
  }
  await readMaterialPictures(materialsUnder(editor, hit));
  const { width, turn } = useDecalState();
  return bakeDecal(editor, hit, picture, width, turn);
};

/** the decal tool: the decal follows the pointer over surfaces as an outline; a click puts it on */
export const DECAL_TOOL = 'decals.place';

export const createDecalTool = (editor: Editor) => {
  const Base = pluginContext().classes.Tool;

  return new (class DecalTool extends Base {
    id = DECAL_TOOL;
    name = 'decals.tool';
    cursor = 'crosshair';
    private hit: FaceHit | null = null;

    status() {
      return t(picture ? 'decals.status' : 'decals.noPicture');
    }
    private pick(event: PEvt) {
      const hit = editor.viewer.pickFace(event.x, event.y);
      return hit && towardsViewer(hit, editor.viewer.rig.camera.position);
    }
    onMove(event: PEvt) {
      this.hit = this.pick(event);
      editor.redraw();
    }
    async onDown(event: PEvt) {
      if (event.button !== 0) {
        return;
      }
      const hit = this.pick(event);
      if (!picture) {
        pluginContext().ui.toast(t('decals.noPicture'));
        return;
      }
      if (hit && !(await placeDecal(editor, hit))) {
        pluginContext().ui.toast(t('decals.missed'));
      }
    }
    cancel() {
      this.hit = null;
      editor.redraw();
    }
    draw(overlay: Overlay) {
      if (!this.hit || !picture) {
        return;
      }
      const { aspect, width, turn } = useDecalState();
      const corners = decalCorners(this.hit, aspect, width, turn);
      overlay.polyline(corners, '#e8590c', 2, true);
      // which way is up: a tick from the top edge's middle
      const top = corners[0].clone().add(corners[1]).multiplyScalar(0.5);
      overlay.line(top, top.clone().add(corners[0].clone().sub(corners[3]).multiplyScalar(0.15)), '#e8590c', 2);
    }
  })(editor);
};

/** the surface a script names: the first face a ray from `at` + `towards` back along −`towards` hits */
export const surfaceAt = (editor: Editor, at: Vector3, towards: Vector3): FaceHit | null => {
  // bring a model a script just built into the view's meshes first
  editor.invalidate();
  editor.frame();
  const direction = towards.clone().normalize();
  const raycaster = new THREE.Raycaster(at.clone().addScaledVector(direction, 0.5), direction.clone().negate());
  for (const found of raycaster.intersectObjects(editor.viewer.pickMeshes, false)) {
    const context = found.object.userData.ctx;
    const faceId = found.object.userData.tri?.[found.faceIndex ?? -1];
    const face = context?.entities.faces.get(faceId);
    if (face) {
      const normal = context.entities.faceNormal(face).transformDirection(context.world);
      const hit: FaceHit = { point: found.point.clone(), faceId, context, normal, distance: found.distance };
      return towardsViewer(hit, at.clone().addScaledVector(direction, 1));
    }
  }
  return null;
};
