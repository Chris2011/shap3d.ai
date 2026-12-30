// The groups of a big import are spread over workers and come back in their order. Run:
// node --experimental-strip-types scripts/checks/meshShares.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as JobsModule from '../../src/scripting/meshJobs.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
try {
  const { runMeshJob, shareGroups } = (await server.ssrLoadModule('/src/scripting/meshJobs.ts')) as typeof JobsModule;
  assert.deepEqual(shareGroups([5, 9, 3], 4), [[1, 0, 2]], 'a small model needs one');
  assert.deepEqual(shareGroups([], 4), [[]], 'nothing to do');
  assert.deepEqual(shareGroups([500_000], 4), [[0]], 'one group cannot be split');
  assert.deepEqual(shareGroups([50_000, 50_000], 0), [[0, 1]], 'a single core');
  const sizes = [40_000, 5000, 30_000, 25_000, 1000, 20_000, 0];
  const shares = shareGroups(sizes, 3);
  assert.equal(shares.length, 3);
  assert.deepEqual(shares.flat().sort(), [0, 1, 2, 3, 4, 5, 6], 'every group once');
  const loads = shares.map((share) => share.reduce((sum, group) => sum + sizes[group], 0));
  assert.ok(Math.max(...loads) - Math.min(...loads) < 10_000, `evenly: ${loads}`);

  // group n: a strip of (n % 3 + 1) × 4000 loose triangles at height n
  const groups = Array.from({ length: 5 }, (_group, number) => {
    const count = ((number % 3) + 1) * 4000;
    return {
      positions: Float64Array.from({ length: count * 9 }, (_part, i) => {
        const [triangle, corner, axis] = [Math.floor(i / 9), Math.floor((i % 9) / 3), i % 3];
        return axis === 2 ? number : axis === 0 ? triangle * 2 + (corner === 1 ? 1 : 0) : corner === 2 ? 1 : 0;
      }),
      materials: new Int32Array(count).fill(-1),
      uvs: new Float32Array(count * 6).fill(NaN),
    };
  });
  const meshes = await runMeshJob({ kind: 'triangles', materialNames: [], groups });
  assert.deepEqual(
    meshes.map(({ faceCount, positions }) => [faceCount, positions[2]]),
    [4000, 8000, 12_000, 4000, 8000].map((count, number) => [count, number]),
  );
  console.log('meshShares: ok');
} finally {
  await server.close();
}
