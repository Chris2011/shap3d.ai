import * as THREE from 'three';
import { Model } from '../core/document';
import type { CameraState } from '../core/document';
import { imageTexturesReady } from '../core/textures';
import { buildMesh } from '../scripting/mesh';
import { sumUp, type BenchmarkResult } from './benchmarkResult';
import type { Editor } from './editor';
import { QUALITY_LEVELS, type ViewQuality } from './viewQuality';
import { Viewer } from './viewer';

/**
 * Measures how fast this computer draws each quality level: a view of its own, always 1920 × 1080 whatever the window
 * is, going round the scene. Every frame is waited for until the graphics card is done, so the screen's refresh rate
 * does not cap what is measured.
 */
export const SIZE = { width: 1920, height: 1080 };
const SWING = THREE.MathUtils.degToRad(20);

/** waits a moment, so the window stays usable between frames */
const breathe = () => new Promise<void>((resolve) => setTimeout(resolve));

/** numbers from 0 to 1, the same ones every time – every computer draws the same scene */
const dice = () => {
  let seed = 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
};

/** a picture of hairs with gaps between them */
const tuftImage = () => {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const context = canvas.getContext('2d')!;
  const random = dice();
  for (let k = 0; k < 260; k++) {
    const x = random() * 512;
    context.strokeStyle = `hsl(25 45% ${14 + random() * 26}%)`;
    context.lineWidth = 1.5 + random() * 2;
    context.beginPath();
    context.moveTo(x, 0);
    context.quadraticCurveTo(x + (random() - 0.5) * 60, 250, x + (random() - 0.5) * 90, 200 + random() * 312);
    context.stroke();
  }
  return canvas.toDataURL('image/png');
};

const triangles = (geometry: THREE.BufferGeometry) => {
  const { position, uv } = geometry.attributes;
  const index = geometry.index!.array;
  const faces: number[][] = [];
  const uvs: number[][] = [];
  for (let k = 0; k < index.length; k += 3) {
    const face = [index[k], index[k + 1], index[k + 2]];
    faces.push(face);
    uvs.push(face.flatMap((corner) => [uv.getX(corner), uv.getY(corner)]));
  }
  const verts = Array.from({ length: position.count }, (_, k) => new THREE.Vector3().fromBufferAttribute(position, k));
  return { verts, faces, uvs };
};

/** the fixed scene: twelve heads with a thick shock of hair on polished stands – about what five people with hair weigh */
export const benchmarkScene = () => {
  const model = new Model();
  Object.assign(model.settings, { shadows: true, shadowHour: 10, axes: false });
  model.settings.style.edges = false;
  model.settings.style.profiles = false;
  model.materials.push(
    { name: 'Bench skin', color: '#d9a98a', opacity: 1, roughness: 0.45, subsurface: 0.65, pores: 0.6 },
    { name: 'Bench metal', color: '#b98a4a', opacity: 1, roughness: 0.25, metalness: 1 },
    { name: 'Bench hair', color: '#ffffff', opacity: 1, roughness: 0.6, image: tuftImage(), imageAspect: 1, textureSize: 1, hair: true },
  );
  const part = (name: string, mesh: ReturnType<typeof triangles>, material: string) => {
    const definition = model.newDefinition(name, true);
    buildMesh(definition.entities, { ...mesh, materials: mesh.faces.map(() => material) }, { fit: false, yUp: false, smooth: 180 });
    return definition;
  };
  // a head: a ball pulled long, with nose and eye hollows so light and shadow have something to do
  const head = triangles(new THREE.SphereGeometry(0.12, 96, 64).rotateX(Math.PI / 2));
  for (const vertex of head.verts) {
    const { x, y, z } = vertex;
    const bump = (atX: number, atZ: number, wide: number, high: number) =>
      y < 0 ? high * Math.exp(-((x - atX) ** 2 + (z - atZ) ** 2) / wide ** 2) : 0;
    vertex.z *= 1.3;
    vertex.y -= bump(0, 0, 0.016, 0.03) - bump(0.042, 0.025, 0.018, 0.012) - bump(-0.042, 0.025, 0.018, 0.012);
  }
  const hair: ReturnType<typeof triangles> = { verts: [], faces: [], uvs: [] };
  const random = dice();
  for (let card = 0; card < 1500; card++) {
    const around = random() * Math.PI * 2;
    const up = 0.1 + random() * 0.9;
    const normal = new THREE.Vector3(Math.cos(around) * Math.sqrt(1 - up * up), Math.sin(around) * Math.sqrt(1 - up * up), up);
    // the face stays free
    if (normal.y < -0.25 && up < 0.8) {
      continue;
    }
    const side = new THREE.Vector3(-Math.sin(around), Math.cos(around), 0).multiplyScalar(0.012);
    const out = 0.121 + random() * 0.012;
    const first = hair.verts.length;
    const STEPS = 4;
    for (let k = 0; k <= STEPS; k++) {
      const point = normal
        .clone()
        .multiplyScalar(out)
        .add(new THREE.Vector3(normal.x * 0.008 * k, normal.y * 0.008 * k, -0.03 * k * (1.2 - up)));
      point.z *= 1.3;
      hair.verts.push(point.clone().sub(side), point.clone().add(side));
      if (k) {
        const [a, b, c, d] = [first + k * 2 - 2, first + k * 2 - 1, first + k * 2 + 1, first + k * 2];
        const [u, v0, v1] = [Math.floor(random() * 4) / 4, 1 - (k - 1) / STEPS, 1 - k / STEPS];
        hair.faces.push([a, b, c], [a, c, d]);
        hair.uvs.push([u, v0, u + 0.25, v0, u + 0.25, v1], [u, v0, u + 0.25, v1, u, v1]);
      }
    }
  }
  const parts = [
    part('Bench head', head, 'Bench skin'),
    part('Bench tuft', hair, 'Bench hair'),
    part('Bench stand', triangles(new THREE.TorusKnotGeometry(0.07, 0.022, 160, 20).translate(0, 0, -0.25)), 'Bench metal'),
  ];
  for (let k = 0; k < 12; k++) {
    const place = new THREE.Matrix4()
      .makeTranslation(((k % 4) - 1.5) * 0.42 + (k > 3 && k < 8 ? 0.2 : 0), Math.floor(k / 4) * 0.45, 0.35 + Math.floor(k / 4) * 0.16)
      .multiply(new THREE.Matrix4().makeRotationZ((k % 5) * 0.3 - 0.6));
    parts.forEach((definition) => model.root.addInstance(definition, place.clone(), ''));
  }
  const camera: CameraState = { position: [0.5, -2.1, 1.05], target: [0.05, 0.35, 0.5], fov: 32, ortho: false };
  return { model, camera };
};

