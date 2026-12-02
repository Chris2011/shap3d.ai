// Self-check of Ted's lessons: which steps a model shows done – run with: node scripts/checks/tedLessons.check.mts
import assert from 'node:assert/strict';
import { LESSONS, lessonProgress, type ModelFacts } from '../../src/plugins/builtin/ted/lessons.ts';

const facts = (more: Partial<ModelFacts>): ModelFacts => ({
  faces: 0,
  size: [0, 0, 0],
  holeFaces: 0,
  round: false,
  groups: 0,
  copies: 0,
  ...more,
});
const lesson = (id: string) => LESSONS.find((each) => each.id === id)!;

// an empty model: the first step is next
assert.deepEqual(lessonProgress(lesson('box'), facts({})), { done: [false, false, false], current: 0, finished: false });
// a rectangle on the ground is flat – drawn, not yet a body
const rectangle = facts({ faces: 1, size: [0.5, 0.3, 0] });
assert.equal(lessonProgress(lesson('box'), rectangle).current, 1);
// pulled up and grouped: finished
const box = facts({ faces: 6, size: [0.5, 0.3, 0.2], groups: 1 });
assert.equal(lessonProgress(lesson('box'), box).finished, true);

// the key fob: a small circle drawn on top leaves one face with a hole – pushed through, two
const fob = facts({
  faces: 40,
  size: [0.04, 0.04, 0.005],
  round: true,
  holeFaces: 1,
});
assert.equal(lessonProgress(lesson('keyFob'), fob).current, 2);
assert.equal(lessonProgress(lesson('keyFob'), { ...fob, holeFaces: 2 }).finished, true);

// the shelf: four copies of the board's component
const board = facts({ faces: 6, size: [0.6, 0.3, 0.02], groups: 1, copies: 1 });
assert.equal(lessonProgress(lesson('shelf'), board).current, 2);
assert.equal(lessonProgress(lesson('shelf'), { ...board, copies: 4 }).finished, true);

console.log('ted lessons ok');
