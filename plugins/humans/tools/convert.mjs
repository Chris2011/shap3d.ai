#!/usr/bin/env node
/**
 * Turns MakeHuman's base mesh and targets (CC0, github.com/makehumancommunity/makehuman) into the compact files the
 * plugin reads. Run once after a sparse checkout of that repository (in Git Bash prefix the last line with
 * MSYS_NO_PATHCONV=1, or it bends the paths):
 *
 *   git clone --depth 1 --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman.git mh
 *   git -C mh sparse-checkout set --no-cone /makehuman/data/3dobjs/base.obj '/makehuman/data/targets/**' \
 *     '!/makehuman/data/targets/expression/**' '/makehuman/data/modifiers/**' \\
 *     '/makehuman/data/eyes/**' /makehuman/data/rigs/default.mhskel /makehuman/data/rigs/default_weights.mhw \\
 *     /makehuman/data/poseunits/face-poseunits.bvh /makehuman/data/poseunits/face-poseunits.json
 *   node tools/convert.mjs mh
 *
 * It writes
 *   assets/makehuman.s3dh – the base mesh and the 348 macro targets (gender, age, muscle, weight, height, proportions,
 *                           origins)
 *   assets/details.s3dh   – the targets of the detail sliders: face, torso, arms and legs, breast, measures, body
 *                           shapes and asymmetry, named "<folder>/<file>" (e.g. "head/head-age-decr")
 *   src/sliders.json      – those sliders by tab and group, as MakeHuman's slider files list them, with their labels
 *   assets/helpers.s3dh   – the helper meshes clothes and body parts are fitted to (tights, skirt, eyes, eyelashes, teeth,
 *                           tongue, hair, genitals): their vertices and every target restricted to them, layout as below
 *   assets/map.s3dh       – "S3DM", u32 version 2, u32 n, u16 × n MakeHuman numbers of the body's vertices, u32 m,
 *                           u16 × m those of the helpers' vertices, u32 t, f32 × 6 × t texture coordinates of the body's
 *                           triangles (u, v per corner), u32 h, then per vertex of the tights helper: u16 its MakeHuman
 *                           number, u16 × 3 body vertices, f32 × 3 weights, f32 × 3 offset (m) – the tights hug the body,
 *                           so they hang on its nearest triangle instead of carrying every target
 *   assets/rig.s3dh       – MakeHuman's default skeleton and its skin weights as JSON: bones (parents first) as
 *                           [name, parent, head vertices, tail vertices] – each joint the middle of those MakeHuman
 *                           vertices – and per bone the weights as flat [vertex, weight, …] (MakeHuman numbers)
 *   assets/face.s3dh      – the 59 face pose units (data/poseunits/face-poseunits.bvh and .json) as JSON: unit names and
 *                           per unit the turned bones' rotation vectors in radians
 *   assets/eyes/…         – MakeHuman's high-poly eye (.mhclo + .obj) and its brown material, as they are
 *
 * Only the body's vertices are kept (the helpers – joints, tights, hair – come with later steps), numbered anew.
 * Layout (little endian), see src/data.ts:
 *   "S3DH", u32 version, u32 vertices, u32 triangles, u32 targets
 *   f32 × 3 × vertices – metres, Z up, the figure facing −Y (MakeHuman: decimetres, Y up, facing +Z)
 *   u16 × 3 × triangles – the body's quads split in two
 *   per target: u8 name length, name (UTF-8), u32 count, f32 scale, then count × u16 vertex steps (each the gap to
 *   the vertex before), then the offsets / scale as i16 – all low bytes first, then all high bytes (x, y, z after
 *   another), which gzip packs far better
 * The files are gzip inside but not named .gz: servers would send them with Content-Encoding and the browser unpack
 * them first.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parseBvh, rotationVector, turnsAt } from '../src/bvh.ts';

const source = process.argv[2];
if (!source) {
  console.error('usage: node tools/convert.mjs <makehuman checkout>');
  process.exit(1);
}
const data = join(source, 'makehuman', 'data');
const here = join(dirname(fileURLToPath(import.meta.url)), '..');

/** MakeHuman decimetres, Y up, facing +Z → metres, Z up, facing −Y */
const turn = (x, y, z) => [x / 10, -z / 10, y / 10];

