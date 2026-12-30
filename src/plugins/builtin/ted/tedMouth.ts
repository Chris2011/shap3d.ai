import * as THREE from 'three';

/**
 * Ted's mouth. His mesh has lips that touch along one row of edges, so they part there without a cut: each triangle goes
 * with the lip it belongs to. The jaw's bone opens them, shapes (morph targets) form them, and behind them are teeth, a
 * tongue and a dark hollow. All measured in the frame where his face looks along +z.
 */

/** the row of edges between the lips, from corner to corner: x and y */
const PARTING = [
  [-0.0388, 0.0579],
  [-0.0325, 0.0549],
  [-0.0271, 0.053],
  [-0.0217, 0.0515],
  [-0.0149, 0.05],
  [-0.0076, 0.0491],
  [-0.0002, 0.0481],
  [0.0071, 0.0471],
  [0.0149, 0.0471],
  [0.0227, 0.0471],
  [0.03, 0.0481],
  [0.0374, 0.0491],
  [0.0447, 0.05],
  [0.051, 0.0515],
  [0.0569, 0.053],
  [0.0618, 0.0554],
  [0.0671, 0.0583],
];
const MIDDLE = 0.0142;
const HALF_WIDTH = 0.053;
/** how far the jaw reaches up at the corners of the mouth and beside them */
const JAW_FROM = 0.02;
const JAW_TO = 0.09;

const { smoothstep, lerp } = THREE.MathUtils;
const bell = (value: number, width: number) => Math.exp(-((value / width) ** 2));

/** how high the lips meet at `x` – beyond the corners as at the corner */
const partingAt = (x: number) => {
  const next = PARTING.findIndex(([at]) => at >= x);
  if (next <= 0) {
    return PARTING[next < 0 ? PARTING.length - 1 : 0][1];
  }
  const [[fromX, fromY], [toX, toY]] = [PARTING[next - 1], PARTING[next]];
  return lerp(fromY, toY, (x - fromX) / (toX - fromX));
};

/** which lip a triangle with this middle goes with */
export const isLowerLip = (x: number, y: number) => y < partingAt(x);

/** how much of the jaw's swing a point takes (0 … 1): all of it below the mouth, none above, at its corners half */
export const jawShare = (x: number, y: number, isLower: boolean) => {
  const beside = 1 - smoothstep(y, JAW_FROM, JAW_TO);
  return lerp(isLower ? 1 : 0, beside, smoothstep(Math.abs(x - MIDDLE) / HALF_WIDTH, 0.3, 1));
};

/** what the lips can do, each 0 … 1; `open` is the jaw's, `tongue` lifts its tip to the teeth */
export interface MouthShape {
  open?: number;
  /** the corners apart, as in "ee" */
  wide?: number;
  /** pursed, as in "oo" */
  round?: number;
  /** the upper lip raised: the teeth show */
  bare?: number;
  /** pressed together, as in "m" */
  press?: number;
  /** the lower lip at the upper teeth, as in "f" */
  tuck?: number;
  tongue?: number;
}

/** how far each shape moves a point: `across` −1 … 1 from corner to corner, `up` its height above the parting */
const SHAPES: Record<'wide' | 'round' | 'bare' | 'press' | 'tuck', (across: number, up: number, isLower: boolean) => number[]> = {
  wide: (across, up) => {
    const share = across * bell(Math.max(0, Math.abs(across) - 1), 0.35) * bell(up, 0.03);
    return [0.009 * share, 0.003 * Math.abs(share), -0.005 * Math.abs(share)];
  },
  round: (across, up) => {
    const share = bell(Math.max(0, Math.abs(across) - 1), 0.4) * bell(up, 0.032);
    return [-0.026 * across * share, 0, 0.013 * bell(across, 0.8) * share];
  },
  bare: (across, up, isLower) => [0, isLower ? 0 : 0.007 * Math.max(0, 1 - across ** 2) * bell(up, 0.022), 0],
  press: (across, up, isLower) => {
    const share = Math.max(0, 1 - across ** 2) * bell(up, 0.01);
    return [0, (isLower ? 0.0015 : -0.0015) * share, -0.005 * share];
  },
  tuck: (across, up, isLower) => {
    const share = isLower ? Math.max(0, 1 - across ** 2) * bell(up, 0.013) : 0;
    return [0, 0.005 * share, -0.009 * share];
  },
};

