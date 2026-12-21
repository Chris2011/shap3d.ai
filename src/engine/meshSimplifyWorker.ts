// Simplifies one welded mesh off the main thread – millions of triangles take seconds (see meshSimplify.ts).
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

export interface SimplifyRequest {
  points: Float32Array;
  indices: Uint32Array;
  target: number;
  flags: string[];
}

self.onmessage = async (event: MessageEvent<SimplifyRequest>) => {
  const { points, indices, target, flags } = event.data;
  await MeshoptSimplifier.ready;
  // up to 5 % of the mesh's size may move – far more detail than an editor needs
  const [simplified] = MeshoptSimplifier.simplify(indices, points, 3, target, 0.05, flags);
  self.postMessage(simplified, { transfer: [simplified.buffer] });
};
