// Self-check of drilled holes – run with: node scripts/checks/holes.check.mts
import assert from 'node:assert/strict';
import { DEFAULT_HOLE, OVERSHOOT, THREAD_CORES, holeMesh, holeProfile, holeSpec } from '../../src/core/holes.ts';

// lengths typed without a unit are millimetres here
const mm = (text: string) => {
  const match = /^([\d.]+)(mm|cm|m)?$/.exec(text.replace(',', '.'));
  return match ? Number(match[1]) * ({ mm: 0.001, cm: 0.01, m: 1 }[match[2] ?? 'mm'] as number) : null;
};
const close = (a: number, b: number, tolerance = 1e-9) => Math.abs(a - b) < tolerance;

// what is typed
const plain = holeSpec('8;20', DEFAULT_HOLE, mm)!;
assert.ok(close(plain.diameter, 0.008) && close(plain.depth!, 0.02) && plain.head === 'none' && !plain.thread);
const thread = holeSpec('M6 15', DEFAULT_HOLE, mm)!;
assert.ok(close(thread.diameter, THREAD_CORES.M6) && thread.thread === 'M6' && close(thread.depth!, 0.015));
const sunk = holeSpec('5;durch;s10', DEFAULT_HOLE, mm)!;
assert.ok(sunk.depth === null && sunk.head === 'countersink' && close(sunk.headDiameter, 0.01));
const bored = holeSpec('6,6;b11x6', DEFAULT_HOLE, mm)!;
assert.ok(
  close(bored.diameter, 0.0066) && bored.head === 'counterbore' && close(bored.headDiameter, 0.011) && close(bored.headDepth, 0.006),
);
// a new diameter or thread drops the head typed before; only a depth keeps it
assert.equal(holeSpec('M6;15', sunk, mm)!.head, 'none');
assert.equal(holeSpec('through', sunk, mm)!.head, 'countersink');
// a head not wider than the hole is dropped
assert.equal(holeSpec('8;20;s6', DEFAULT_HOLE, mm)!.head, 'none');
assert.equal(holeSpec('M7', DEFAULT_HOLE, mm), null);
assert.equal(holeSpec('acht', DEFAULT_HOLE, mm), null);

// profiles: from the top (a little above the face) down
assert.deepEqual(holeProfile(plain, 0.02), [
  [0.004, OVERSHOOT],
  [0.004, -0.02],
]);
const sinkProfile = holeProfile({ ...sunk, depth: 0.02 }, 0.02);
assert.ok(close(sinkProfile[2][1], -(0.005 - 0.0025)), 'a 90° countersink is as deep as the radii differ');

// the meshes are closed, face out and are as big as their profile says (24-gons)
const key = (point: number[]) => point.map((value) => value.toFixed(9)).join(',');
const solidVolume = ({ points, faces }: ReturnType<typeof holeMesh>) => {
  const edges = new Map<string, number>();
  let total = 0;
  for (const face of faces) {
    const corners = face.map((index) => points[index]);
    corners.forEach((corner, index) => {
      const edge = `${key(corner)}|${key(corners[(index + 1) % corners.length])}`;
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    });
    for (let index = 1; index + 1 < corners.length; index++) {
      const [a, b, c] = [corners[0], corners[index], corners[index + 1]];
      total += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    }
  }
  for (const [edge, times] of edges) {
    const [a, b] = edge.split('|');
    assert.equal(times, 1, `edge ${edge} walked ${times}×`);
    assert.equal(edges.get(`${b}|${a}`), 1, `edge ${edge} has no opposite`);
  }
  assert.ok(total > 0, 'faces face inwards');
  return total;
};
const area = (radius: number) => 0.5 * 24 * radius * radius * Math.sin((2 * Math.PI) / 24);
assert.ok(close(solidVolume(holeMesh(holeProfile(plain, 0.02))), area(0.004) * (0.02 + OVERSHOOT), 1e-12));
const boreVolume = solidVolume(holeMesh(holeProfile({ ...bored, depth: 0.03 }, 0.03)));
assert.ok(close(boreVolume, area(0.0055) * (0.006 + OVERSHOOT) + area(0.0033) * (0.03 - 0.006), 1e-12));
assert.ok(solidVolume(holeMesh(holeProfile({ ...sunk, depth: 0.02 }, 0.02))) > area(0.0025) * 0.02);
console.log('holes ok');
