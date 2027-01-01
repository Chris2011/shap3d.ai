// Lines in USD files: written into the exporter's file and read back where they were; curves of other programs. Run:
// node --experimental-strip-types scripts/checks/usdLines.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ThreeModule from 'three';
import type * as ExporterModule from 'three/examples/jsm/exporters/USDZExporter.js';
import type * as LoaderModule from 'three/examples/jsm/loaders/USDLoader.js';
import type * as LinesModule from '../../src/plugins/builtin/imports/usdLines.ts';

const server = await createServer({
  configFile: false,
  server: { middlewareMode: true },
  logLevel: 'error',
  appType: 'custom',
  // one copy of three for all of them
  ssr: { noExternal: ['three'] },
});
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const THREE = await load<typeof ThreeModule>('three');
  const { USDZExporter } = await load<typeof ExporterModule>('three/examples/jsm/exporters/USDZExporter.js');
  const { USDLoader } = await load<typeof LoaderModule>('three/examples/jsm/loaders/USDLoader.js');
  const { fillLines, linesOf, nameLines } = await load<typeof LinesModule>('/src/plugins/builtin/imports/usdLines.ts');

  // two copies of an axis of two lines in turned groups, beside a box
  const scene = new THREE.Scene();
  const axis = new THREE.BufferGeometry().setFromPoints([0, 1, 1, 2].map((x) => new THREE.Vector3(x, x / 4, 0)));
  for (const turn of [0, Math.PI / 2]) {
    const group = new THREE.Group();
    group.name = 'Axis';
    group.position.set(5, 0, turn);
    group.rotation.z = turn;
    group.add(new THREE.LineSegments(axis));
    scene.add(group);
  }
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()));
  scene.updateMatrixWorld(true);
  const bare = (await new USDZExporter().parseAsync(scene)) as Uint8Array<ArrayBuffer>;
  assert.equal(fillLines(bare, new Map()), bare, 'without lines the file stays as it is');
  const lines = nameLines(scene);
  assert.equal(lines.size, 2);
  const bytes = fillLines((await new USDZExporter().parseAsync(scene)) as Uint8Array<ArrayBuffer>, lines);

  // stored, not packed, and each file at a multiple of 64 bytes: AR viewers refuse others
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  let files = 0;
  for (let at = 0; view.getUint32(at, true) === 0x04034b50; files++) {
    assert.equal(view.getUint16(at + 8, true), 0, 'stored');
    const start = at + 30 + view.getUint16(at + 26, true) + view.getUint16(at + 28, true);
    assert.equal(start % 64, 0, 'aligned');
    at = start + view.getUint32(at + 18, true);
  }
  assert.equal(files, 2);

  const segmentsIn = (object: ThreeModule.Object3D) => {
    object.updateMatrixWorld(true);
    const found: number[][][] = [];
    object.traverse((part) => {
      if ((part as ThreeModule.LineSegments).isLineSegments) {
        const position = (part as ThreeModule.LineSegments).geometry.getAttribute('position');
        found.push(
          Array.from({ length: position.count }, (_, at) =>
            new THREE.Vector3()
              .fromBufferAttribute(position, at)
              .applyMatrix4(part.matrixWorld)
              .toArray()
              .map((value) => Math.round(value * 1e4) / 1e4 + 0),
          ),
        );
      }
    });
    return found;
  };
  const back = new USDLoader().parse(bytes.slice().buffer as ArrayBuffer);
  assert.deepEqual(segmentsIn(back), segmentsIn(scene));
  let meshes = 0;
  back.traverse((part) => (meshes += (part as ThreeModule.Mesh).isMesh ? 1 : 0));
  assert.equal(meshes, 1, 'the box is still there');

  // curves as other programs write them
  const read = (rows: string) =>
    segmentsIn(new USDLoader().parse(`#usda 1.0\n(\n\tupAxis = "Y"\n)\ndef BasisCurves "C"\n{\n${rows}\n}\n` as never));
  const square = 'point3f[] points = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)]\nint[] curveVertexCounts = [4]';
  const [ring] = read(`uniform token type = "linear"\nuniform token wrap = "periodic"\n${square}`);
  assert.deepEqual(ring.at(-1), [0, 0, 0], 'closed');
  assert.equal(ring.length, 8);
  const [bezier] = read(`uniform token type = "cubic"\nuniform token basis = "bezier"\n${square}`);
  assert.deepEqual(
    [bezier[0], bezier[8], bezier.at(-1)],
    [
      [0, 0, 0],
      [0.75, 0.5, 0],
      [0, 1, 0],
    ],
  );
  for (const basis of ['bspline', 'catmullRom']) {
    const [pinned] = read(`uniform token type = "cubic"\nuniform token basis = "${basis}"\nuniform token wrap = "pinned"\n${square}`);
    assert.deepEqual(
      [pinned[0], pinned.at(-1)],
      [
        [0, 0, 0],
        [0, 1, 0],
      ],
      `${basis} begins and ends at its points`,
    );
  }
  assert.equal(linesOf({ curveVertexCounts: new Array(1001).fill(2), points: new Array(6006).fill(0) }), undefined, 'hair stays out');
  assert.equal(linesOf({ faceVertexCounts: [3], points: [0, 0, 0] }), undefined);
  console.log('usdLines: ok');
} finally {
  await server.close();
}
