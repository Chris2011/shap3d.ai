// Lines in USD files (`BasisCurves`), which neither three's exporter nor its loader knows: the exporter writes a place
// without content for them, the loader reads one – both are filled here. Checked in scripts/checks/usdLines.check.mts.
import * as THREE from 'three';
import { strFromU8, strToU8, unzipSync, zipSync } from 'three/examples/jsm/libs/fflate.module.js';
import { USDComposer } from 'three/examples/jsm/loaders/usd/USDComposer.js';

/** a curve has no thickness here, but programs that draw it ask for one (metres) */
const WIDTH = 0.001;
/** more curves than this in one object are hair or grass */
const MOST_CURVES = 1000;
/** pieces a curved span is drawn with */
const SPAN_PIECES = 8;

const list = (values: readonly (string | number)[]) => `[${values.join(', ')}]`;
/** numbers as the file writes points: (x, y, z) */
const point = (values: ArrayLike<number>, at: number) => `(${[0, 1, 2].map((k) => Number(values[at * 3 + k].toPrecision(7))).join(', ')})`;

/** names the lines of a scene so that `fillLines` finds them in the file; returns them by name */
export const nameLines = (scene: THREE.Object3D) => {
  const lines = new Map<string, THREE.LineSegments>();
  scene.traverse((object) => {
    if ((object as THREE.LineSegments).isLineSegments) {
      object.name = `Lines_${object.uuid.replace(/-/g, '')}`;
      lines.set(object.name, object as THREE.LineSegments);
    }
  });
  return lines;
};

/** the file of three's exporter with the lines in it */
export const fillLines = (bytes: Uint8Array<ArrayBuffer>, lines: Map<string, THREE.LineSegments>): Uint8Array => {
  if (!lines.size) {
    return bytes;
  }
  const files = unzipSync(bytes);
  // the scene comes first in the archive, as the format wants it
  const [scene] = Object.keys(files);
  let number = 0;
  files[scene] = strToU8(
    strFromU8(files[scene]).replace(/^(\t*)def Xform "(Lines_[0-9a-f]{32})"\n\t*\{\n/gm, (all, pad: string, name: string) => {
      const position = lines.get(name)?.geometry.getAttribute('position');
      if (!position) {
        return all;
      }
      const points = Array.from({ length: position.count }, (_, at) => point(position.array, at));
      const content = [
        'uniform token type = "linear"',
        `int[] curveVertexCounts = ${list(new Array<number>(position.count / 2).fill(2))}`,
        `point3f[] points = ${list(points)}`,
        `float[] widths = [${WIDTH}] (interpolation = "constant")`,
        'color3f[] primvars:displayColor = [(0, 0, 0)]',
      ];
      return `${pad}def BasisCurves "Lines_${++number}"\n${pad}{\n${content.map((row) => `${pad}\t${row}\n`).join('')}`;
    }),
  );
  // every file in a USDZ begins at a multiple of 64 bytes
  let offset = 0;
  const aligned: Record<string, [Uint8Array, { extra?: Record<number, Uint8Array> }]> = {};
  for (const [name, file] of Object.entries(files)) {
    const start = offset + 30 + strToU8(name).length;
    // an extra field has four bytes of its own
    const padding = (64 - ((start + 4) % 64)) % 64;
    aligned[name] = [file, { extra: { 12345: new Uint8Array(padding) } }];
    offset = start + 4 + padding + file.length;
  }
  return zipSync(aligned, { level: 0 });
};

/** the share of four points along a span, by the kind of curve */
const BASES: Record<string, (t: number) => number[]> = {
  bezier: (t) => [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t ** 3],
  bspline: (t) => [(1 - t) ** 3, 3 * t ** 3 - 6 * t * t + 4, 1 + 3 * t + 3 * t * t - 3 * t ** 3, t ** 3].map((part) => part / 6),
  catmullRom: (t) => [
    (-t + 2 * t * t - t ** 3) / 2,
    (2 - 5 * t * t + 3 * t ** 3) / 2,
    (t + 4 * t * t - 3 * t ** 3) / 2,
    (t ** 3 - t * t) / 2,
  ],
};

/** the points along one curve of a `BasisCurves` object */
const curvePoints = (corners: THREE.Vector3[], attributes: Record<string, unknown>): THREE.Vector3[] => {
  const closed = attributes.wrap === 'periodic';
  if (attributes.type === 'linear') {
    return closed ? [...corners, corners[0]] : corners;
  }
  const basis = typeof attributes.basis === 'string' && BASES[attributes.basis] ? attributes.basis : 'bezier';
  let all = corners;
  if (closed) {
    all = [...corners, ...corners.slice(0, basis === 'bezier' ? 1 : 3)];
  } else if (attributes.wrap === 'pinned' && basis !== 'bezier') {
    // it begins and ends at its first and last point
    const beyond = (end: THREE.Vector3, next: THREE.Vector3) => end.clone().multiplyScalar(2).sub(next);
    all = [beyond(corners[0], corners[1]), ...corners, beyond(corners[corners.length - 1], corners[corners.length - 2])];
  }
  const points: THREE.Vector3[] = [];
  for (let first = 0; first + 3 < all.length; first += basis === 'bezier' ? 3 : 1) {
    for (let piece = points.length ? 1 : 0; piece <= SPAN_PIECES; piece++) {
      const shares = BASES[basis](piece / SPAN_PIECES);
      points.push(shares.reduce((sum, share, k) => sum.addScaledVector(all[first + k], share), new THREE.Vector3()));
    }
  }
  return points;
};

/** the curves of a `BasisCurves` object as lines; undefined for other objects, and for hair */
export const linesOf = (attributes: Record<string, unknown>): THREE.LineSegments | undefined => {
  const { curveVertexCounts: counts, points } = attributes as { curveVertexCounts?: ArrayLike<number>; points?: ArrayLike<number> };
  // shortcut: NURBS curves (`order`) stay out – read them when a file has some
  if (!counts?.length || !points || counts.length > MOST_CURVES || attributes.order) {
    return undefined;
  }
  const ends: THREE.Vector3[] = [];
  let first = 0;
  for (const count of Array.from(counts)) {
    const corners = Array.from({ length: count }, (_, at) => new THREE.Vector3().fromArray(points, (first + at) * 3));
    first += count;
    const along = count > 1 ? curvePoints(corners, attributes) : [];
    for (let at = 1; at < along.length; at++) {
      ends.push(along[at - 1], along[at]);
    }
  }
  return ends.length && first * 3 <= points.length ? new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ends)) : undefined;
};

// shortcut: the loader has no place to add kinds of objects, so its method that places each one is wrapped – drop this when three.js reads curves
const place = USDComposer.prototype.applyTransform;
USDComposer.prototype.applyTransform = function (object, fields, attributes = {}) {
  place.call(this, object, fields, attributes);
  const lines = linesOf(attributes);
  if (lines) {
    object.add(lines);
  }
};
