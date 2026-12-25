import assert from 'node:assert/strict';
import { test } from 'node:test';
import { endAfter, freeName, joinClips, lastKey, removeClip, renameClip, shiftPlaces, showClip } from '../src/clips.ts';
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

test('keys without a clip belong to the one that plays; a new one starts empty', () => {
  const animation: ObjectAnimation = { tracks: upTo(25, 1) };
  joinClips(animation, ['Open'], 'Open');
  joinClips(animation, ['Shut'], undefined);
  showClip(animation, 'Shut');
  assert.deepEqual(animation, {
    tracks: {},
    clip: 'Shut',
    clips: [
      { name: 'Open', tracks: upTo(25, 1) },
      { name: 'Shut', tracks: {} },
    ],
  });
  assert.equal(freeName(['Clip 1', 'Clip 3'], 'Clip'), 'Clip 2');
  assert.equal(freeName(['Walk'], 'Walk'), 'Walk 2');
});

test('a clip renamed or removed leaves the keys of the others', () => {
  const animation = walker();
  renameClip(animation, 'Walk', 'Stroll');
  assert.deepEqual([animation.clip, animation.clips![0].name], ['Stroll', 'Stroll']);
  removeClip(animation, 'Stroll', 'Run');
  assert.deepEqual([animation.clip, animation.tracks, animation.clips!.map(({ name }) => name)], ['Run', upTo(13, 3), ['Run', 'Rest']]);
  removeClip(animation, 'Rest', 'Run');
  assert.deepEqual([animation.clip, animation.tracks], ['Run', upTo(13, 3)], 'one that waits goes, the one that plays stays');
  removeClip(animation, 'Run', undefined);
  assert.deepEqual(animation, { tracks: {} });
});
