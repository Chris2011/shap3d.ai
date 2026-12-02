import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
// the model: Ted from the front, head to belt (8,600 triangles, its picture embedded)
import TED_MODEL_URL from './ted.fbx?url';

/**
 * Ted's model is one mesh with its face painted on – no eyes, mouth or arms of their own. So it gets a skeleton:
 * - body, and shoulders that can shrug;
 * - the head with its joint at the neck, the whole head rigid above the chin;
 * - a jaw, so the lower lip can part from the upper one, and brows that can rise;
 * and two eyelids in skin colour over the painted eyes, which close to blink.
 *
 * Measured in the frame where his face looks along +z (the file has him looking along +x): eyes, brows, lips and chin by
 * casting rays at the rendered face.
 */

/** the head's turn at rest – the model faces straight ahead */
export const HEAD_REST = 0;

/** the neck bends from the top of the collar (y ≈ -0.07) to the bottom of the chin (y ≈ -0.016) */
const NECK = new THREE.Vector3(0.012, -0.045, 0.02);
const NECK_FROM = -0.07;
const NECK_TO = -0.018;
/** the jaw turns below the ears; it carries the face below the mouth line (between the lips: upper 0.069, lower 0.051) */
const JAW = new THREE.Vector3(0.012, 0.12, 0.02);
const MOUTH_LINE = 0.061;
/** the front of the face – the jaw and the brows only move what lies this far forward */
const FACE_FRONT = [0.13, 0.17] as const;
/** the brows: the forehead just above the eyes */
const BROWS = new THREE.Vector3(0.012, 0.22, 0.2);
const BROWS_FROM = 0.2;
const BROWS_TO = 0.25;
/** the painted eyes: their middles (on the face's surface) and how big they are */
const EYES = [new THREE.Vector3(-0.049, 0.191, 0.21), new THREE.Vector3(0.07, 0.191, 0.211)];
const EYE_SIZE = { width: 0.04, height: 0.022 };
const LID_COLOUR = '#a8785e';
/** the body's middle and the shoulder line (x, z) – the shoulders are what lies far out along it, below the collar */
const BODY_MIDDLE = new THREE.Vector2(0.015, 0.02);
const SHOULDER_LINE = new THREE.Vector2(1, 0);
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

const rig = (source: THREE.Mesh) => {
  source.updateWorldMatrix(true, false);
  const geometry = source.geometry.clone().applyMatrix4(source.matrixWorld);
  geometry.rotateY(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const skinIndex = new Uint16Array(position.count * 4);
  const skinWeight = new Float32Array(position.count * 4);
  const flat = new THREE.Vector2();
  for (let vertex = 0; vertex < position.count; vertex++) {
    const x = position.getX(vertex),
      y = position.getY(vertex),
      front = position.getZ(vertex);
    const head = THREE.MathUtils.smoothstep(y, NECK_FROM, NECK_TO);
    const faceFront = THREE.MathUtils.smoothstep(front, ...FACE_FRONT);
    const jaw = head * (1 - THREE.MathUtils.smoothstep(y, MOUTH_LINE - 0.005, MOUTH_LINE + 0.003)) * faceFront;
    const brows =
      head *
      faceFront *
      THREE.MathUtils.smoothstep(y, BROWS_FROM, BROWS_FROM + 0.012) *
      (1 - THREE.MathUtils.smoothstep(y, BROWS_TO - 0.02, BROWS_TO));
    // the shoulders: far out along the shoulder line, below the collar
    const along = Math.abs(flat.set(x, front).sub(BODY_MIDDLE).dot(SHOULDER_LINE));
    const shoulders =
      (1 - head) *
      THREE.MathUtils.smoothstep(along, 0.12, 0.22) *
      THREE.MathUtils.smoothstep(y, -0.32, -0.2) *
      (1 - THREE.MathUtils.smoothstep(y, -0.1, -0.06));
    // four bones at most per corner: jaw and shoulders never meet
    skinIndex.set([0, 1, jaw > 0 ? 2 : 4, 3], vertex * 4);
    skinWeight.set([1 - head - shoulders, head - jaw - brows, jaw > 0 ? jaw : shoulders, brows], vertex * 4);
  }
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));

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
  const head = bone('head', NECK, body);
  const jaw = bone('jaw', JAW, head);
  const brows = bone('brows', BROWS, head);
  const shoulders = bone('shoulders', new THREE.Vector3(BODY_MIDDLE.x, -0.15, BODY_MIDDLE.y), body);
  // the lids: shown only while he blinks – they hang from the head
  const lidMaterial = new THREE.MeshStandardMaterial({ color: LID_COLOUR, roughness: 0.75 });
  EYES.forEach((eye, index) => {
    const lid = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), lidMaterial);
    lid.name = `lid${index}`;
    lid.scale.set(EYE_SIZE.width, EYE_SIZE.height, 1);
    lid.position
      .copy(eye)
      .sub(NECK)
      .add(new THREE.Vector3(0, 0, 0.005));
    lid.visible = false;
    head.add(lid);
  });
  // lit like the rest of the app's figures (the file brings a Phong material)
  const map = ((Array.isArray(source.material) ? source.material[0] : source.material) as THREE.MeshPhongMaterial).map;
  smaller(map);
  const material = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(body);
  mesh.bind(new THREE.Skeleton([body, head, jaw, brows, shoulders]));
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
  const head = part<THREE.Bone>('head');
  head.rotation.y = HEAD_REST;
  return {
    model,
    body: part<THREE.Bone>('body'),
    head,
    jaw: part<THREE.Bone>('jaw'),
    brows: part<THREE.Bone>('brows'),
    shoulders: part<THREE.Bone>('shoulders'),
    lids: [part<THREE.Mesh>('lid0'), part<THREE.Mesh>('lid1')],
  };
};
