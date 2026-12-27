// A picture or a gradient a file brought along stays where it is when faces are joined, cut, pushed, copied and painted over. Run:
// node --experimental-strip-types scripts/checks/faceUv.check.mts
import assert from 'node:assert/strict';
import { createServer } from 'vite';
import type * as ModelModule from '../../src/core/model.ts';
import type * as JobsModule from '../../src/scripting/meshJobs.ts';
import type * as MeshModule from '../../src/scripting/mesh.ts';
import type * as PreparedModule from '../../src/scripting/preparedMesh.ts';

const server = await createServer({ configFile: false, server: { middlewareMode: true }, logLevel: 'error', appType: 'custom' });
const load = <T,>(path: string) => server.ssrLoadModule(path) as Promise<T>;
try {
  const { Entities, paintFace } = await load<typeof ModelModule>('/src/core/model.ts');
  const { doMeshJob } = await load<typeof JobsModule>('/src/scripting/meshJobs.ts');
  const { packEntities, unpackInto } = await load<typeof PreparedModule>('/src/scripting/preparedMesh.ts');

  /** a wall 2 × 1 m in x and z as two triangles; `place` says where the picture lies */
  const wall = async (
    place: (x: number, z: number, triangle: number) => [number, number],
    tint?: (x: number, z: number) => number[],
    second?: (x: number, z: number) => [number, number],
  ) => {
    const corners = [
      [0, 0],
      [2, 0],
      [2, 1],
      [0, 0],
      [2, 1],
      [0, 1],
    ];
    const [mesh] = await doMeshJob({
      kind: 'triangles',
      materialNames: ['photo'],
      groups: [
        {
          positions: Float64Array.from(corners.flatMap(([x, z]) => [x, 0, z])),
          materials: Int32Array.from([0, 0]),
          uvs: Float32Array.from(corners.flatMap(([x, z], corner) => place(x, z, Math.floor(corner / 3)))),
          ...(second && { uvs2: Float32Array.from(corners.flatMap(([x, z]) => second(x, z))) }),
          ...(tint && { colors: Float32Array.from(corners.flatMap(([x, z]) => tint(x, z))) }),
        },
      ],
    });
    const entities = new Entities();
    unpackInto(entities, mesh);
    return entities;
  };
  type Wall = Awaited<ReturnType<typeof wall>>;
  const turned = (x: number, z: number): [number, number] => [0.1 + z * 0.5, 0.9 - x * 0.25];
  /** every face in the wall's plane (moved to y) shows the picture where `turned` says */
  const inPlace = (entities: Wall, y = 0) => {
    let seen = 0;
    for (const face of entities.faces.values()) {
      const points = [...face.outer, ...face.holes.flat()].map((vertex) => entities.positionOf(vertex));
      if (!points.every((point) => Math.abs(point.y - y) < 1e-9)) {
        continue;
      }
      seen++;
      assert.equal(face.uv?.length, points.length * 2, 'a place for every corner');
      points.forEach((point, corner) => {
        const [u, v] = turned(point.x, point.z);
        assert.ok(Math.abs(face.uv![corner * 2] - u) < 1e-5 && Math.abs(face.uv![corner * 2 + 1] - v) < 1e-5, 'the same picture');
      });
    }
    return seen;
  };

  // two triangles with one picture become one face, also through the worker's arrays
  const whole = await wall(turned);
  assert.equal(whole.faces.size, 1);
  assert.equal(inPlace(whole), 1);

  // an atlas: each triangle has its own part of the picture, they stay two
  const atlas = await wall((x, z, triangle) => [x * 0.1 + triangle * 0.5, z * 0.1]);
  assert.equal(atlas.faces.size, 2);
  assert.ok([...atlas.faces.values()].every((face) => face.uv?.length === 6));

  // a triangle without a picture has none
  assert.ok([...(await wall(() => [NaN, NaN])).faces.values()].every((face) => !face.uv));

  // a point on an edge, then a window drawn into the wall and pushed
  whole.addPointOnEdges(
    whole
      .positionOf([...whole.faces.values()][0].outer[0])
      .clone()
      .set(0.5, 0, 0),
  );
  assert.equal(inPlace(whole), 1);
  const at = (x: number, z: number) =>
    whole
      .positionOf([...whole.faces.values()][0].outer[0])
      .clone()
      .set(x, 0, z);
  whole.addLoop([at(0.5, 0.25), at(1, 0.25), at(1, 0.75), at(0.5, 0.75)]);
  assert.equal(whole.faces.size, 2);
  assert.equal(inPlace(whole), 2);
  const copy = new Entities();
  unpackInto(copy, packEntities(whole));
  assert.equal(inPlace(copy), 2);
  const window = [...whole.faces.values()].find((face) => !face.holes.length)!;
  whole.pushPull(window.id, -0.1);
  assert.equal(inPlace(whole), 1, 'the wall around it');
  const depth = whole.positionOf([...whole.faces.values()].find((face) => face.uv && !face.holes.length)!.outer[0]).y;
  assert.ok(Math.abs(Math.abs(depth) - 0.1) < 1e-9);
  assert.equal(inPlace(whole, depth), 1, 'the pushed part takes its picture along');

  // a second set runs along through all of it: joined, cut, copied, turned round, painted over
  const over = (x: number, z: number): [number, number] => [x * 0.5, 1 - z];
  const twice = await wall(turned, undefined, over);
  const secondInPlace = () => {
    for (const face of twice.faces.values()) {
      const points = [...face.outer, ...face.holes.flat()].map((vertex) => twice.positionOf(vertex));
      const wanted = points.flatMap((point) => over(point.x, point.z));
      assert.equal(face.uv2?.length, wanted.length);
      assert.ok(
        face.uv2!.every((value, k) => Math.abs(value - wanted[k]) < 1e-5),
        'the second set',
      );
    }
    return inPlace(twice);
  };
  assert.equal(secondInPlace(), 1);
  twice.addLoop([at(0.5, 0.25), at(1, 0.25), at(1, 0.75), at(0.5, 0.75)]);
  assert.equal(secondInPlace(), 2);
  [...twice.faces.values()].forEach((face) => twice.reverseFace(face));
  assert.equal(secondInPlace(), 2);
  const twiceCopy = new Entities();
  unpackInto(twiceCopy, packEntities(twice));
  const uv2s = (entities: Wall) => [...entities.faces.values()].map(({ uv2 }) => uv2!.map((value) => value.toFixed(4)));
  assert.deepEqual(uv2s(twiceCopy), uv2s(twice));
  const [once] = twice.faces.values();
  paintFace(once, 'brick');
  assert.ok(!once.uv2);

  // a mesh from a script or a plugin keeps its corners and takes `vt` lines
  // a small triangle of a fine mesh (0.03 × 1.5 mm, as at the pole of a sphere) is kept – a lost one leaves a hole whose rim shows
  const [small] = await doMeshJob({
    kind: 'triangles',
    materialNames: [],
    groups: [
      {
        positions: Float64Array.from([0, 0, 0, 0.00003, 0, 0, 0, 0.0015, 0]),
        materials: Int32Array.from([-1]),
        uvs: new Float32Array(6).fill(NaN),
      },
    ],
  });
  const kept = new Entities();
  unpackInto(kept, small);
  assert.equal(kept.faces.size, 1, 'small triangle kept');

  const { buildMesh, parseObj } = await load<typeof MeshModule>('/src/scripting/mesh.ts');
  const obj = parseObj('v 0 0 0\nv 2 0 0\nv 2 0 1\nv 0 0 1\nvt 0 0\nvt 1 0\nvt 1 1\nvt 0 1\nf 1/1 2/2 3/-2\nf 1/1/9 3/3/9 4/4/9\nf 1 2 4');
  assert.deepEqual(obj.uvs, [[0, 0, 1, 0, 1, 1], [0, 0, 1, 1, 0, 1], null]);
  const made = new Entities();
  buildMesh(made, { ...obj, faces: obj.faces.slice(0, 2) }, { yUp: false });
  assert.equal(made.faces.size, 2);

  // colours per point: two flat faces of one plain colour join
  const tinted = parseObj('v 0 0 0 1 0 0\nv 1 0 0 1 0 0\nv 1 1 0 1 0 0\nv 0 1 0 1 0 0\nv 2 0 0\nf 1 2 3\nf 1 3 4\nf 2 5 3');
  assert.deepEqual(tinted.materials, ['#ff0000', '#ff0000', null]);
  assert.equal(tinted.colors, undefined);
  const joined = new Entities();
  buildMesh(joined, { ...tinted, faces: tinted.faces.slice(0, 2) }, { yUp: false });
  assert.deepEqual(
    [...joined.faces.values()].map((face) => face.material),
    ['#ff0000'],
  );

  // a gradient: each corner keeps its colour (linear), the face has their mean as its plain colour
  const faded = parseObj('v 0 0 0 1 0 0\nv 1 0 0 0 0 1\nv 1 1 0 0 0 1\nf 1 2 3');
  assert.deepEqual(faded.colors, [[1, 0, 0, 0, 0, 1, 0, 0, 1]]);
  assert.match(faded.materials![0]!, /^#[0-9a-f]{6}$/);
  const shaded = new Entities();
  buildMesh(shaded, faded, { yUp: false });
  assert.deepEqual([...shaded.faces.values()][0].colors, faded.colors![0]);

  // the gradient runs on over both triangles of a wall: one face – cut, copied, turned round and joined again, every
  // corner keeps the colour of its place
  const gradient = (x: number, z: number) => [0.1 + x * 0.3, z * 0.5, 0.4];
  const sky = await wall(() => [NaN, NaN], gradient);
  const inColour = (entities: Wall) => {
    for (const face of entities.faces.values()) {
      const points = [...face.outer, ...face.holes.flat()].map((vertex) => entities.positionOf(vertex));
      assert.equal(face.colors?.length, points.length * 3, 'a colour for every corner');
      points.forEach((point, corner) =>
        gradient(point.x, point.z).forEach((part, k) => assert.ok(Math.abs(face.colors![corner * 3 + k] - part) < 1e-5, 'the same colour')),
      );
    }
    return entities.faces.size;
  };
  assert.equal(inColour(sky), 1);
  sky.addPointOnEdges(at(0.5, 0));
  assert.equal(inColour(sky), 1);
  sky.addLoop([at(0.5, 0.25), at(1, 0.25), at(1, 0.75), at(0.5, 0.75)]);
  assert.equal(inColour(sky), 2);
  [...sky.faces.values()].forEach((face) => sky.reverseFace(face));
  assert.equal(inColour(sky), 2);
  const skyCopy = new Entities();
  unpackInto(skyCopy, packEntities(sky));
  assert.equal(inColour(skyCopy), 2);
  const pane = [...sky.faces.values()].find((face) => !face.holes.length)!;
  sky.eraseEdge(sky.faceEdges(pane)[0].id);
  assert.equal(inColour(sky), 1, 'joined again');
  const [skyFace] = sky.faces.values();
  paintFace(skyFace, 'brick');
  assert.ok(!skyFace.colors);

  // another material does not take the place of the old picture
  const [wallFace] = whole.faces.values();
  paintFace(wallFace, wallFace.material);
  assert.ok(wallFace.uv);
  paintFace(wallFace, 'brick');
  assert.ok(!wallFace.uv && wallFace.material === 'brick');
} finally {
  await server.close();
}
console.log('face uv ok');
