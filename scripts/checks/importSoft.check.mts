// Edges of imported meshes are soft or hard as the file's normals say; without them gentle folds are soft. Run:
// node --experimental-strip-types scripts/checks/importSoft.check.mts
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createServer } from 'vite';
import type * as ImportModule from '../../src/engine/importMesh.ts';
import type * as DocumentModule from '../../src/core/document.ts';
import type * as ModelModule from '../../src/core/model.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const { sceneToEntities } = await load<typeof ImportModule>('/src/engine/importMesh.ts');
  const { Model } = await load<typeof DocumentModule>('/src/core/document.ts');
  const { Entities, SMOOTH_MIN_COS, smoothKnown } = await load<typeof ModelModule>('/src/core/model.ts');
  /** two squares that meet along the y axis and fold by `degrees`; the normals: each face's own, one for both at the fold, or none */
  const fold = async (degrees: number, normals: 'flat' | 'round' | 'hard' | 'zero' | 'none', turned = false) => {
    const angle = THREE.MathUtils.degToRad(degrees);
    const [x, z] = [Math.cos(angle), -Math.sin(angle)];
    const positions = [
      [-1, 0, 0, 0, 0, 0, 0, 1, 0, -1, 0, 0, 0, 1, 0, -1, 1, 0],
      [0, 0, 0, x, 0, z, x, 1, z, 0, 0, 0, x, 1, z, 0, 1, 0],
    ].flat();
    const middle = [Math.sin(angle / 2), 0, Math.cos(angle / 2)];
    const values = Array.from({ length: 12 }, (_, corner) => {
      const own = corner < 6 ? [0, 0, 1] : [Math.sin(angle), 0, Math.cos(angle)];
      const atFold = Math.abs(positions[corner * 3]) < 1e-9;
      // hard: round away from the fold only, as beside a crease of a curved shape
      if (normals === 'zero') {
        return [0, 0, 0];
      }
      return normals === 'round' && atFold ? middle : normals === 'hard' && !atFold ? [0, 0.1, 0.995] : own;
    }).flat();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    if (normals !== 'none') {
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(values, 3));
    }
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ name: 'Paint' }));
    if (turned) {
      mesh.rotation.set(0.4, 1, 2);
      mesh.scale.set(-2, 1, 3);
    }
    const scene = new THREE.Group();
    scene.add(mesh);
    const { build } = await sceneToEntities(scene, new Model(), new THREE.Matrix4(), 'Test');
    const root = build();
    const all = [root, ...[...root.instances.values()].map(({ definition }) => definition.entities)];
    const shared = all.flatMap((entities) => [...entities.edges.values()].filter(({ id }) => entities.facesOfEdge(id).length === 2));
    assert.equal(shared.length, 1, 'two faces that meet in one edge');
    return !!shared[0].soft;
  };

  for (const says of ['none', 'flat', 'zero'] as const) {
    assert.equal(await fold(15, says), true, `${says}: a gentle fold is soft`);
    assert.equal(await fold(40, says), false, `${says}: a sharp one is not`);
  }
  assert.equal(await fold(40, 'round'), true, 'shaded round: soft');
  assert.equal(await fold(15, 'round'), true);
  assert.equal(await fold(15, 'hard'), false, 'shaded with an edge: a line, however gentle');
  assert.equal(await fold(90, 'round'), false, 'a box shaded round keeps its edges');
  assert.equal(await fold(15, 'hard', true), false, 'mirrored, turned and stretched too');
  assert.equal(await fold(30, 'round', true), true);
  // the side of a tube with eight sides: its corners point straight out, so it looks round
  const tube = new Entities();
  const ring = (z: number) =>
    Array.from({ length: 8 }, (_, i) => tube.addVertex(new THREE.Vector3(Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4), z)));
  const [low, high] = [ring(0), ring(2)];
  low.forEach((_, i) => tube.createFaceRaw([low[i], low[(i + 1) % 8], high[(i + 1) % 8], high[i]], [], {}));
  low.forEach((vertex, i) => (tube.edgeBetween(vertex, high[i])!.soft = true));
  const known = smoothKnown();
  for (const face of tube.faces.values()) {
    for (const vertex of face.outer) {
      const out = tube.positionOf(vertex).clone().setZ(0);
      assert.ok(tube.smoothNormal(face, vertex, SMOOTH_MIN_COS, known).distanceTo(out) < 1e-6);
    }
  }
  // edges are found by the numbers of their ends, also by numbers too large for one key
  const numbered = new Entities();
  const room = 2 ** 26;
  const ends = [1, 2, room - 1, room, room + 1, 2 ** 40].map((id) => numbered.rawVertex(new THREE.Vector3(id, 0, 0), id));
  const pairs = ends.flatMap((start, k) => ends.slice(k + 1).map((end) => [start, end]));
  const made = pairs.map(([start, end]) => numbered.createEdgeRaw(start, end).id);
  assert.equal(new Set(made).size, pairs.length, 'each pair an edge of its own');
  assert.deepEqual(
    pairs.map(([start, end]) => numbered.edgeBetween(end, start)?.id),
    made,
  );
  console.log('importSoft: ok');
} finally {
  await server.close();
}