// ---- the base mesh: every vertex (targets count them all), the faces of the body only
const vertices = [];
const triangles = [];
/** texture coordinates of the file, and those of each body triangle's corners */
const textureCoordinates = [];
const triangleUvs = [];
/** the vertices of the helper meshes kept (MakeHuman numbers) */
// the joints' little cubes too: the skeleton's joints are the middles of their vertices
const HELPERS = /^(helper-(?!tights$)|joint-)/;
const helperVertices = new Set();
const tightsVertices = new Set();
let group = '';
for (const line of readFileSync(join(data, '3dobjs', 'base.obj'), 'utf8').split('\n')) {
  const parts = line.trim().split(/\s+/);
  if (parts[0] === 'v') {
    vertices.push(turn(...parts.slice(1, 4).map(Number)));
  } else if (parts[0] === 'vt') {
    textureCoordinates.push([Number(parts[1]), Number(parts[2])]);
  } else if (parts[0] === 'g') {
    group = parts[1] ?? '';
  } else if (parts[0] === 'f' && group === 'body') {
    const corners = parts.slice(1).map((corner) => Number(corner.split('/')[0]) - 1);
    const uvs = parts.slice(1).map((corner) => textureCoordinates[Number(corner.split('/')[1]) - 1] ?? [0, 0]);
    for (let k = 1; k < corners.length - 1; k++) {
      triangles.push([corners[0], corners[k], corners[k + 1]]);
      triangleUvs.push([...uvs[0], ...uvs[k], ...uvs[k + 1]]);
    }
  } else if (parts[0] === 'f' && HELPERS.test(group)) {
    for (const corner of parts.slice(1)) {
      helperVertices.add(Number(corner.split('/')[0]) - 1);
    }
  } else if (parts[0] === 'f' && group === 'helper-tights') {
    for (const corner of parts.slice(1)) {
      tightsVertices.add(Number(corner.split('/')[0]) - 1);
    }
  }
}
// the body's vertices, numbered anew in their order
const used = [...new Set(triangles.flat())].sort((a, b) => a - b);
const renumber = new Map(used.map((old, index) => [old, index]));
const bodyVertices = used.map((old) => vertices[old]);
const bodyTriangles = triangles.map((triangle) => triangle.map((old) => renumber.get(old)));
if (bodyVertices.length > 65535) {
  throw new Error('more vertices than u16 can count');
}

// ---- targets: the offsets of the body vertices they move, quantized per target
const MIN_OFFSET = 5e-5; // 0.05 mm – smaller ones are left out
const readTarget = (path, name, numbering = renumber) => {
  const indices = [];
  const offsets = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (!parts[0] || parts[0].startsWith('#') || parts.length < 4) {
      continue;
    }
    const offset = turn(...parts.slice(1, 4).map(Number));
    const index = numbering.get(Number(parts[0]));
    if (index !== undefined && offset.some((value) => Math.abs(value) >= MIN_OFFSET)) {
      indices.push(index);
      offsets.push(offset);
    }
  }
  let largest = 0;
  for (const offset of offsets) {
    for (const value of offset) {
      largest = Math.max(largest, Math.abs(value));
    }
  }
  // in the order of the vertices, so the steps stay small
  const order = indices.map((_, k) => k).sort((a, b) => indices[a] - indices[b]);
  return {
    name,
    indices: order.map((k) => indices[k]),
    offsets: order.map((k) => offsets[k]),
    scale: largest / 32767 || 1,
  };
};

/** a file of the layout above; without a mesh (0 vertices, 0 triangles) it carries targets only */
const write = (file, meshVertices, meshTriangles, targets) => {
  const size =
    20 +
    meshVertices.length * 12 +
    meshTriangles.length * 6 +
    targets.reduce((sum, target) => sum + 1 + Buffer.byteLength(target.name) + 8 + target.indices.length * 8, 0);
  const buffer = Buffer.alloc(size);
  let at = buffer.write('S3DH', 0, 'ascii');
  for (const value of [1, meshVertices.length, meshTriangles.length, targets.length]) {
    at = buffer.writeUInt32LE(value, at);
  }
  for (const vertex of meshVertices) {
    for (const value of vertex) {
      at = buffer.writeFloatLE(value, at);
    }
  }
  for (const triangle of meshTriangles) {
    for (const value of triangle) {
      at = buffer.writeUInt16LE(value, at);
    }
  }
  for (const { name, indices, offsets, scale } of targets) {
    at = buffer.writeUInt8(Buffer.byteLength(name), at);
    at += buffer.write(name, at, 'utf8');
    at = buffer.writeUInt32LE(indices.length, at);
    at = buffer.writeFloatLE(scale, at);
    indices.forEach((index, k) => {
      at = buffer.writeUInt16LE(index - (k ? indices[k - 1] : 0), at);
    });
    const values = offsets.flatMap((offset) => offset.map((value) => Math.round(value / scale) & 0xffff));
    for (const value of values) {
      at = buffer.writeUInt8(value & 0xff, at);
    }
    for (const value of values) {
      at = buffer.writeUInt8(value >> 8, at);
    }
  }
  if (at !== size) {
    throw new Error(`wrote ${at} of ${size} bytes`);
  }
  mkdirSync(dirname(file), { recursive: true });
  const packed = gzipSync(buffer, { level: 9 });
  writeFileSync(file, packed);
  console.log(
    `${file}: ${meshVertices.length} vertices, ${targets.length} targets – ${(size / 1e6).toFixed(1)} MB, ${(packed.length / 1e6).toFixed(1)} MB packed`,
  );
};

