import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { lift, lowestOf, readHumanData, readHumanMap, shapeVertices, unpack } from '../src/data.ts';
import { ageOf, targetWeights, valuesOf } from '../src/macro.ts';
import { coveredFaces, fitProxy, parseMhclo, parseMhmat, parseObjMesh } from '../src/proxy.ts';

const asset = (name: string) => readFileSync(new URL(`../assets/${name}`, import.meta.url));
const unpacked = async (name: string) => unpack(new Blob([asset(name)]));

test('.mhclo: header, scales and both kinds of vertex lines', () => {
  const read = parseMhclo(
    'name Test\nobj_file test.obj\nmaterial ../materials/brown.mhmat\nx_scale 5399 11998 1.7412\nverts 0\n14666\n14598 14599 14662 0.6 0.1 0.3 -0.002 0 0.006\ndelete_verts\n1 2\n',
  );
  assert.equal(read.name, 'Test');
  assert.equal(read.objFile, 'test.obj');
  assert.equal(read.material, '../materials/brown.mhmat');
  assert.deepEqual(read.scales.x, [5399, 11998, 1.7412]);
  assert.equal(read.refs.length, 2);
  assert.deepEqual(read.refs[0], { v: [14666, 14666, 14666], w: [1, 0, 0], d: [0, 0, 0] });
  assert.deepEqual(read.refs[1].w, [0.6, 0.1, 0.3]);
  assert.deepEqual(read.deleteVerts, [1, 2]);
  assert.deepEqual(parseMhclo('z_depth 30\ndelete_verts\n5 - 7 9\n').deleteVerts, [5, 6, 7, 9]);
  assert.equal(parseMhclo('z_depth 30\n').zDepth, 30);
});

test('.obj: vertices, faces and their texture coordinates', () => {
  const mesh = parseObjMesh('v 0 0 0\nv 1 0 0\nv 1 1 0\nvt 0 0\nvt 1 0\nvt 1 1\nf 1/1 2/2 3/3\nf 1 2 3\n');
  assert.equal(mesh.vertices.length, 3);
  assert.deepEqual(mesh.faces, [
    [0, 1, 2],
    [0, 1, 2],
  ]);
  assert.deepEqual(mesh.faceUvs, [[0, 0, 1, 0, 1, 1], null]);
});

test('.mhmat: colour, opacity, shininess and pictures', () => {
  const read = parseMhmat(asset('eyes/brown.mhmat').toString('utf8'));
  assert.equal(read.name, 'Eye_brown');
  assert.equal(read.color, '#ffffff');
  assert.equal(read.diffuse, 'brown_eye.png');
  assert.equal(read.transparent, true);
  assert.equal(parseMhmat('diffuseColor 1 0.5 0\nnormalmapTexture skin_normal.png // the bumps\n').color, '#ff8000');
});

