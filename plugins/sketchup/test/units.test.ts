import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Matrix4, Vector3 } from 'three';
import { buildScene, create, parseSkp } from 'openskp';
import { INCH, hexColor, matrixFromSkp, matrixToSkp, rgbOf } from '../src/units.ts';

const close = (actual: number[], expected: number[]) =>
  actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-6, `${actual} ≠ ${expected}`));

test('a placement read from a file moves points as openskp itself places them', () => {
  const builder = create();
  const part = builder.addComponentDefinition('Part', (definition) =>
    definition.addFace([
      [0, 0, 0],
      [10, 0, 0],
      [10, 1, 0],
    ]),
  );
  const [c, s] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)];
  // matrix3x3 is in the writer, not in its types
  builder.addInstance(part, { translation: [50, 0, 0], matrix3x3: [c, -s, 0, s, c, 0, 0, 0, 2] } as never);
  const bytes = builder.toBytes();
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const placed = parseSkp(buffer).root.instances[0];
  const ours = new Vector3(10 * INCH, 0, 0).applyMatrix4(new Matrix4().fromArray(matrixFromSkp(placed.matrix)));
  // openskp's own scene: metres, Y up – (x, y, z) is (x, -z, y) there
  const positions = buildScene(buffer).glbPrimitives[0].positions;
  const theirs = [];
  for (let index = 0; index < positions.length; index += 3) {
    theirs.push([positions[index], -positions[index + 2], positions[index + 1]]);
  }
  assert.ok(
    theirs.some((point) => point.every((value, axis) => Math.abs(value - ours.toArray()[axis]) < 1e-6)),
    'same corner',
  );
});

test('a placement written and read again is the same', () => {
  const matrix = new Matrix4()
    .makeRotationZ(0.4)
    .scale(new Vector3(1, 2, 1))
    .setPosition(1, 2, 3);
  const { matrix3x3, translation } = matrixToSkp(matrix);
  close(matrixFromSkp([...matrix3x3, ...translation, 1]), matrix.elements);
});

test('colours go both ways unchanged', () => {
  assert.equal(hexColor({ r: 18, g: 52, b: 86 }), '#123456');
  assert.deepEqual(rgbOf('#123456'), [18, 52, 86]);
});
