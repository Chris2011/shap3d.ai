// Self-check of the snapping hysteresis – run with: node scripts/checks/inferenceSticky.check.mts
import assert from 'node:assert/strict';
import { stickyChoice } from '../../src/engine/inferenceSticky.ts';

const [capture, release, sticky] = [7, 12, 3];
const near = (item: string, dist: number) => ({ item, dist });

// something new snaps only within the capture radius
assert.equal(stickyChoice(null, near('edge', 6.9), capture, release, sticky), 'edge');
assert.equal(stickyChoice(null, near('edge', 7.1), capture, release, sticky), null);
// what snapped stays out to the release radius …
assert.equal(stickyChoice(near('edge', 11), null, capture, release, sticky), 'edge');
assert.equal(stickyChoice(near('edge', 12.5), null, capture, release, sticky), null);
// … unless a rival is clearly closer
assert.equal(stickyChoice(near('a', 5), near('b', 3), capture, release, sticky), 'a');
assert.equal(stickyChoice(near('a', 6), near('b', 2.9), capture, release, sticky), 'b');
// a rival outside the capture radius never wins
assert.equal(stickyChoice(near('a', 11), near('b', 8), capture, release, sticky), 'a');

// a shaky hand at the rim: positions around the capture radius flicker without hysteresis, hold with it
let seed = 3;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let [plain, held, lastPlain, lastHeld] = [0, 0, false, false];
let previous: string | null = null;
for (let i = 0; i < 400; i++) {
  const dist = capture + (random() - 0.5) * 4;
  const snapsPlain = dist < capture;
  previous = stickyChoice(previous ? near(previous, dist) : null, near('edge', dist), capture, release, sticky);
  const snapsHeld = previous !== null;
  if (i && snapsPlain !== lastPlain) {
    plain++;
  }
  if (i && snapsHeld !== lastHeld) {
    held++;
  }
  [lastPlain, lastHeld] = [snapsPlain, snapsHeld];
}
assert.ok(plain > 100, `without hysteresis it should flicker (${plain})`);
assert.ok(held <= 1, `with hysteresis it holds (${held} changes)`);
console.log(`inferenceSticky: all checks passed (rim flicker ${plain} → ${held})`);
