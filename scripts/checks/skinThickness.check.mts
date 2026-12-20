// How thick a body is under its points – what lets light glow through an ear but not through a head. Run:
// node --experimental-strip-types scripts/checks/skinThickness.check.mts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { thickness } from '../../src/engine/skinShading.ts';

const measure = (geometry: THREE.BufferGeometry) => {
  const flat = geometry.toNonIndexed();
  const positions = [...flat.attributes.position.array];
  const normals = [...flat.attributes.normal.array];
  return {
    positions,
    values: thickness(
      positions,
      normals,
      Array.from({ length: positions.length / 3 }, (_, k) => k),
    ),
  };
};

// a ball of 2 cm: through its middle, and shorter ways beside it
const ball = measure(new THREE.SphereGeometry(0.01, 48, 32)).values;
assert.ok(
  ball.every((value) => value > 0.015 && value <= 0.0201),
  `${Math.min(...ball)} … ${Math.max(...ball)}`,
);
// a head is too thick for light
const head = measure(new THREE.SphereGeometry(0.1, 48, 32)).values;
assert.ok(head.every((value) => Math.abs(value - 0.05) < 1e-6));
// a plate of 4 mm: thin in the middle of its sides
const plate = measure(new THREE.BoxGeometry(0.1, 0.1, 0.004, 10, 10, 1));
plate.values.forEach((value, k) => {
  const [x, y, z] = plate.positions.slice(k * 3, k * 3 + 3);
  if (Math.abs(x) < 0.03 && Math.abs(y) < 0.03 && Math.abs(Math.abs(z) - 0.002) < 1e-6) {
    assert.ok(value > 0.0039 && value < 0.0048, `${value}`);
  }
});
console.log('skin thickness: ok');