test('the eyes sit in the head, both sides alike, and follow a smaller body', async () => {
  const body = readHumanData(await unpacked('makehuman.s3dh'));
  const helpers = readHumanData(await unpacked('helpers.s3dh'));
  const map = readHumanMap(await unpacked('map.s3dh'));
  assert.equal(map.body.length, 13380);
  assert.equal(map.uvs.length, (body.triangles.length / 3) * 6);
  assert.ok(map.uvs.every((value) => value >= -0.01 && value <= 1.01));
  const eyes = parseMhclo(asset('eyes/high-poly.mhclo').toString('utf8'));
  const mesh = parseObjMesh(asset('eyes/high-poly.obj').toString('utf8'));
  assert.equal(eyes.refs.length, mesh.vertices.length);

  const place = (values: Parameters<typeof valuesOf>[0]) => {
    const weights = targetWeights(valuesOf(values));
    const shapedBody = shapeVertices(body, weights);
    const shapedHelpers = shapeVertices(helpers, weights);
    const by = -lowestOf(shapedBody);
    lift(shapedBody, by);
    lift(shapedHelpers, by);
    const where = new Map<number, [number, number, number]>();
    map.body.forEach((old, k) => where.set(old, [shapedBody[k * 3], shapedBody[k * 3 + 1], shapedBody[k * 3 + 2]]));
    map.helpers.forEach((old, k) => where.set(old, [shapedHelpers[k * 3], shapedHelpers[k * 3 + 1], shapedHelpers[k * 3 + 2]]));
    let top = 0;
    for (let k = 2; k < shapedBody.length; k += 3) {
      top = Math.max(top, shapedBody[k]);
    }
    return { points: fitProxy(eyes, (index) => where.get(index)), top };
  };
  const grown = place({});
  const zs = grown.points.map(([, , z]) => z);
  const xs = grown.points.map(([x]) => x);
  // eyes a little below the top of the head, one each side, in front (−y)
  const middle = (Math.min(...zs) + Math.max(...zs)) / 2;
  assert.ok(middle > grown.top - 0.2 && middle < grown.top - 0.05, `eyes at ${middle}, head top ${grown.top}`);
  assert.ok(Math.min(...xs) < -0.02 && Math.max(...xs) > 0.02);
  assert.ok(Math.abs(Math.min(...xs) + Math.max(...xs)) < 0.01);
  assert.ok(Math.max(...zs) - Math.min(...zs) < 0.05);
  const child = place({ age: ageOf(6) });
  const childMiddle = (Math.min(...child.points.map(([, , z]) => z)) + Math.max(...child.points.map(([, , z]) => z))) / 2;
  assert.ok(childMiddle < middle - 0.3 && childMiddle > child.top - 0.2);
});

test('the tights hang on the body: close to it, and with it when it grows heavier', async () => {
  const body = readHumanData(await unpacked('makehuman.s3dh'));
  const map = readHumanMap(await unpacked('map.s3dh'));
  assert.ok(map.tights.length > 2000);
  assert.ok(map.tights.every(({ weights }) => Math.abs(weights[0] + weights[1] + weights[2] - 1) < 1e-4));
  const hang = (values: Parameters<typeof valuesOf>[0]) => {
    const shaped = shapeVertices(body, targetWeights(valuesOf(values)));
    return map.tights.map(({ corners, weights, offset }) =>
      [0, 1, 2].map((axis) => offset[axis] + corners.reduce((sum, corner, k) => sum + shaped[corner * 3 + axis] * weights[k], 0)),
    );
  };
  const plain = hang({});
  const heavy = hang({ weight: 1 });
  // the hips: the band 0.85 … 0.95 m up, the arms (far out sideways) left out – lifted like the body (feet on z = 0)
  const lowest = (values: Parameters<typeof valuesOf>[0]) => {
    const shaped = shapeVertices(body, targetWeights(valuesOf(values)));
    return lowestOf(shaped);
  };
  const plainLowest = lowest({}),
    heavyLowest = lowest({ weight: 1 });
  const widthOf = (points: number[][], floor: number) => {
    const band = points.filter(([x, , z]) => z - floor > 0.85 && z - floor < 0.95 && Math.abs(x) < 0.3);
    return Math.max(...band.map(([x]) => x)) - Math.min(...band.map(([x]) => x));
  };
  assert.ok(
    widthOf(heavy, heavyLowest) > widthOf(plain, plainLowest) + 0.02,
    `${widthOf(plain, plainLowest)} → ${widthOf(heavy, heavyLowest)}`,
  );
  assert.ok(map.tights.every(({ offset }) => Math.hypot(...offset) < 0.03));
});

test('a proxy face goes under clothes when a corner hangs mostly on a covered base vertex', () => {
  const proxy = parseMhclo('name VeryLowPoly\nobj_file x.obj\nverts 0\n10 11 12 0.7 0.2 0.1 0 0 0\n20 21 22 0.1 0.8 0.1 0 0 0\n30\n');
  const faces = [
    [0, 1, 2],
    [1, 2, 0],
    [2, 2, 2],
  ];
  assert.deepEqual([...coveredFaces(proxy, faces, new Set([10]))], [0, 1]);
  assert.deepEqual([...coveredFaces(proxy, faces, new Set([12, 22]))], []);
  assert.deepEqual([...coveredFaces(proxy, faces, new Set([30]))], [0, 1, 2]);
  assert.equal(coveredFaces(proxy, faces, new Set()).size, 0);
});
