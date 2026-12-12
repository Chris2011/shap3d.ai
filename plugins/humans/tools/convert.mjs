#!/usr/bin/env node
/**
 * Turns MakeHuman's base mesh and targets (CC0, github.com/makehumancommunity/makehuman) into the compact files the
 * plugin reads. Run once after a sparse checkout of that repository (in Git Bash prefix the last line with
 * MSYS_NO_PATHCONV=1, or it bends the paths):
 *
 *   git clone --depth 1 --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman.git mh
 *   git -C mh sparse-checkout set --no-cone /makehuman/data/3dobjs/base.obj '/makehuman/data/targets/**' \
 *     '!/makehuman/data/targets/expression/**' '/makehuman/data/modifiers/**'
 *   node tools/convert.mjs mh
 *
 * It writes
 *   assets/makehuman.s3dh – the base mesh and the 348 macro targets (gender, age, muscle, weight, height, proportions,
 *                           origins)
 *   assets/details.s3dh   – the targets of the detail sliders: face, torso, arms and legs, breast, measures, body
 *                           shapes and asymmetry, named "<folder>/<file>" (e.g. "head/head-age-decr")
 *   src/sliders.json      – those sliders by tab and group, as MakeHuman's slider files list them, with their labels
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
let group = '';
for (const line of readFileSync(join(data, '3dobjs', 'base.obj'), 'utf8').split('\n')) {
  const parts = line.trim().split(/\s+/);
  if (parts[0] === 'v') {
    vertices.push(turn(...parts.slice(1, 4).map(Number)));
  } else if (parts[0] === 'g') {
    group = parts[1] ?? '';
  } else if (parts[0] === 'f' && group === 'body') {
    const corners = parts.slice(1).map((corner) => Number(corner.split('/')[0]) - 1);
    for (let k = 1; k < corners.length - 1; k++) {
      triangles.push([corners[0], corners[k], corners[k + 1]]);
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
const readTarget = (path, name) => {
  const indices = [];
  const offsets = [];
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const parts = line.trim().split(/\s+/);
    if (!parts[0] || parts[0].startsWith('#') || parts.length < 4) {
      continue;
    }
    const offset = turn(...parts.slice(1, 4).map(Number));
    const index = renumber.get(Number(parts[0]));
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
writeFileSync(join(here, 'src', 'sliders.json'), JSON.stringify(tabs, null, 1) + '\n');
const count = tabs.reduce((sum, { groups }) => sum + groups.reduce((n, entry) => n + entry.sliders.length, 0), 0);
console.log(`src/sliders.json: ${tabs.length} tabs, ${count} sliders`);
