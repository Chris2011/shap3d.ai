// The sun hours study: every visible face, split into small triangles, gets at each corner the hours of a day the sun
// shines on it – facing the sun and not shaded by anything else – shown as colours laid over the faces until the model
// changes. Done in steps, so the app keeps responding.
import type { Editor } from '../../../src/engine/editor';
import type { Entities } from '../../../src/core/model';
import type { WebGLRenderer, Scene, Camera, Mesh, Matrix4 as Matrix } from 'three';
import { dayHours, daylight, subdivide, sunColour, sunDirection, type Vec } from './sunMath';
import { reactive } from 'vue';
import { THREE } from './runtime';

/** hours between two looks at the sun */
const STEP = 0.25;
/** points looked at between two breaks */
const CHUNK = 1500;

export interface StudyResult {
  /** hours of sun the day can give at most */
  possible: number;
  /** the most hours a point got */
  most: number;
  points: number;
  /** the month the study looked at */
  month: number;
}

/**
 * A short fingerprint of what the sun hours depend on: the geometry, which tags show, where the model stands – not the
 * camera or the shadows' day, so looking around keeps the colours.
 */
const studySignature = (editor: Editor) => {
  const json = editor.model.toJSON();
  const { latitude, north } = editor.model.settings;
  const text = JSON.stringify([json.root, json.definitions, editor.model.tags.map((tag) => tag.visible), latitude, north]);
  let hash = 0;
  for (let index = 0; index < text.length; index++) {
    hash = (hash * 31 + text.charCodeAt(index)) | 0;
  }
  return `${text.length}:${hash}`;
};
let studiedSignature = '';

/** every visible face of the model as triangles in model coordinates, with the face's normal for each */
const visibleTriangles = (editor: Editor) => {
  const model = editor.model;
  const hiddenTags = new Set(model.tags.filter((tag) => !tag.visible).map((tag) => tag.name));
  const triangles: { corners: number[]; normal: Vec }[] = [];
  const walk = (entities: Entities, matrix: Matrix) => {
    const turn = new THREE.Matrix3().getNormalMatrix(matrix);
    for (const face of entities.faces.values()) {
      if (face.hidden || (face.tag && hiddenTags.has(face.tag))) {
        continue;
      }
      const normal = entities.faceNormal(face).applyMatrix3(turn).normalize().toArray() as Vec;
      const points = [...face.outer, ...face.holes.flat()].map((id) => entities.positionOf(id).clone().applyMatrix4(matrix));
      const corners: number[] = [];
      for (const index of entities.faceTriangles(face)) {
        corners.push(points[index].x, points[index].y, points[index].z);
      }
      triangles.push({ corners, normal });
    }
    for (const instance of entities.instances.values()) {
      if (!instance.hidden && !(instance.tag && hiddenTags.has(instance.tag)) && !instance.procedureRole) {
        walk(instance.definition.entities, matrix.clone().multiply(instance.matrix));
      }
    }
  };
  walk(model.root, new THREE.Matrix4());
  return triangles;
};

/**
 * Runs the study for a month's day, a step at a time (each yield: the share done, 0 … 1). The colours end up in the
 * overlay; the generator's return value says how much sun there was.
 */