const targetsDir = join(data, 'targets');

// ---- the macro file
const macroDir = join(targetsDir, 'macrodetails');
const macroFiles = [
  ...readdirSync(macroDir).map((name) => ['', name]),
  ...['height', 'proportions'].flatMap((folder) => readdirSync(join(macroDir, folder)).map((name) => [folder, name])),
].filter(([, name]) => name.endsWith('.target'));
write(
  join(here, 'assets', 'makehuman.s3dh'),
  bodyVertices,
  bodyTriangles,
  macroFiles.map(([folder, name]) => readTarget(join(macroDir, folder, name), name.replace(/\.target$/, ''))),
);

// ---- the detail sliders, as MakeHuman's slider files list them (its own macro tab left out – the plugin has that)
const sliderFile = (name) => JSON.parse(readFileSync(join(data, 'modifiers', name), 'utf8'));
/** a label for a slider without one, from its target: "head/head-age-decr|incr" → "Head age" */
const labelOf = (mod) => {
  const name = mod
    .split('/')[1]
    .replace(/-[a-z]+\|[a-z]+$/, '')
    .replace(/^[lr]-/, '')
    .replace(/-/g, ' ');
  return name.charAt(0).toUpperCase() + name.slice(1);
};
const tabs = [];
for (const file of ['modeling_sliders.json', 'measurement_sliders.json', 'bodyshapes_sliders.json']) {
  for (const [tab, { modifiers }] of Object.entries(sliderFile(file))) {
    if (tab === 'Macro modelling') {
      continue;
    }
    tabs.push({
      tab,
      groups: Object.entries(modifiers).map(([groupName, sliders]) => ({
        group: groupName,
        sliders: sliders.map(({ mod, label }) => ({ mod, label: label ?? labelOf(mod) })),
      })),
    });
  }
}
// asymmetry: pairs of targets, left and right, on one slider each
const asym = [
  ...new Set(
    readdirSync(join(targetsDir, 'asym'))
      .filter((name) => /-[lr]\.target$/.test(name))
      .map((name) => name.replace(/-[lr]\.target$/, '')),
  ),
].sort();
tabs.push({
  tab: 'Asymmetry',
  groups: [{ group: 'Asymmetry', sliders: asym.map((stem) => ({ mod: `asym/${stem}-l|r`, label: labelOf(`asym/${stem}-l|r`) })) }],
});

/** the target files a slider stands for: "folder/name-min|max" two, "folder/name" one; the breast's macros all its own */
const filesOf = (mod) => {
  if (mod === 'breast/BreastSize' || mod === 'breast/BreastFirmness') {
    return readdirSync(join(targetsDir, 'breast'))
      .filter((name) => /cup-.*firmness\.target$/.test(name))
      .map((name) => `breast/${name.replace(/\.target$/, '')}`);
  }
  const [folder, name] = mod.split('/');
  const match = name.match(/^(.*)-([a-z]+)\|([a-z]+)$/);
  return match ? [`${folder}/${match[1]}-${match[2]}`, `${folder}/${match[1]}-${match[3]}`] : [mod];
};
const wanted = [...new Set(tabs.flatMap(({ groups }) => groups.flatMap(({ sliders }) => sliders.flatMap(({ mod }) => filesOf(mod)))))];
const missing = wanted.filter((name) => !existsSync(join(targetsDir, `${name}.target`)));
if (missing.length) {
  throw new Error(`missing targets: ${missing.join(', ')}`);
}
write(
  join(here, 'assets', 'details.s3dh'),
  [],
  [],
  wanted.map((name) => readTarget(join(targetsDir, `${name}.target`), name)),
);
writeFileSync(join(here, 'src', 'sliders.json'), JSON.stringify(tabs, null, 2) + '\n');
const count = tabs.reduce((sum, { groups }) => sum + groups.reduce((n, entry) => n + entry.sliders.length, 0), 0);
console.log(`src/sliders.json: ${tabs.length} tabs, ${count} sliders`);

