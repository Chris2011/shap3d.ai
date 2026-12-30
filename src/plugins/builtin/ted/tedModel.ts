import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
// the model: Ted from the front, head to belt (8,600 triangles, its picture embedded)
import { hatSwing, tuckHair, winterHat } from './tedHat';
import { addMouthShapes, isLowerLip, jawShare, mouthInside } from './tedMouth';
import TED_MODEL_URL from './ted.fbx?url';

/**
 * Ted's model is one mesh with its face painted on – no eyes or arms of their own. So it gets a skeleton:
 * - the body, which stays still;
 * - two joints in the neck – one low, above the collar, and the head's own below the chin – so the neck bends softly
 *   and the whole head stays rigid;
 * - a jaw, so the mouth opens (the mouth itself: tedMouth.ts), and brows that can rise;
 * and two eyelids in skin colour over the painted eyes, which close to blink.
 *
 * Measured in the frame where his face looks along +z (the file has him looking along +x): eyes, brows, lips and chin by
 * casting rays at the rendered face.
 */

/** the neck from the top of the collar (y ≈ -0.07) to the bottom of the chin (y ≈ -0.016): its lower joint, the head's */
const NECK = new THREE.Vector3(0.012, -0.075, 0.0);
const HEAD = new THREE.Vector3(0.012, -0.03, 0.02);
const NECK_FROM = -0.09;
const NECK_MIDDLE = -0.05;
const NECK_TO = -0.018;
/** the jaw hinges far back below the ears, so it swings the chin down; it carries the face below the lips' parting */
const JAW = new THREE.Vector3(0.012, 0.1, -0.05);
/** the front of the face – the jaw and the brows only move what lies this far forward */
const FACE_FRONT = [0.1, 0.15] as const;
/** the brows: the forehead just above the eyes */
const BROWS = new THREE.Vector3(0.012, 0.22, 0.2);
const BROWS_FROM = 0.2;
const BROWS_TO = 0.25;
/** the painted eyes: their middles (on the face's surface) and how big they are */
const EYES = [new THREE.Vector3(-0.049, 0.191, 0.21), new THREE.Vector3(0.07, 0.191, 0.211)];
const EYE_SIZE = { width: 0.04, height: 0.022 };
const LID_COLOUR = '#a8785e';
/** the picture is drawn this big at most – the file has 4096 px, far more than a figure in a corner needs */
const TEXTURE_SIZE = 1024;

const smaller = (texture: THREE.Texture | null) => {
  const image = texture?.image as HTMLImageElement | HTMLCanvasElement | undefined;
  if (!texture || !image) {
    return;
  }
  // the loader hands the picture over before it has finished loading
  if (image instanceof HTMLImageElement && !image.complete) {
    image.addEventListener('load', () => smaller(texture), { once: true });
    return;
  }
  if (image.width <= TEXTURE_SIZE) {
    return;
  }
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = TEXTURE_SIZE;
  canvas.getContext('2d')!.drawImage(image, 0, 0, TEXTURE_SIZE, TEXTURE_SIZE);
  texture.image = canvas;
  texture.needsUpdate = true;
};

/** where his winter hat sits: its cuff just above the brows – measured from the mesh */
const HAT_RIM = new THREE.Vector3(0.006, 0.292, 0.028);