export function* runStudy(editor: Editor, month: number): Generator<number, StudyResult> {
  const { latitude, north } = editor.model.settings;
  const suns = dayHours(STEP)
    .map((hour) => sunDirection(hour, month, latitude, north))
    .filter((sun): sun is Vec => !!sun)
    .map((sun) => new THREE.Vector3(...sun));
  const possible = daylight(month, latitude, STEP);

  // fine points: a side at most a sixtieth of the model's size
  const size = editor.model.bounds().getSize(new THREE.Vector3()).length() || 1;
  const positions: number[] = [];
  const normals: number[] = [];
  for (const { corners, normal } of visibleTriangles(editor)) {
    const fine = subdivide(corners, size / 60, 20000);
    // one by one: spreading a long list into push() overflows the call stack
    for (let index = 0; index < fine.length; index += 3) {
      positions.push(fine[index], fine[index + 1], fine[index + 2]);
      normals.push(normal[0], normal[1], normal[2]);
    }
  }

  // a point is shaded when a ray from it towards the sun hits a face; one pick first builds the viewer's search trees
  // for big meshes, which makes those rays quick. frame() first brings changes not yet drawn (a script that just built
  // the model; its undo step has not marked the view as out of date yet) into the view's meshes
  editor.invalidate();
  editor.frame();
  editor.viewer.pickFace(0, 0);
  const meshes = editor.viewer.pickMeshes.filter((mesh) => mesh.visible && mesh.parent?.visible !== false);
  const raycaster = new THREE.Raycaster();
  (raycaster as { firstHitOnly?: boolean }).firstHitOnly = true;
  const lift = size * 1e-4;
  const [point, normal, origin] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  // corners shared by triangles of one face are looked at once
  const known = new Map<string, number>();
  const hours = new Float32Array(positions.length / 3);
  let most = 0;
  for (let corner = 0; corner < hours.length; corner++) {
    point.fromArray(positions, corner * 3);
    normal.fromArray(normals, corner * 3);
    const key = `${point.x.toFixed(4)},${point.y.toFixed(4)},${point.z.toFixed(4)},${normal.x.toFixed(2)},${normal.y.toFixed(2)},${normal.z.toFixed(2)}`;
    let sum = known.get(key);
    if (sum === undefined) {
      sum = 0;
      for (const sun of suns) {
        // the side facing the sun counts, whichever it is (a ground face drawn on the ground faces down); a closed
        // body's inside sees the sun only through its own faces, so the ray from there is blocked
        const facing = Math.sign(normal.dot(sun));
        if (!facing) {
          continue;
        }
        origin
          .copy(point)
          .addScaledVector(normal, lift * facing)
          .addScaledVector(sun, lift);
        raycaster.set(origin, sun);
        if (!raycaster.intersectObjects(meshes, false).length) {
          sum += STEP;
        }
      }
      known.set(key, sum);
    }
    hours[corner] = sum;
    most = Math.max(most, sum);
    if (corner % CHUNK === CHUNK - 1) {
      yield corner / hours.length;
    }
  }

  const colours = new Float32Array(positions.length);
  hours.forEach((value, corner) => colours.set(sunColour(possible ? value / possible : 0), corner * 3));
  showResult(new Float32Array(positions), colours);
  studiedSignature = studySignature(editor);
  return { possible, most, points: known.size, month };
}

/** what the panel shows – made on first use, since at import the plugin does not have the app's Vue yet */
let shared: { result: StudyResult | null; stale: boolean; busy: number | null } | null = null;
export const useStudyState = () => (shared ??= reactive({ result: null, stale: false, busy: null }));

/** after an undo step: if what the sun hours depend on changed, the colours would be wrong – they go, and the panel says so */
export const modelChanged = (editor: Editor, newModel: boolean) => {
  const state = useStudyState();
  if (state.result && !newModel && studySignature(editor) === studiedSignature) {
    return;
  }
  if (state.result) {
    clearResult();
    editor.invalidate();
    Object.assign(state, { result: null, stale: !newModel });
  } else if (newModel) {
    state.stale = false;
  }
};

/** the study's colours over the faces – drawn after the model, on top of its faces */
let overlay: { scene: Scene; mesh: Mesh } | null = null;
let shown = false;

const showResult = (positions: Float32Array, colours: Float32Array) => {
  clearResult();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const material = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    // pulled a little towards the camera, so it wins against the face it lies on
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
    depthWrite: false,
  });
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
  overlay = { scene, mesh };
  shown = true;
};

export const clearResult = () => {
  if (overlay) {
    overlay.mesh.geometry.dispose();
    (overlay.mesh.material as InstanceType<typeof THREE.Material>).dispose();
  }
  overlay = null;
  shown = false;
};

/** the render pass: the colours over the view */
export const drawResult = (renderer: WebGLRenderer, _scene: Scene, camera: Camera) => {
  if (!overlay || !shown) {
    return;
  }
  const autoClear = renderer.autoClear;
  renderer.autoClear = false;
  renderer.render(overlay.scene, camera);
  renderer.autoClear = autoClear;
};

/** runs the whole study at once – for scripts */
export const studyNow = (editor: Editor, month: number) => {
  const steps = runStudy(editor, month);
  for (;;) {
    const next = steps.next();
    if (next.done) {
      editor.invalidate();
      Object.assign(useStudyState(), { result: next.value, stale: false });
      return next.value;
    }
  }
};

/** runs the study with breaks, the share done in the panel's state */
export const studyInSteps = async (editor: Editor, month: number) => {
  const state = useStudyState();
  const steps = runStudy(editor, month);
  state.busy = 0;
  try {
    for (;;) {
      const next = steps.next();
      if (next.done) {
        editor.invalidate();
        Object.assign(state, { result: next.value, stale: false });
        return next.value;
      }
      state.busy = next.value;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  } finally {
    state.busy = null;
  }
};