// ---- the helper meshes: their vertices and every target restricted to them
const helperList = [...helperVertices].filter((old) => !renumber.has(old)).sort((a, b) => a - b);
const helperNumbering = new Map(helperList.map((old, index) => [old, index]));
const allTargets = [
  ...macroFiles.map(([folder, name]) => [join(macroDir, folder, name), name.replace(/\.target$/, '')]),
  ...wanted.map((name) => [join(targetsDir, `${name}.target`), name]),
];
write(
  join(here, 'assets', 'helpers.s3dh'),
  helperList.map((old) => vertices[old]),
  [],
  allTargets.map(([path, name]) => readTarget(path, name, helperNumbering)).filter((target) => target.indices.length),
);

// ---- the tights on the body: each vertex on its nearest body triangle (barycentric weights) and the offset from it
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
/** the nearest point of a triangle to p, as weights of its corners (Ericson, Real-Time Collision Detection 5.1.5) */
const closestWeights = (p, a, b, c) => {
  const ab = sub3(b, a),
    ac = sub3(c, a),
    ap = sub3(p, a);
  const d1 = dot3(ab, ap),
    d2 = dot3(ac, ap);
  if (d1 <= 0 && d2 <= 0) {
    return [1, 0, 0];
  }
  const bp = sub3(p, b),
    d3 = dot3(ab, bp),
    d4 = dot3(ac, bp);
  if (d3 >= 0 && d4 <= d3) {
    return [0, 1, 0];
  }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    return [1 - v, v, 0];
  }
  const cp = sub3(p, c),
    d5 = dot3(ab, cp),
    d6 = dot3(ac, cp);
  if (d6 >= 0 && d5 <= d6) {
    return [0, 0, 1];
  }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    return [1 - w, 0, w];
  }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    return [0, 1 - w, w];
  }
  const denom = 1 / (va + vb + vc),
    v = vb * denom,
    w = vc * denom;
  return [1 - v - w, v, w];
};
// body triangles by grid cell of their corners, so each tights vertex looks only nearby
const CELL = 0.03;
const cellKey = (p) => `${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)},${Math.floor(p[2] / CELL)}`;
const byCell = new Map();
bodyTriangles.forEach((triangle, index) => {
  for (const corner of triangle) {
    const key = cellKey(bodyVertices[corner]);
    byCell.set(key, [...(byCell.get(key) ?? []), index]);
  }
});
const tightsList = [...tightsVertices].filter((old) => !renumber.has(old) && !helperVertices.has(old)).sort((a, b) => a - b);
const tightsHangs = tightsList.map((old) => {
  const p = vertices[old];
  const [cx, cy, cz] = p.map((value) => Math.floor(value / CELL));
  let best = null;
  for (let reach = 1; !best && reach < 8; reach++) {
    const seen = new Set();
    for (let x = cx - reach; x <= cx + reach; x++) {
      for (let y = cy - reach; y <= cy + reach; y++) {
        for (let z = cz - reach; z <= cz + reach; z++) {
          for (const index of byCell.get(`${x},${y},${z}`) ?? []) {
            if (seen.has(index)) {
              continue;
            }
            seen.add(index);
            const [a, b, c] = bodyTriangles[index];
            const weights = closestWeights(p, bodyVertices[a], bodyVertices[b], bodyVertices[c]);
            const at = [0, 1, 2].map(
              (k) => weights[0] * bodyVertices[a][k] + weights[1] * bodyVertices[b][k] + weights[2] * bodyVertices[c][k],
            );
            const distance = Math.hypot(...sub3(p, at));
            if (!best || distance < best.distance) {
              best = { corners: [a, b, c], weights, offset: sub3(p, at), distance };
            }
          }
        }
      }
    }
  }
  if (!best) {
    throw new Error(`no body triangle near tights vertex ${old}`);
  }
  return { old, ...best };
});
console.log(
  `tights: ${tightsHangs.length} vertices hung on the body, farthest ${Math.max(...tightsHangs.map((hang) => hang.distance)).toFixed(4)} m`,
);