const rig = (source: THREE.Mesh) => {
  source.updateWorldMatrix(true, false);
  const geometry = source.geometry.clone().applyMatrix4(source.matrixWorld);
  geometry.rotateY(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  /** whether the triangle of a corner goes with the lower lip – where the lips meet, both have a corner */
  const lower = (vertex: number) => {
    const first = vertex - (vertex % 3);
    const middle = (axis: 0 | 1) => [0, 1, 2].reduce((sum, k) => sum + position.getComponent(first + k, axis) / 3, 0);
    return isLowerLip(middle(0), middle(1));
  };
  const faceShare = new Float32Array(position.count);
  const skinIndex = new Uint16Array(position.count * 4);
  const skinWeight = new Float32Array(position.count * 4);
  for (let vertex = 0; vertex < position.count; vertex++) {
    const y = position.getY(vertex),
      front = position.getZ(vertex);
    // what follows the lower neck joint, and of that what follows the head
    const neck = THREE.MathUtils.smoothstep(y, NECK_FROM, NECK_MIDDLE);
    const head = THREE.MathUtils.smoothstep(y, NECK_MIDDLE, NECK_TO);
    const faceFront = THREE.MathUtils.smoothstep(front, ...FACE_FRONT);
    const jaw = head * faceFront * jawShare(position.getX(vertex), y, lower(vertex));
    faceShare[vertex] = head * faceFront;
    const brows =
      head *
      faceFront *
      THREE.MathUtils.smoothstep(y, BROWS_FROM, BROWS_FROM + 0.012) *
      (1 - THREE.MathUtils.smoothstep(y, BROWS_TO - 0.02, BROWS_TO));
    // four bones at most per corner: jaw and brows never meet
    skinIndex.set([0, 1, 2, jaw > 0 ? 3 : 4], vertex * 4);
    skinWeight.set([1 - neck, neck - head, head - jaw - brows, jaw > 0 ? jaw : brows], vertex * 4);
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  addMouthShapes(geometry, (vertex) => faceShare[vertex], lower);

  const bone = (name: string, at: THREE.Vector3, parent?: THREE.Bone) => {
    const made = new THREE.Bone();
    made.name = name;
    made.position.copy(at);
    if (parent) {
      made.position.sub(parent.userData.at as THREE.Vector3);
      parent.add(made);
    }
    made.userData.at = at;
    return made;
  };
  const body = bone('body', new THREE.Vector3());
  const neck = bone('neck', NECK, body);
  const head = bone('head', HEAD, neck);
  const jaw = bone('jaw', JAW, head);
  const brows = bone('brows', BROWS, head);
  // the lids: shown only while he blinks – they hang from the head
  const lidMaterial = new THREE.MeshStandardMaterial({ color: LID_COLOUR, roughness: 0.75 });
  EYES.forEach((eye, index) => {
    const lid = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), lidMaterial);
    lid.name = `lid${index}`;
    lid.scale.set(EYE_SIZE.width, EYE_SIZE.height, 1);
    lid.position
      .copy(eye)
      .sub(HEAD)
      .add(new THREE.Vector3(0, 0, 0.005));
    lid.visible = false;
    head.add(lid);
  });
  const inside = mouthInside();
  inside.head.forEach((piece) => piece.position.sub(HEAD));
  inside.jaw.forEach((piece) => piece.position.sub(JAW));
  head.add(...inside.head);
  jaw.add(...inside.jaw);
  const hat = winterHat();
  hat.position.copy(HAT_RIM).sub(HEAD);
  head.add(hat);
  // lit like the rest of the app's figures (the file brings a Phong material)
  const map = ((Array.isArray(source.material) ? source.material[0] : source.material) as THREE.MeshPhongMaterial).map;
  smaller(map);
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(body);
  mesh.bind(new THREE.Skeleton([body, neck, head, jaw, brows]));
  return mesh;
};

/** the file, loaded and rigged once – every view of Ted takes a copy that shares its mesh and textures */
let loading: Promise<THREE.SkinnedMesh> | null = null;

/** Ted facing the camera (+z): from y = -0.5 (his belly) up to his hair at y = 0.5, with bones and eyelids */
export const loadTedModel = async () => {
  loading ??= new FBXLoader().loadAsync(TED_MODEL_URL).then((group) => {
    group.updateMatrixWorld(true);
    let mesh: THREE.Mesh | undefined;
    group.traverse((object) => (mesh ??= (object as THREE.Mesh).isMesh ? (object as THREE.Mesh) : undefined));
    if (!mesh) {
      throw new Error('Ted: no mesh in the model'); // i18n-ignore – developer message
    }
    return rig(mesh);
  });
  loading.catch(() => (loading = null));
  const model = cloneSkinned(await loading) as THREE.SkinnedMesh;
  const part = <T extends THREE.Object3D>(name: string) => model.getObjectByName(name) as T;
  return {
    model,
    neck: part<THREE.Bone>('neck'),
    head: part<THREE.Bone>('head'),
    jaw: part<THREE.Bone>('jaw'),
    brows: part<THREE.Bone>('brows'),
    lids: [part<THREE.Mesh>('lid0'), part<THREE.Mesh>('lid1')],
    tongue: part<THREE.Mesh>('tongue'),
    hat: part<THREE.Group>('hat'),
    /** puts the hat on: his hair goes flat below it, and its tip swings from now on */
    wearHat: () => {
      tuckHair(model.geometry, HAT_RIM);
      part('hat').visible = true;
      return hatSwing(part('hat'));
    },
  };
};
