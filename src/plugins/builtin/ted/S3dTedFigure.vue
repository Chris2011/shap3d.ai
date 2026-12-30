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
import { mouthAt, secondsOf, soundsOf, type Sound } from './speech';
import { FRAMES_PER_SECOND, type Spoken } from './voice';
import { loadTedModel } from './tedModel';
import type { hatSwing } from './tedHat';
import { setMouth, type MouthShape } from './tedMouth';

/**
 * Ted in 3D: his model in a small view of its own, facing you. His body stays still; his head moves on two neck joints:
 * he blinks and now and then looks calmly aside; he says a text with his lips, a brow and his head moving a little
 * (`says`, or `spoken` along with his voice), nods when he has something new (`alert`), shakes his head at a problem (`shake`) and raises his brows with
 * his head tilted when he does not know (`puzzled`), lifts his brows and nods, smiling, when the model is saved
 * (`happy`), yawns (`yawn`) and wears a bobble hat in winter (`hat`).
 * With reduced motion he stands still. Drawn at most 30 times a second; `use3d` off shows the drawing (the slot) and
 * takes no graphics at all.
 */
const props = withDefaults(
  defineProps<{
    use3d?: boolean;
    alert?: boolean;
    shake?: boolean;
    puzzled?: boolean;
    happy?: boolean;
    yawn?: boolean;
    hat?: boolean;
    /** what he says right now – empty: nothing */
    says?: string;
    /** the sentence he reads aloud, with its loudness – it goes before `says` */
    spoken?: Spoken | null;
    width?: number;
    height?: number;
  }>(),
  {
    use3d: true,
    alert: false,
    shake: false,
    puzzled: false,
    happy: false,
    yawn: false,
    hat: false,
    says: '',
    spoken: null,
    width: 180,
    height: 190,
  },
);

const canvas = ref<HTMLCanvasElement>();
const ready = ref(false);

let renderer: THREE.WebGLRenderer | null = null;
let environment: THREE.Texture | null = null;
let frame = 0;
let stopped = false;
let lastDrawn = 0;
/** moves the tip of his hat, when he wears it */
let swing: ReturnType<typeof hatSwing> | null = null;
let parts: Awaited<ReturnType<typeof loadTedModel>> | null = null;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(28, props.width / props.height, 0.05, 10);
/**
 * straight from the front, close, everything in view across and up: chest to hair (the corner) or head and shoulders
 * (his bubble) – set once he is loaded
 */
const frame3d = (model: THREE.Object3D, hat: THREE.Object3D) => {
  model.updateMatrixWorld(true);
  // measured without the hat – it only raises the top when he wears it
  const head = hat.parent!;
  head.remove(hat);
  const box = new THREE.Box3().setFromObject(model);
  head.add(hat);
  const bottom = box.min.y + 0.15,
    top = Math.max(box.max.y, props.hat ? new THREE.Box3().setFromObject(hat).max.y : -Infinity) + 0.02;
  const middle = new THREE.Vector3((box.min.x + box.max.x) / 2, (bottom + top) / 2, 0);
  const across = (box.max.x - box.min.x) / 2 + 0.02;
  const half = THREE.MathUtils.degToRad(camera.fov / 2);
  const distance = Math.max((top - bottom) / 2 / Math.tan(half), across / (Math.tan(half) * camera.aspect));
  camera.position.set(middle.x, middle.y, distance + box.max.z);
  camera.lookAt(middle);
};
const key = new THREE.DirectionalLight(0xffffff, 1.6);
key.position.set(-1, 1.5, 2);
const rim = new THREE.DirectionalLight(0xbcd0ff, 1.2);
rim.position.set(1.5, 1, -1.5);
scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x50555e, 0.6));

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** when each gesture started (seconds), -1 when it is not running */
const since = { alert: -1, shake: -1, puzzled: -1, happy: -1, yawn: -1 };
/** the text under way and when it began */
const speech: { sounds: Sound[]; start: number } = { sounds: [], start: 0 };
let nextBlink = 2;

/** 0 → 1 → 0 over `length` seconds from `start`; -1 when not running */
const pulse = (start: number, seconds: number, length: number) => {
  const progress = (seconds - start) / length;
  return start < 0 || progress >= 1 ? -1 : Math.sin(progress * Math.PI);
};

/** the head's turn, shared by the two neck joints – the lower one takes a third */
const turnHead = (neck: THREE.Bone, head: THREE.Bone, x: number, y: number, z: number) => {
  neck.rotation.set(x * 0.35, y * 0.35, z * 0.35);
  head.rotation.set(x * 0.65, y * 0.65, z * 0.65);
};

