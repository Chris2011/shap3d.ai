// A human as a .glb or .fbx for game engines: the meshes it is built from, MakeHuman's skeleton with its skin weights, and its
// motion as the Animation plugin works it out. Written from the human's values, not from its group: what was drawn on or
// cut out of the group by hand does not go along, nor does the swelling of its muscles.
import type { ScriptApi } from '../../../src/scripting/api';
import { bodyPieces, findInstance, humanOf, keepGarments } from './build';
import { ARKIT, arkitMorphs } from './arkit';
import { faceNow } from './expressions';
import { writeFbx } from './fbx';
import { writeGlb, type GlbFigure } from './glb';
import { jointsOf, weightsByVertex, weightsOfPiece } from './rig';
import { pluginContext, t } from './runtime';
import { rigNow } from './skeleton';

const UNIT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** what the Animation plugin adds to the script functions (1.5.0 or newer) */
interface Sampling {
  animateSample?: (id: number) => { fps: number; frames: Record<string, number[]>[] };
}

/** the human of an instance as a figure to write into a file */
const figureOf = (api: ScriptApi, id: number): GlbFigure => {
  const instance = findInstance(api.editor.model.root, id);
  const store = instance && humanOf(instance);
  if (!instance || !store) {
    throw new Error(t('humans.errors.notHuman'));
  }
  const rig = rigNow();
  const units = faceNow();
  const { pieces, positionOf, hairJoints } = bodyPieces(
    store.values,
    store.modifiers ?? {},
    store.look ?? {},
    keepGarments(store.clothes),
    store.proxy,
    store.muscles,
    store.hair,
  );
  const joints = [...jointsOf(rig, positionOf), ...hairJoints];
  const names = joints.map((joint) => joint.name);
  const indexOf = new Map(names.map((bone, index) => [bone, index]));
  const byVertex = weightsByVertex(rig, names);
  // a human without a skeleton, or without the Animation plugin, stands still
  const motion = store.rig ? (api as ScriptApi & Sampling).animateSample?.(id) : undefined;
  const name = instance.name || instance.definition.name;
  const jointList = joints.map((joint) => ({
    name: joint.name,
    parent: joint.parent ? indexOf.get(joint.parent)! : -1,
    head: joint.head!,
  }));
  return {
    name,
    morphNames: Object.keys(ARKIT),
    pieces: pieces.map((piece) => {
      const made = api.editor.model.material(piece.material);
      // worked out once: every one of the face's 52 shapes asks for them
      const shares = piece.vertices.map((_, index) => weightsOfPiece(piece, index, byVertex, indexOf));
      const weights = (index: number) => shares[index];
      return {
        vertices: piece.vertices,
        faces: piece.faces,
        faceUvs: piece.faceUvs,
        material: {
          name: piece.material,
          color: made?.color ?? '#ffffff',
          opacity: made?.opacity ?? 1,
          roughness: made?.roughness,
          image: made?.image,
          normal: made?.maps?.normal,
          cutOut: piece.quiet && !!made?.image,
        },
        weights,
        // the face's shapes come from turning its bones: what hangs on other bones does not move
        morphs: arkitMorphs(units, jointList, piece.vertices, weights),
      };
    }),
    joints: jointList,
    motion: motion && { fps: motion.fps, frames: motion.frames.map((frame) => names.map((bone) => frame[bone] ?? UNIT)) },
  };
};

const download = (name: string, ending: string, bytes: Uint8Array<ArrayBuffer>, type: string) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type }));
  link.download = `${name.replace(/[^\p{L}\p{N}_\- ]+/gu, '_')}.${ending}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 4000);
  pluginContext().ui.toast(link.download);
  return bytes.length;
};

/** s3d.humanGlb – saves the human of instance `id` as a .glb (downloaded); returns the file's size in bytes */
export const humanGlb = (api: ScriptApi, id: number): number => {
  const figure = figureOf(api, id);
  return download(figure.name, 'glb', writeGlb(figure), 'model/gltf-binary');
};

/** s3d.humanFbx – the same as a binary .fbx; returns the file's size in bytes */
export const humanFbx = (api: ScriptApi, id: number): number => {
  const figure = figureOf(api, id);
  return download(figure.name, 'fbx', writeFbx(figure), 'application/octet-stream');
};