export interface BenchmarkRun {
  /** the graphics card as the browser names it */
  card: string;
  faces: number;
  results: BenchmarkResult[];
}

/** what is drawn: the fixed scene, or the model in the editor seen as it is now */
export type BenchmarkSubject = 'scene' | 'model';

export const runBenchmark = async (
  editor: Editor,
  subject: BenchmarkSubject,
  /** which level is being measured, how far through all (0 … 1) */
  onProgress: (quality: ViewQuality, share: number) => void,
  stopped: () => boolean,
): Promise<BenchmarkRun | null> => {
  const { model, camera } = subject === 'scene' ? benchmarkScene() : { model: editor.model, camera: editor.viewer.rig.getState() };
  const viewer = new Viewer(document.createElement('canvas'), document.createElement('canvas'), true);
  const small = document.createElement('canvas');
  small.width = 640;
  small.height = 360;
  try {
    viewer.model = model;
    if (subject === 'model') {
      viewer.showLike(editor.viewer);
    }
    viewer.resize(SIZE.width, SIZE.height);
    const gl = viewer.renderer.getContext();
    const names = gl.getExtension('WEBGL_debug_renderer_info');
    const card = String(gl.getParameter(names ? names.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    const pixel = new Uint8Array(4);
    const from = new THREE.Vector3(...camera.position);
    const target = new THREE.Vector3(...camera.target);
    /** one frame from an angle beside the camera – reading a pixel back waits until it is really drawn */
    const draw = (angle: number) => {
      const position = from
        .clone()
        .sub(target)
        .applyAxisAngle(new THREE.Vector3(0, 0, 1), angle)
        .add(target);
      viewer.rig.applyState({ ...camera, position: position.toArray() }, false);
      const started = performance.now();
      viewer.render();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return performance.now() - started;
    };
    const results: BenchmarkResult[] = [];
    let faces = 0;
    for (const [step, quality] of QUALITY_LEVELS.entries()) {
      onProgress(quality, step / QUALITY_LEVELS.length);
      await breathe();
      viewer.setQuality(quality);
      viewer.rebuild({ activePath: [], selection: new Map(), hover: null });
      await imageTexturesReady();
      // shaders are compiled and pictures sent to the card with the first frames – not counted
      for (let k = 0; k < 3; k++) {
        draw(0);
        await breathe();
      }
      small.getContext('2d')!.drawImage(viewer.canvas, 0, 0, small.width, small.height);
      const image = small.toDataURL('image/jpeg', 0.9);
      faces = Math.round(
        viewer.pickMeshes.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count) / 3, 0),
      );
      const times: number[] = [];
      const started = performance.now();
      // a second and a half, at least eight frames – on a slow computer no longer than four seconds
      for (let passed = 0; (passed < 1500 || times.length < 8) && passed < 4000; passed = performance.now() - started) {
        if (stopped()) {
          return null;
        }
        times.push(draw(Math.sin(passed / 500) * SWING));
        onProgress(quality, (step + Math.min(1, passed / 1500)) / QUALITY_LEVELS.length);
        await breathe();
      }
      results.push({ quality, ...sumUp(times), image });
    }
    return { card, faces, results };
  } finally {
    viewer.dispose();
  }
};
