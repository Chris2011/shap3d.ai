<template>
  <canvas
    v-if="use3d"
    v-show="ready"
    ref="canvas"
    class="block"
    :style="{ width: `${width}px`, height: `${height}px` }"
    aria-hidden="true"
  />
  <!-- the drawing: chosen instead of 3D, while he loads, and without WebGL -->
  <slot v-if="!ready" />
</template>

<script setup lang="ts">
import * as THREE from 'three';
import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { HEAD_REST, loadTedModel } from './tedModel';

/**
 * Ted in 3D: his model in a small view of its own, facing you. He breathes and sways, blinks, looks around and nods to
 * himself; he moves his lips and brows while he talks (`talking`), turns and tilts his head while he looks something
 * up (`thinking`), nods when he has something new (`alert`), shakes his head at a problem (`shake`) and shrugs with
 * raised brows when he does not know (`puzzled`).
 * With reduced motion he stands still. Drawn at most 30 times a second; `use3d` off shows the drawing (the slot) and
 * takes no graphics at all. `framing`: all of him (the corner) or down to the chest (his bubble).
 */
const props = withDefaults(
  defineProps<{
    use3d?: boolean;
    thinking?: boolean;
    alert?: boolean;
    shake?: boolean;
    puzzled?: boolean;
    talking?: boolean;
    width?: number;
    height?: number;
    framing?: 'full' | 'bust';
  }>(),
  { use3d: true, thinking: false, alert: false, shake: false, puzzled: false, talking: false, width: 120, height: 220, framing: 'full' },
);

const canvas = ref<HTMLCanvasElement>();
const ready = ref(false);

let renderer: THREE.WebGLRenderer | null = null;
let environment: THREE.Texture | null = null;
let frame = 0;
let stopped = false;
let lastDrawn = 0;
let parts: Awaited<ReturnType<typeof loadTedModel>> | null = null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, props.width / props.height, 0.05, 10);
/** straight from the front, close: chest up (the corner) or head and shoulders (his bubble) – set once he is loaded */
const frame3d = (model: THREE.Object3D, head: THREE.Object3D) => {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  // the head bone sits at the neck; the face is above it
  const face = head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.17, 0));
  if (props.framing === 'full') {
    // from the chest to the top of his hair
    const bottom = box.min.y + 0.15,
      top = box.max.y + 0.02;
    const middle = (bottom + top) / 2;
    const distance = (top - bottom) / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.set(face.x, middle, distance + box.max.z);
    camera.lookAt(face.x, middle, 0);
  } else {
    camera.position.set(face.x, face.y - 0.08, 1.9);
    camera.lookAt(face.x, face.y - 0.08, 0);
  }
};
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(-1, 1.5, 2);
const rim = new THREE.DirectionalLight(0xbcd0ff, 1.2);
rim.position.set(1.5, 1, -1.5);
scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x50555e, 0.6));

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** when each gesture started (seconds), -1 when it is not running */
const since = { thinking: -1, alert: -1, shake: -1, puzzled: -1 };
let nextBlink = 2;

/** 0 → 1 → 0 over `length` seconds from `start`; -1 when not running */
const pulse = (start: number, seconds: number, length: number) => {
  const progress = (seconds - start) / length;
  return start < 0 || progress >= 1 ? -1 : Math.sin(progress * Math.PI);
};

