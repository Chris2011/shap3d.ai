import assert from 'node:assert/strict';
import { test } from 'node:test';
import { eulersOf, limitTurn, rotationOf } from '../src/joint.ts';

const close = (a: number[], b: number[]) => a.every((value, k) => Math.abs(value - b[k]) < 1e-6);

test('Euler XYZ readings give the rotation back, also at ±90°', () => {
  for (const angles of [
    [10, 20, 30],
    [-50, 80, -120],
    [30, 90, 0],
    [0, -90, 15],
    [170, -10, 5],
  ]) {
    const m = rotationOf(angles[0], angles[1], angles[2]);
    for (const reading of eulersOf(m)) {
      assert.ok(close(rotationOf(reading[0], reading[1], reading[2]).flat(), m.flat()), `${angles} → ${reading}`);
    }
  }
});

test('without own axes the ranges are the channels', () => {
  const zero = { rx: 0, ry: 0, rz: 0 };
  assert.deepEqual(limitTurn(zero, { rx: 30, ry: 0, rz: 0 }, [0, 0, 0], { rx: [0, 140] }), { rx: 30, ry: 0, rz: 0 });
  assert.deepEqual(limitTurn(zero, { rx: -30, ry: 0, rz: 0 }, [0, 0, 0], { rx: [0, 140] }), { rx: 0, ry: 0, rz: 0 });
});

test('a joint turned 45° about y: its hinge bends about its own x, not about the group’s', () => {
  const zero = { rx: 0, ry: 0, rz: 0 };
  const axes: [number, number, number] = [0, 45, 0];
  const hinge = { rx: [-150, 0] as [number, number], ry: [0, 0] as [number, number], rz: [0, 0] as [number, number] };
  // a bend about the joint's x is the turn F · Rx · F⁻¹ – it stays
  const f = rotationOf(0, 45, 0);
  const bent = rotationOf(-60, 0, 0);
  const inGroup = f.map((row) => [0, 1, 2].map((j) => row.reduce((sum, value, k) => sum + value * bent[k][j], 0)));
  const turned = inGroup.map((row) => [0, 1, 2].map((j) => row.reduce((sum, value, k) => sum + value * f[j][k], 0)));
  const [rx, ry, rz] = eulersOf(turned)[0];
  assert.ok(close(Object.values(limitTurn(zero, { rx, ry, rz }, axes, hinge)), [rx, ry, rz]));
  // a turn about the group's x leaves the joint's plane: it is pulled back onto the hinge
  const kept = limitTurn(zero, { rx: -60, ry: 0, rz: 0 }, axes, hinge);
  const back = rotationOf(kept.rx, kept.ry, kept.rz);
  const inJoint = [0, 1, 2].map((i) =>
    [0, 1, 2].map((j) => [0, 1, 2].reduce((sum, a) => sum + f[a][i] * [0, 1, 2].reduce((s2, b) => s2 + back[a][b] * f[b][j], 0), 0)),
  );
  const [jx, jy, jz] = eulersOf(inJoint)[0];
  assert.ok(jx < 0 && Math.abs(jy) < 1e-6 && Math.abs(jz) < 1e-6, `${jx} ${jy} ${jz}`);
});
