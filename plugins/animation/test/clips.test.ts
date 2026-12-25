import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endAfter, lastKey, shiftPlaces, showClip } from '../src/clips.ts';
import type { ObjectAnimation, Tracks } from '../src/data.ts';

const upTo = (frame: number, value: number): Tracks => ({
  x: {
    keys: [
      { frame: 1, value: 0, interp: 'linear' },
      { frame, value, interp: 'linear' },
    ],
  },
});
const walker = (): ObjectAnimation => ({
  tracks: upTo(25, 1),
  clip: 'Walk',
  clips: [
    { name: 'Walk', tracks: {} },
    { name: 'Run', tracks: upTo(13, 3) },
    { name: 'Rest', tracks: {} },
  ],
});

test('a clip shown lends its keys to the group, the one before keeps its own – changes included', () => {
  const animation = walker();
  animation.tracks.x!.keys[1].value = 1.5;
  showClip(animation, 'Run');
  assert.deepEqual([animation.clip, animation.tracks], ['Run', upTo(13, 3)]);
  assert.deepEqual(
    animation.clips!.map(({ tracks }) => tracks),
    [upTo(25, 1.5), {}, {}],
  );
  showClip(animation, 'Rest');
  assert.deepEqual(animation.tracks, {});
  showClip(animation, 'Walk');
  assert.deepEqual(animation.tracks, upTo(25, 1.5));
  // its own name again, a name it does not have: nothing changes
  const before = structuredClone(animation);
  showClip(animation, 'Walk');
  showClip(animation, 'Jump');
  assert.deepEqual(animation, before);
});

test('a moved pivot takes the places of all clips along', () => {
  const animation = walker();
  shiftPlaces(animation, [2, 0, 0]);
  showClip(animation, 'Run');
  assert.deepEqual(
    animation.tracks.x!.keys.map(({ value }) => value),
    [2, 5],
  );
});

test('the timeline ends with the clip if it ended with the one before, a longer one only grows', () => {
  assert.equal(lastKey([upTo(25, 1), {}, upTo(13, 1)]), 25);
  assert.equal(endAfter({ start: 1, end: 25 }, 25, 13), 13);
  assert.equal(endAfter({ start: 1, end: 120 }, 25, 13), 120);
  assert.equal(endAfter({ start: 1, end: 120 }, 25, 200), 200);
  assert.equal(endAfter({ start: 1, end: 25 }, 25, 0), 25, 'a clip without keys');
});
