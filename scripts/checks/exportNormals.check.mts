// Exports (glTF, FBX, USDZ) show soft edges smooth, as the view does: the corners along a soft edge get the mean normal
// of the faces there, along a hard one each face keeps its own. Run: node --experimental-strip-types scripts/checks/exportNormals.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as ExportModule from '../../src/engine/commands/modelToThree.ts';
import type * as DocumentModule from '../../src/core/document.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { modelToThree } = await load<typeof ExportModule>('/src/engine/commands/modelToThree.ts');
  const { Model } = await load<typeof DocumentModule>('/src/core/document.ts');

  /** two faces meeting in a gentle fold along x = 1: a flat one and one rising by 20° */
  const exported = (soft: boolean) => {
    const model = new Model();
    const entities = model.root;
    const rise = Math.tan(Math.PI / 9);
    const [a, b, c, d, e, f] = [
      [0, 0, 0],
      [1, 0, 0],
      [1, 1, 0],
      [0, 1, 0],
      [2, 0, rise],
      [2, 1, rise],
    ].map(([x, y, z]) => entities.addVertex(new THREE.Vector3(x, y, z)));
    entities.createFaceRaw([a, b, c, d]);
    entities.createFaceRaw([b, e, f, c]);
    entities.edgeBetween(b, c)!.soft = soft;
    const scene = modelToThree({ model } as never);
    const meshes: ThreeModule.Mesh[] = [];
    scene.traverse((object) => (object as ThreeModule.Mesh).isMesh && meshes.push(object as ThreeModule.Mesh));
    assert.equal(meshes.length, 1);
    const { position, normal } = meshes[0].geometry.attributes;
    // the normals of the corners on the fold (x = 1), as the model has them (z up)
    const onFold = new Set<string>();
    for (let k = 0; k < position.count; k++) {
      if (Math.abs(position.getX(k) - 1) < 1e-9) {
        onFold.add(
          new THREE.Vector3()
            .fromBufferAttribute(normal, k)
            .toArray()
            .map((part) => part.toFixed(4))
            .join(),
        );
      }
    }
    return [...onFold];
  };

  const smooth = exported(true);
  assert.equal(smooth.length, 1, `one normal on a soft fold: ${smooth}`);
  const [x, , z] = smooth[0].split(',').map(Number);
  assert.ok(x < 0 && z > 0.98, `between both faces: ${smooth[0]}`);
  assert.equal(exported(false).length, 2, 'a hard fold keeps both faces’ own normals');
} finally {
  await server.close();
}
console.log('export normals ok');
