import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lipSyncFrames, VISEMES, visemesOf } from '../src/visemes.ts';

test('letters become visemes, letter groups first, pauses rest, repeats merge', () => {
  assert.deepEqual(visemesOf('Mama'), ['MBP', 'AI', 'MBP', 'AI']);
  assert.deepEqual(visemesOf('hello you'), ['etc', 'E', 'L', 'O', 'rest', 'E', 'U']);
  assert.deepEqual(visemesOf('photo'), ['FV', 'O', 'etc', 'O']);
  assert.deepEqual(visemesOf('Schuh!'), ['etc', 'U', 'etc', 'rest']);
  assert.ok(visemesOf('Hallo Welt, wie geht es?').every((viseme) => VISEMES[viseme]));
});

test('frames start and end at rest, each sound holds its share', () => {
  const frames = lipSyncFrames('ma', 24, 12);
  assert.deepEqual(frames, ['rest', 'MBP', 'MBP', 'AI', 'AI', 'rest', 'rest']);
  // more sounds a second than frames: every sound still gets a frame
  assert.equal(lipSyncFrames('mama', 10, 40).length, 1 + 5);
});
