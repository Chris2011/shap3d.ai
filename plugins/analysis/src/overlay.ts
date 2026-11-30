// The analysis views laid over every visible face: draft against a pull direction (for moulds and 3D printing),
// zebra stripes (reflections that show how smoothly faces join) and the bend at each corner. Rebuilt when the model or
// a setting changes, drawn after the model on top of its faces.
import { reactive } from 'vue';
import type { Editor } from '../../../src/engine/editor';
import type { Entities } from '../../../src/core/model';
import type { WebGLRenderer, Scene, Camera, Mesh, Matrix4 as Matrix } from 'three';
import { cornerShading, draftAngle, draftColour, ramp, type AnalysisFace, type Vec } from './analysisMath';
import { THREE } from './runtime';

export type AnalysisMode = 'off' | 'draft' | 'zebra' | 'bend';
export type Axis = 'x' | 'y' | 'z';

interface AnalysisSettings {
  mode: AnalysisMode;
  /** least draft (degrees) */
  least: number;
  pull: Axis;
  stripes: number;
  /** faces meeting at less than this (degrees) are shaded as one curved surface */
  crease: number;
}
let shared: AnalysisSettings | null = null;
/** the view and its settings – made on first use, since at import the plugin does not have the app's Vue yet */
export const useAnalysisState = () =>
  (shared ??= reactive<AnalysisSettings>({ mode: 'off', least: 1, pull: 'z', stripes: 8, crease: 30 }) as AnalysisSettings);

/** a bend of this many degrees and more is shown red (below the crease, where faces still count as one surface) */
export const BEND_FULL = 15;
const AXES: Record<Axis, Vec> = { x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** every visible face of the model as triangles in model coordinates, with its normal */
const visibleFaces = (editor: Editor) => {
  const model = editor.model;
  const hiddenTags = new Set(model.tags.filter((tag) => !tag.visible).map((tag) => tag.name));
  const faces: AnalysisFace[] = [];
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
      faces.push({ corners, normal });
    }
    for (const instance of entities.instances.values()) {
      if (!instance.hidden && !(instance.tag && hiddenTags.has(instance.tag)) && !instance.procedureRole) {
        walk(instance.definition.entities, matrix.clone().multiply(instance.matrix));
      }
    }
  };
  walk(model.root, new THREE.Matrix4());
  return faces;
};

/** stripes from what a face reflects: smooth joins keep them flowing, kinks break them */
const zebraMaterial = (stripes: number) =>
  new THREE.ShaderMaterial({
    uniforms: { stripes: { value: stripes } },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vNormal = normal;
        vWorld = position;
        gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float stripes;
      varying vec3 vNormal;
      varying vec3 vWorld;
      void main() {
        vec3 normal = normalize(vNormal) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 reflected = reflect(normalize(vWorld - cameraPosition), normal);
        float stripe = step(0.5, fract(reflected.z * stripes));
        gl_FragColor = vec4(vec3(0.08 + 0.84 * stripe), 1.0);
      }`,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -4,
  });

let overlay: { scene: Scene; mesh: Mesh } | null = null;

const clear = () => {
  if (overlay) {
    overlay.mesh.geometry.dispose();
    (overlay.mesh.material as InstanceType<typeof THREE.Material>).dispose();
  }
  overlay = null;
};

/** builds the overlay for the current view and settings (none when off) – after a change to the model or a setting */
export const rebuild = (editor: Editor) => {
  clear();
  const state = useAnalysisState();
  if (state.mode === 'off') {
    editor.redraw();
    return;
  }
  // taken from the model itself, not from the view's meshes – a script's fresh geometry counts at once
  const faces = visibleFaces(editor);
  const { normals, bends } = cornerShading(faces, state.crease);
  const positions = new Float32Array(faces.flatMap((face) => face.corners));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(normals), 3));
  let material: InstanceType<typeof THREE.Material>;
  if (state.mode === 'zebra') {
    material = zebraMaterial(state.stripes);
  } else {
    const colours: number[] = [];
    let corner = 0;
    for (const { corners, normal } of faces) {
      const draft = draftColour(draftAngle(normal, AXES[state.pull]), state.least);
      for (let index = 0; index < corners.length; index += 3, corner++) {
        colours.push(...(state.mode === 'draft' ? draft : ramp(bends[corner] / BEND_FULL)));
      }
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colours), 3));
    material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    });
  }
  const scene = new THREE.Scene();
  const mesh = new THREE.Mesh(geometry, material);
  scene.add(mesh);
  overlay = { scene, mesh };
  editor.redraw();
};

/** the render pass: the analysis over the view */
export const drawOverlay = (renderer: WebGLRenderer, _scene: Scene, camera: Camera) => {
  if (!overlay) {
    return;
  }
  const autoClear = renderer.autoClear;
  renderer.autoClear = false;
  renderer.render(overlay.scene, camera);
  renderer.autoClear = autoClear;
};
