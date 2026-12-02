import * as THREE from 'three';
import type { Entities } from '../../../core/model';

/**
 * Ted's lessons: small projects in a few steps, each one checked against the model – a step is done as soon as the
 * model shows it, so the order does not matter and an undo takes it back.
 */

/** what the lessons look at in a model: all its faces, wherever they lie, measured in the model's coordinates */
export interface ModelFacts {
  faces: number;
  /** how far the faces reach along x, y and z (metres) */
  size: [number, number, number];
  /** faces with a hole in them – a hole pushed right through leaves two, one on each side */
  holeFaces: number;
  /** a round face (a circle's, 12 corners or more) */
  round: boolean;
  /** groups and components with faces in them */
  groups: number;
  /** placements of the component placed most often */
  copies: number;
}

/** a lesson's step: its text (`ted.lesson.<lesson>.<id>`), the tool it needs and when the model shows it done */
export interface LessonStep {
  id: string;
  tool: string;
  done: (facts: ModelFacts) => boolean;
}

export interface Lesson {
  id: string;
  steps: LessonStep[];
}

/** at least a millimetre in every direction: a body, not a drawing */
const solid = (facts: ModelFacts) => facts.size.every((extent) => extent > 0.001);

export const LESSONS: Lesson[] = [
  {
    id: 'box',
    steps: [
      { id: 'rectangle', tool: 'rectangle', done: (facts) => facts.faces > 0 },
      { id: 'pushpull', tool: 'pushpull', done: solid },
      { id: 'group', tool: 'select', done: (facts) => facts.groups > 0 },
    ],
  },
  {
    id: 'keyFob',
    steps: [
      { id: 'circle', tool: 'circle', done: (facts) => facts.round },
      { id: 'pushpull', tool: 'pushpull', done: (facts) => facts.round && solid(facts) },
      { id: 'hole', tool: 'circle', done: (facts) => facts.holeFaces >= 2 },
    ],
  },
  {
    id: 'shelf',
    steps: [
      { id: 'board', tool: 'rectangle', done: solid },
      { id: 'component', tool: 'select', done: (facts) => facts.copies > 0 },
      { id: 'copies', tool: 'move', done: (facts) => facts.copies >= 4 },
    ],
  },
];

/** which steps the model shows done; the lesson is finished when all are */
export const lessonProgress = (lesson: Lesson, facts: ModelFacts) => {
  const done = lesson.steps.map((step) => step.done(facts));
  return { done, current: done.indexOf(false), finished: done.every(Boolean) };
};

/** the facts of a model, from its top level down through every group and component */
export const modelFacts = (root: Entities): ModelFacts => {
  const box = new THREE.Box3();
  const point = new THREE.Vector3();
  const placed = new Map<number, number>();
  const facts: ModelFacts = { faces: 0, size: [0, 0, 0], holeFaces: 0, round: false, groups: 0, copies: 0 };
  const walk = (entities: Entities, matrix: THREE.Matrix4) => {
    for (const face of entities.faces.values()) {
      facts.faces++;
      facts.holeFaces += face.holes.length ? 1 : 0;
      facts.round ||= face.outer.length >= 12;
      for (const vertex of face.outer) {
        box.expandByPoint(point.copy(entities.positionOf(vertex)).applyMatrix4(matrix));
      }
    }
    for (const instance of entities.instances.values()) {
      const definition = instance.definition;
      // the person standing in every new model turns to face you – not part of the work
      if (instance.hidden || definition.faceMe) {
        continue;
      }
      if (definition.entities.faces.size || definition.entities.instances.size) {
        facts.groups++;
      }
      if (definition.isComponent) {
        placed.set(definition.id, (placed.get(definition.id) ?? 0) + 1);
      }
      walk(definition.entities, matrix.clone().multiply(instance.matrix));
    }
  };
  walk(root, new THREE.Matrix4());
  if (!box.isEmpty()) {
    facts.size = box.getSize(new THREE.Vector3()).toArray();
  }
  facts.copies = Math.max(0, ...placed.values());
  return facts;
};