const pose = (seconds: number) => {
  const { body, head, jaw, brows, shoulders, lids } = parts!;
  // breathing and a sway of the whole body
  body.rotation.set(0, Math.sin(seconds * 0.8) * 0.08, Math.sin(seconds * 0.55) * 0.02);
  body.scale.set(1 + Math.sin(seconds * 1.8) * 0.006, 1 + Math.sin(seconds * 1.8) * 0.012, 1);
  // the head looks around – quick turns to a side and back – and nods to itself now and then
  const look = Math.sin(seconds * 0.9) * Math.max(0, Math.sin(seconds * 0.35)) ** 0.5;
  const muse = Math.max(0, Math.sin(seconds * 1.7)) ** 6 * Math.max(0, Math.sin(seconds * 0.23));
  head.rotation.set(Math.sin(seconds * 0.9) * 0.05 + muse * 0.14, HEAD_REST + look * 0.4, Math.sin(seconds * 1.1) * 0.05);
  brows.position.y = brows.userData.restY;
  shoulders.position.y = shoulders.userData.restY;

  const thinking = pulse(since.thinking, seconds, 0.6);
  if (thinking >= 0) {
    head.rotation.y += thinking * 0.4;
    head.rotation.z += thinking * 0.14;
    head.rotation.x -= thinking * 0.12;
    brows.position.y += thinking * 0.004;
  }
  // two quick nods
  if (pulse(since.alert, seconds, 0.7) >= 0) {
    head.rotation.x += Math.abs(Math.sin(((seconds - since.alert) / 0.7) * Math.PI * 2)) * 0.25;
  }
  // three shakes, dying away
  const shake = pulse(since.shake, seconds, 0.9);
  if (shake >= 0) {
    head.rotation.y += Math.sin(((seconds - since.shake) / 0.9) * Math.PI * 6) * 0.35 * shake;
  }
  // "no idea": a shrug, the brows up, the head tilted
  const puzzled = pulse(since.puzzled, seconds, 1.4);
  if (puzzled >= 0) {
    shoulders.position.y += puzzled * 0.022;
    brows.position.y += puzzled * 0.006;
    head.rotation.z -= puzzled * 0.18;
  }

  // lips and brows while he talks: syllables, now and then a raised brow
  if (props.talking) {
    jaw.rotation.x = (0.5 + 0.5 * Math.sin(seconds * 17)) * (0.6 + 0.4 * Math.sin(seconds * 5.3)) * 0.075;
    brows.position.y += Math.max(0, Math.sin(seconds * 2.3)) ** 3 * 0.004;
    head.rotation.x += Math.sin(seconds * 3.1) * 0.04;
  } else {
    jaw.rotation.x = 0;
  }

  // a blink every 1.5–4.5 seconds, about 0.12 s long
  if (seconds > nextBlink + 0.12) {
    nextBlink = seconds + 1.5 + (((Math.sin(seconds * 12.9898) * 43758.5453) % 1) + 1) * 1.5;
  }
  const closed = seconds >= nextBlink && seconds <= nextBlink + 0.12;
  for (const lid of lids) {
    lid.visible = closed;
  }
};

const draw = (time: number) => {
  if (stopped || !renderer) {
    return;
  }
  if (!still) {
    frame = requestAnimationFrame(draw);
    // 30 frames a second are plenty for a figure in a corner
    if (time - lastDrawn < 32) {
      return;
    }
    lastDrawn = time;
    pose(time / 1000);
  }
  renderer.render(scene, camera);
};

for (const gesture of ['thinking', 'alert', 'shake', 'puzzled'] as const) {
  watch(
    () => props[gesture],
    (on) => {
      if (on) {
        since[gesture] = performance.now() / 1000;
      }
    },
  );
}

onMounted(async () => {
  if (!props.use3d) {
    return;
  }
  try {
    renderer = new THREE.WebGLRenderer({ canvas: canvas.value, alpha: true, antialias: true });
  } catch {
    return;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(props.width, props.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const { RoomEnvironment } = await import('three/examples/jsm/environments/RoomEnvironment.js');
  const generator = new THREE.PMREMGenerator(renderer);
  environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
  generator.dispose();
  scene.environment = environment;
  scene.environmentIntensity = 0.7;
  try {
    parts = await loadTedModel();
    scene.add(parts.model);
    parts.brows.userData.restY = parts.brows.position.y;
    parts.shoulders.userData.restY = parts.shoulders.position.y;
    frame3d(parts.model, parts.head);
  } catch (error) {
    console.warn('Ted: model not loaded', error); // i18n-ignore – developer message
    return;
  }
  if (stopped) {
    return;
  }
  ready.value = true;
  frame = requestAnimationFrame(draw);
});

onBeforeUnmount(() => {
  stopped = true;
  cancelAnimationFrame(frame);
  environment?.dispose();
  renderer?.dispose();
  renderer = null;
});
</script>
