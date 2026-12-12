#!/usr/bin/env node
/**
 * Turns MakeHuman's base mesh and macro targets (CC0, github.com/makehumancommunity/makehuman) into the compact
 * assets/makehuman.s3dh the plugin reads. Run once after a sparse checkout of that repository:
 *
 *   git clone --depth 1 --filter=blob:none --sparse https://github.com/makehumancommunity/makehuman.git mh
 *   git -C mh sparse-checkout set --no-cone /makehuman/data/3dobjs/base.obj '/makehuman/data/targets/macrodetails/**'
 *   node tools/convert.mjs mh
 *
 * Only the body's vertices are kept (the helpers – joints, tights, hair – come with later steps), numbered anew.
 * Layout (little endian), see src/data.ts:
 *   "S3DH", u32 version, u32 vertices, u32 triangles, u32 targets
 *   f32 × 3 × vertices – metres, Z up, the figure facing −Y (MakeHuman: decimetres, Y up, facing +Z)
 *   u16 × 3 × triangles – the body's quads split in two
 *   per target: u8 name length, name (UTF-8), u32 count, f32 scale, then count × u16 vertex steps (each the gap to
 *   the vertex before), then the offsets / scale as i16 – all low bytes first, then all high bytes (x, y, z after
 *   another), which gzip packs far better
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const source = process.argv[2];
if (!source) {
  console.error('usage: node tools/convert.mjs <makehuman checkout>');
  process.exit(1);
}
const data = join(source, 'makehuman', 'data');
// gzip inside, but not named .gz: servers would send it with Content-Encoding and the browser unpack it first
const out = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'makehuman.s3dh');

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

// ---- the macro targets: offsets of the vertices they move, quantized per target
const MIN_OFFSET = 5e-5; // 0.05 mm – smaller ones are left out
const targetsDir = join(data, 'targets', 'macrodetails');
const files = [
  ...readdirSync(targetsDir).map((name) => ['', name]),
  ...['height', 'proportions'].flatMap((folder) => readdirSync(join(targetsDir, folder)).map((name) => [folder, name])),
].filter(([, name]) => name.endsWith('.target'));
const targets = files.map(([folder, name]) => {
  const indices = [];
  const offsets = [];
  for (const line of readFileSync(join(targetsDir, folder, name), 'utf8').split('\n')) {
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
    name: name.replace(/\.target$/, ''),
    indices: order.map((k) => indices[k]),
    offsets: order.map((k) => offsets[k]),
    scale: largest / 32767 || 1,
  };
});

// ---- written out
const size =
  20 +
  bodyVertices.length * 12 +
  bodyTriangles.length * 6 +
  targets.reduce((sum, target) => sum + 1 + Buffer.byteLength(target.name) + 8 + target.indices.length * 8, 0);
const buffer = Buffer.alloc(size);
let at = 0;
buffer.write('S3DH', at, 'ascii');
at += 4;
for (const value of [1, bodyVertices.length, bodyTriangles.length, targets.length]) {
  at = buffer.writeUInt32LE(value, at);
}
for (const vertex of bodyVertices) {
  for (const value of vertex) {
    at = buffer.writeFloatLE(value, at);
  }
}
for (const triangle of bodyTriangles) {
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
mkdirSync(dirname(out), { recursive: true });
const packed = gzipSync(buffer, { level: 9 });
writeFileSync(out, packed);
console.log(
  `${bodyVertices.length} vertices, ${bodyTriangles.length} triangles, ${targets.length} targets – ${(size / 1e6).toFixed(1)} MB, ${(packed.length / 1e6).toFixed(1)} MB packed`,
);
