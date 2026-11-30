// Ready parametric components: their parameters and their build functions as source, the way a model keeps them.
// Lengths are metres; the panel shows them in millimetres.
import type { ParamSpec } from './params';

export interface Preset {
  id: string;
  /** message key */
  name: string;
  spec: ParamSpec[];
  code: string;
}

const length = (name: string, value: number, min: number, max: number): ParamSpec => ({
  name,
  label: `parametric.params.${name}`,
  type: 'length',
  default: value,
  min,
  max,
});
const count = (name: string, value: number, min: number, max: number): ParamSpec => ({
  name,
  label: `parametric.params.${name}`,
  type: 'count',
  default: value,
  min,
  max,
});
const material: ParamSpec = { name: 'material', label: 'parametric.params.material', type: 'material', default: '' };

export const PRESETS: Preset[] = [
  {
    id: 'shelf',
    name: 'parametric.presets.shelf',
    spec: [
      length('width', 0.8, 0.2, 4),
      length('depth', 0.3, 0.1, 1),
      length('height', 1.8, 0.3, 3),
      count('boards', 5, 2, 15),
      length('thickness', 0.019, 0.008, 0.06),
      material,
    ],
    code: `(p) => {
  const t = p.thickness;
  const paint = (part) => (p.material ? part.material(p.material) : part);
  paint(s3d.box([0, 0, 0], t, p.depth, p.height));
  paint(s3d.box([p.width - t, 0, 0], t, p.depth, p.height));
  for (let board = 0; board < p.boards; board++) {
    const z = (board * (p.height - t)) / (p.boards - 1);
    paint(s3d.box([t, 0, z], p.width - 2 * t, p.depth, t));
  }
}`,
  },
  {
    id: 'table',
    name: 'parametric.presets.table',
    spec: [
      length('width', 1.4, 0.4, 4),
      length('depth', 0.8, 0.4, 2),
      length('height', 0.75, 0.3, 1.2),
      length('leg', 0.06, 0.03, 0.2),
      material,
    ],
    code: `(p) => {
  const top = 0.03;
  const paint = (part) => (p.material ? part.material(p.material) : part);
  paint(s3d.box([0, 0, p.height - top], p.width, p.depth, top));
  for (const [x, y] of [[0, 0], [p.width - p.leg, 0], [0, p.depth - p.leg], [p.width - p.leg, p.depth - p.leg]]) {
    paint(s3d.box([x, y, 0], p.leg, p.leg, p.height - top));
  }
}`,
  },
  {
    id: 'fence',
    name: 'parametric.presets.fence',
    spec: [length('length', 4, 1, 30), length('height', 1, 0.3, 2.5), length('spacing', 1.8, 0.5, 4), count('slats', 24, 2, 200), material],
    code: `(p) => {
  const paint = (part) => (p.material ? part.material(p.material) : part);
  const posts = Math.max(2, Math.ceil(p.length / p.spacing) + 1);
  for (let post = 0; post < posts; post++) {
    paint(s3d.box([(post * (p.length - 0.08)) / (posts - 1), 0, 0], 0.08, 0.08, p.height));
  }
  for (const z of [0.15, p.height - 0.25]) {
    paint(s3d.box([0, 0.08, z], p.length, 0.03, 0.08));
  }
  const slat = Math.min(0.1, (p.length / p.slats) * 0.7);
  for (let index = 0; index < p.slats; index++) {
    paint(s3d.box([((index + 0.5) * p.length) / p.slats - slat / 2, 0.11, 0.05], slat, 0.02, p.height - 0.1));
  }
}`,
  },
  {
    id: 'stairs',
    name: 'parametric.presets.stairs',
    spec: [
      count('steps', 12, 2, 30),
      length('rise', 0.175, 0.12, 0.22),
      length('run', 0.28, 0.2, 0.4),
      length('width', 1, 0.6, 3),
      material,
    ],
    code: `(p) => {
  const stairs = s3d.stairs([0, 0, 0], { steps: p.steps, rise: p.rise, run: p.run, width: p.width });
  if (p.material) {
    stairs.material(p.material);
  }
}`,
  },
];