/** gives the mesh the lips' shapes – `share` is how much of the head a corner follows, `lower` what goes with the lower lip */
export const addMouthShapes = (geometry: THREE.BufferGeometry, share: (vertex: number) => number, lower: (vertex: number) => boolean) => {
  const position = geometry.getAttribute('position');
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = Object.entries(SHAPES).map(([name, move]) => {
    const moved = new THREE.Float32BufferAttribute(new Float32Array(position.count * 3), 3);
    moved.name = name;
    for (let vertex = 0; vertex < position.count; vertex++) {
      const [x, y] = [position.getX(vertex), position.getY(vertex)];
      const weight = share(vertex);
      if (weight > 0) {
        const [dx, dy, dz] = move((x - MIDDLE) / HALF_WIDTH, y - partingAt(x), lower(vertex));
        moved.setXYZ(vertex, dx * weight, dy * weight, dz * weight);
      }
    }
    return moved;
  });
};

/** a row of teeth on a bow, from `from` up to `to`: a band drawn in between one tooth and the next, darker there and
 * towards the cheeks */
const teeth = (name: string, from: number, to: number, width: number, depth: number, material: THREE.Material) => {
  const COUNT = 12;
  const STEPS = 6;
  const band = new THREE.CylinderGeometry(1, 1, to - from, COUNT * STEPS, 3, true, -Math.PI / 2, Math.PI);
  const position = band.getAttribute('position');
  const shades: number[] = [];
  for (let vertex = 0; vertex < position.count; vertex++) {
    const [x, y, z] = [position.getX(vertex), position.getY(vertex), position.getZ(vertex)];
    const gap = Math.abs(Math.cos((Math.atan2(x, z) * COUNT) / 2 + Math.PI / 2)) ** 0.3;
    const size = 0.94 + 0.06 * gap;
    position.setXYZ(vertex, x * size * width, y, z * size * depth);
    const shade = (0.72 + 0.28 * gap) * (1 - 0.85 * Math.abs(x) ** 2.5);
    shades.push(shade, shade, shade);
  }
  band.setAttribute('color', new THREE.Float32BufferAttribute(shades, 3));
  band.computeVertexNormals();
  const row = new THREE.Mesh(band, material);
  row.name = name;
  row.position.set(MIDDLE, (from + to) / 2, 0.172);
  return row;
};

/** what lies behind the lips, for the head and for the jaw (positions in the model's frame) */
export const mouthInside = () => {
  const hollow = new THREE.Mesh(
    new THREE.SphereGeometry(0.05, 24, 16),
    new THREE.MeshBasicMaterial({ color: '#260d0f', side: THREE.BackSide }),
  );
  hollow.name = 'hollow';
  hollow.position.set(MIDDLE, 0.042, 0.176);
  // no reflections: they lie in the shade of the lips, which nothing here casts
  const enamel = new THREE.MeshLambertMaterial({ color: '#c2b8a9', vertexColors: true });
  const flesh = new THREE.MeshLambertMaterial({ color: '#8f3d44' });
  const tongue = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), flesh);
  tongue.name = 'tongue';
  tongue.scale.set(0.023, 0.008, 0.028);
  tongue.position.set(MIDDLE, 0.036, 0.182);
  return {
    head: [hollow, teeth('upperTeeth', 0.0445, 0.06, 0.042, 0.041, enamel)],
    jaw: [teeth('lowerTeeth', 0.03, 0.0445, 0.038, 0.037, enamel), tongue],
  };
};

/** the jaw's swing with the mouth wide open, in radians */
const JAW_SWING = 0.1;
const TONGUE_LIFT = 0.012;

/** what gives way when pursed lips draw the cheeks in – it would show through them */
const BEHIND = ['hollow', 'upperTeeth', 'lowerTeeth'];

/** forms the mouth of `model`; what `shape` does not name is at rest */
export const setMouth = (model: THREE.SkinnedMesh, jaw: THREE.Object3D, tongue: THREE.Object3D, shape: MouthShape) => {
  jaw.rotation.x = (shape.open ?? 0) * JAW_SWING;
  for (const name of Object.keys(SHAPES) as (keyof typeof SHAPES)[]) {
    model.morphTargetInfluences![model.morphTargetDictionary![name]] = shape[name] ?? 0;
  }
  for (const name of BEHIND) {
    model.getObjectByName(name)!.scale.x = 1 - 0.45 * (shape.round ?? 0);
  }
  tongue.userData.restY ??= tongue.position.y;
  tongue.position.y = tongue.userData.restY + (shape.tongue ?? 0) * TONGUE_LIFT;
};