// ---- the map: MakeHuman's numbers of the kept vertices, the body's texture coordinates and the tights
{
  const size = 4 + 4 + 4 + used.length * 2 + 4 + helperList.length * 2 + 4 + triangleUvs.length * 24 + 4 + tightsHangs.length * 32;
  const buffer = Buffer.alloc(size);
  let at = buffer.write('S3DM', 0, 'ascii');
  at = buffer.writeUInt32LE(2, at);
  at = buffer.writeUInt32LE(used.length, at);
  for (const old of used) {
    at = buffer.writeUInt16LE(old, at);
  }
  at = buffer.writeUInt32LE(helperList.length, at);
  for (const old of helperList) {
    at = buffer.writeUInt16LE(old, at);
  }
  at = buffer.writeUInt32LE(triangleUvs.length, at);
  for (const uvs of triangleUvs) {
    for (const value of uvs) {
      at = buffer.writeFloatLE(value, at);
    }
  }
  at = buffer.writeUInt32LE(tightsHangs.length, at);
  for (const { old, corners, weights, offset } of tightsHangs) {
    at = buffer.writeUInt16LE(old, at);
    for (const corner of corners) {
      at = buffer.writeUInt16LE(corner, at);
    }
    for (const value of [...weights, ...offset]) {
      at = buffer.writeFloatLE(value, at);
    }
  }
  if (at !== size) {
    throw new Error(`map: wrote ${at} of ${size} bytes`);
  }
  writeFileSync(join(here, 'assets', 'map.s3dh'), gzipSync(buffer, { level: 9 }));
  console.log(
    `map.s3dh: ${used.length} body and ${helperList.length} helper vertices, ${triangleUvs.length} triangles with texture coordinates`,
  );
}

// ---- the eyes as MakeHuman has them
mkdirSync(join(here, 'assets', 'eyes'), { recursive: true });
for (const file of ['high-poly/high-poly.mhclo', 'high-poly/high-poly.obj', 'materials/brown.mhmat', 'materials/brown_eye.png']) {
  writeFileSync(join(here, 'assets', 'eyes', file.split('/').pop()), readFileSync(join(data, 'eyes', file)));
}
console.log('assets/eyes: high-poly eyes, brown material');

// ---- the skeleton and its weights: joints on vertices the plugin keeps (body or helpers), so they follow every slider
{
  const skeleton = JSON.parse(readFileSync(join(data, 'rigs', 'default.mhskel'), 'utf8'));
  const { weights } = JSON.parse(readFileSync(join(data, 'rigs', 'default_weights.mhw'), 'utf8'));
  const kept = (old) => renumber.has(old) || helperNumbering.has(old);
  const order = [];
  const visit = (name) => {
    if (!order.includes(name)) {
      const parent = skeleton.bones[name].parent;
      if (parent) {
        visit(parent);
      }
      order.push(name);
    }
  };
  Object.keys(skeleton.bones).sort().forEach(visit);
  const bones = order.map((name) => {
    const bone = skeleton.bones[name];
    const [head, tail] = [skeleton.joints[bone.head], skeleton.joints[bone.tail]];
    const lost = [...head, ...tail].filter((old) => !kept(old));
    if (lost.length) {
      throw new Error(`rig: joint vertices of ${name} not kept: ${lost.slice(0, 5).join(', ')}`);
    }
    return [name, bone.parent ?? null, head, tail];
  });
  const flat = Object.fromEntries(Object.entries(weights).map(([name, list]) => [name, list.flat()]));
  writeFileSync(join(here, 'assets', 'rig.s3dh'), gzipSync(Buffer.from(JSON.stringify({ bones, weights: flat })), { level: 9 }));
  console.log(`rig.s3dh: ${bones.length} bones, ${Object.keys(flat).length} with skin weights`);
}

// ---- the face pose units: per unit (a frame of the BVH after the rest frame) the bones it turns, as rotation vectors
{
  const { framemapping } = JSON.parse(readFileSync(join(data, 'poseunits', 'face-poseunits.json'), 'utf8'));
  const bvh = parseBvh(readFileSync(join(data, 'poseunits', 'face-poseunits.bvh'), 'utf8'));
  const units = framemapping.slice(1);
  const poses = units.map((_, k) => {
    const pose = {};
    turnsAt(bvh, k + 1).forEach((turn, joint) => {
      const vector = rotationVector(turn).map((value) => Math.round(value * 1e5) / 1e5);
      if (vector.some((value) => Math.abs(value) > 1e-4)) {
        pose[bvh.joints[joint].name] = vector;
      }
    });
    return pose;
  });
  writeFileSync(join(here, 'assets', 'face.s3dh'), gzipSync(Buffer.from(JSON.stringify({ units, poses })), { level: 9 }));
  console.log(`face.s3dh: ${units.length} face pose units`);
}