const pose = (seconds: number) => {
  const { model, neck, head, jaw, brows, lids, tongue } = parts!;
  // at rest he faces you and only now and then looks calmly aside; the body stays still
  const look = Math.sin(seconds * 0.35) * Math.max(0, Math.sin(seconds * 0.13)) ** 2;
  let x = Math.sin(seconds * 0.4) * 0.02,
    y = look * 0.2,
    z = Math.sin(seconds * 0.5) * 0.02;
  brows.position.y = brows.userData.restY;

  // two quick nods
  if (pulse(since.alert, seconds, 0.7) >= 0) {
    x += Math.abs(Math.sin(((seconds - since.alert) / 0.7) * Math.PI * 2)) * 0.28;
  }
  // three shakes, dying away
  const shake = pulse(since.shake, seconds, 0.9);
  if (shake >= 0) {
    y += Math.sin(((seconds - since.shake) / 0.9) * Math.PI * 6) * 0.4 * shake;
  }
  // "no idea": brows up, the head tilted
  const puzzled = pulse(since.puzzled, seconds, 1.4);
  if (puzzled >= 0) {
    brows.position.y += puzzled * 0.008;
    z -= puzzled * 0.22;
    x -= puzzled * 0.06;
  }
  let mouth: MouthShape = {},
    eyesShut = false;
  // talking: the lips follow the text, a raised brow now and then, the head moving along
  const heard = props.spoken ? Math.max(0, Math.floor((seconds - props.spoken.start) * FRAMES_PER_SECOND)) : -1;
  if (heard >= 0 || seconds - speech.start < secondsOf(speech.sounds)) {
    if (props.spoken) {
      // as far in the text as in the sound, and open as wide as it is loud
      mouth = mouthAt(speech.sounds, (props.spoken.said[heard] ?? 1) * secondsOf(speech.sounds));
      mouth.open = (mouth.open ?? 0) * (0.35 + 0.8 * (props.spoken.loud[heard] ?? 0));
    } else {
      mouth = mouthAt(speech.sounds, seconds - speech.start);
    }
    brows.position.y += Math.max(0, Math.sin(seconds * 2.3)) ** 3 * 0.005;
    x += Math.sin(seconds * 2.2) * 0.025;
    y += Math.sin(seconds * 1.3) * 0.04;
  }
  // saved: brows up, two small nods and a broad smile that shows his teeth
  const happy = pulse(since.happy, seconds, 1.2);
  if (happy >= 0) {
    brows.position.y += happy * 0.006;
    x += Math.abs(Math.sin(((seconds - since.happy) / 1.2) * Math.PI * 2)) * 0.12;
    mouth = { ...mouth, open: Math.max(mouth.open ?? 0, happy * 0.12), wide: happy, bare: happy * 0.8, press: 0 };
  }
  // a yawn: the head goes back, the eyes close, the mouth opens wide and round
  const yawn = pulse(since.yawn, seconds, 3);
  if (yawn >= 0) {
    const deep = Math.min(1, yawn * 1.4);
    mouth = { open: deep * 1.7, round: deep * 0.45, bare: deep * 0.4 };
    x -= deep * 0.18;
    brows.position.y += deep * 0.004;
    eyesShut = deep > 0.6;
  }
  setMouth(model, jaw, tongue, mouth);
  turnHead(neck, head, x, y, z);

  // a blink every 1.5–4.5 seconds, about 0.12 s long
  if (seconds > nextBlink + 0.12) {
    nextBlink = seconds + 1.5 + (((Math.sin(seconds * 12.9898) * 43758.5453) % 1) + 1) * 1.5;
  }
  const closed = eyesShut || (seconds >= nextBlink && seconds <= nextBlink + 0.12);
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
  swing?.(time / 1000);
  renderer.render(scene, camera);
};

for (const gesture of ['alert', 'shake', 'puzzled', 'happy', 'yawn'] as const) {
  watch(
    () => props[gesture],
    (on) => {
      if (on) {
        since[gesture] = performance.now() / 1000;
      }
    },
  );
}

watch(
  () => [props.says, props.spoken] as const,
  ([text, spoken]) => {
    speech.sounds = spoken ? soundsOf(spoken.text, Infinity) : soundsOf(text);
    speech.start = performance.now() / 1000;
  },
  { immediate: true },
);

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
    frame3d(parts.model, parts.hat);
    swing = props.hat ? parts.wearHat() : null;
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
