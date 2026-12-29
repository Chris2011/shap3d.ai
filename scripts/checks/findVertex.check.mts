// The point nearest to a place is found on both sides of the search grid's cell borders, with any tolerance. Run:
// node --experimental-strip-types scripts/checks/findVertex.check.mts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
import type * as ModelModule from '../../src/core/model.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
try {
  const { Entities } = (await server.ssrLoadModule('/src/core/model.ts')) as typeof ModelModule;
  // the same numbers every time
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** a place near a border of the 1 cm cells in every axis */
  const nearBorder = (off: number) =>
    new THREE.Vector3(...[0, 0, 0].map(() => (Math.floor(random() * 6) - 3) * 0.01 + (random() - 0.5) * off));
  for (const tolerance of [1e-7, 1e-4, 5e-3, 0.01]) {
    const entities = new Entities();
    const points = Array.from({ length: 400 }, () => nearBorder(tolerance * 2));
    points.forEach((point) => entities.rawVertex(point));
    let hits = 0;
    for (let i = 0; i < 2000; i++) {
      const place = i % 2 ? nearBorder(tolerance * 2) : points[i % 400].clone().addScalar((random() - 0.5) * tolerance);
      const nearest = Math.min(...points.map((point) => point.distanceTo(place)));
      const found = entities.findVertex(place, tolerance);
      assert.equal(found !== undefined, nearest < tolerance, `tolerance ${tolerance}`);
      if (found !== undefined) {
        hits++;
        assert.ok(entities.positionOf(found).distanceTo(place) - nearest < 1e-12, 'the nearest one');
      }
    }
    assert.ok(hits > 500, `${hits} places with a point`);
  }
  console.log('findVertex: ok');
} finally {
  await server.close();
}
