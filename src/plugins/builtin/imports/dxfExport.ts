// Writing the model as an ASCII DXF drawing (R12, which every CAD program reads), in millimetres: each visible edge a LINE
// in model coordinates on the layer of its tag, or its faces as 3DFACEs with the lines that belong to none, groups and
// components as blocks. Read back by dxfParse – checked in scripts/checks/dxf.check.mts.
// shortcut: colours are the nearest of the 255 that R12 knows, and a component painted from outside in two colours is two
// blocks – write true colours (AutoCAD 2004) and "colour by block" when drawings need them.
import * as THREE from 'three';
import type { Definition, Entities } from '../../../core/model';
import { paletteColor, planeAxes, type DxfInsert, type DxfSegment, type Point3 } from './dxfParse.ts';

/** millimetres per metre – CAD drawings are in mm */
const MM = 1000;

/** a layer name CAD programs accept: none of <>/\":;?*|=` and not empty; untagged lines go on layer 0 */
export const layerName = (tag: string | undefined) =>
  !tag || tag === 'Untagged' ? '0' : tag.replace(/[<>/\\":;?*|=`]/g, '_').trim() || '0';

const number = (value: number) => String(Math.round(value * 1e6) / 1e6);
/** directions and scales: what they are off by grows with the size of the block */
const exact = (value: number) => Math.round(value * 1e12) / 1e12;

/** a triangle of a face; `hidden` are its sides that are no edge to be seen, each after the corner it starts at */
export interface DxfTriangle {
  corners: [Point3, Point3, Point3];
  hidden: [boolean, boolean, boolean];
  layer: string;
  color?: string;
}

/** red, green and blue of #rrggbb, 0 … 255 */
const partsOf = (color: string) => [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
const isGrey = (parts: number[]) => Math.max(...parts) - Math.min(...parts) < 10;
// 7 is white or black, as the background asks
const PALETTE = Array.from({ length: 255 }, (_, k) => k + 1).flatMap((index) => {
  const color = paletteColor(index);
  return color ? [{ index, parts: partsOf(color) }] : [];
});
const nearest = new Map<string, number>();
/** the number of the palette's colour that comes closest to #rrggbb – a grey one for a grey, black would be a dark red */
export const paletteIndex = (color: string) => {
  let index = nearest.get(color);
  if (index === undefined) {
    const wanted = partsOf(color);
    const away = ({ parts }: { parts: number[] }) => parts.reduce((sum, part, k) => sum + (part - wanted[k]) ** 2, 0);
    const choice = isGrey(wanted) ? PALETTE.filter(({ parts }) => isGrey(parts)) : PALETTE;
    index = choice.reduce((best, entry) => (away(entry) < away(best) ? entry : best)).index;
    nearest.set(color, index);
  }
  return index;
};

const UP: Point3 = [0, 0, 1];

/** what a drawing or one of its blocks holds, in drawing units (mm) */
export interface DxfContent {
  segments: DxfSegment[];
  triangles?: DxfTriangle[];
  inserts?: DxfInsert[];
}

/** the DXF text of a drawing and its blocks – each after those it holds */
export const dxfText = (drawing: DxfContent, blocks: (DxfContent & { name: string })[] = []) => {
  const pairs: (string | number)[] = [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC'];
  const write = ({ segments, triangles = [], inserts = [] }: DxfContent) => {
    for (const { start, end, layer } of segments) {
      pairs.push(0, 'LINE', 8, layer, 10, number(start[0]), 20, number(start[1]), 30, number(start[2]));
      pairs.push(11, number(end[0]), 21, number(end[1]), 31, number(end[2]));
    }
    for (const { corners, hidden, layer, color } of triangles) {
      pairs.push(0, '3DFACE', 8, layer);
      if (color) {
        pairs.push(62, paletteIndex(color));
      }
      // a triangle is a square whose last two corners are one
      [...corners, corners[2]].forEach(([x, y, z], k) => pairs.push(10 + k, number(x), 20 + k, number(y), 30 + k, number(z)));
      pairs.push(70, (hidden[0] ? 1 : 0) + (hidden[1] ? 2 : 0) + (hidden[2] ? 8 : 0));
    }
    for (const { block, at, scale, rotation, up = UP, layer } of inserts) {
      // the point is told along the axes of the block's plane
      const [x, y, z] = planeAxes(up).map((axis) => axis.reduce((sum, part, k) => sum + part * at[k], 0));
      pairs.push(0, 'INSERT', 8, layer, 2, block, 10, number(x), 20, number(y), 30, number(z));
      pairs.push(41, scale[0], 42, scale[1], 43, scale[2], 50, rotation, 210, up[0], 220, up[1], 230, up[2]);
    }
  };
  if (blocks.length) {
    pairs.push(0, 'SECTION', 2, 'BLOCKS');
    for (const block of blocks) {
      pairs.push(0, 'BLOCK', 8, 0, 2, block.name, 70, 0, 10, 0, 20, 0, 30, 0, 3, block.name);
      write(block);
      pairs.push(0, 'ENDBLK', 8, 0);
    }
    pairs.push(0, 'ENDSEC');
  }
  pairs.push(0, 'SECTION', 2, 'ENTITIES');
  write(drawing);
  pairs.push(0, 'ENDSEC', 0, 'EOF');
  return pairs.join('\n') + '\n';
};

/** the edges of one group that are seen, placed by `matrix`; `inherited`: the tag of those without; `onlyLoose`: those of no face */
const segmentsOf = (entities: Entities, matrix: THREE.Matrix4, hiddenTags: Set<string>, inherited?: string, onlyLoose = false) => {
  const segments: DxfSegment[] = [];
  const place = (id: number) => entities.positionOf(id).clone().applyMatrix4(matrix).multiplyScalar(MM).toArray();
  for (const edge of entities.edges.values()) {
    const tag = edge.tag ?? inherited;
    if (edge.hidden || edge.soft || (tag && hiddenTags.has(tag)) || (onlyLoose && entities.facesOfEdge(edge.id).length)) {
      continue;
    }
    segments.push({ start: place(edge.start), end: place(edge.end), layer: layerName(tag) });
  }
  return segments;
};

/**
 * The lines of a model as they are seen, without its groups: hidden and soft edges, hidden groups and edges on hidden
 * tags stay out; an edge without a tag takes the tag of the group it is in.
 */
export const modelSegments = (root: Entities, hiddenTags: Set<string>) => {
  const walk = (entities: Entities, matrix: THREE.Matrix4, inherited?: string): DxfSegment[] => {
    const segments = segmentsOf(entities, matrix, hiddenTags, inherited);
    for (const { hidden, tag, definition, matrix: place } of entities.instances.values()) {
      if (!hidden && !(tag && hiddenTags.has(tag))) {
        // one by one: a big group is more than a call takes arguments
        walk(definition.entities, matrix.clone().multiply(place), tag ?? inherited).forEach((segment) => segments.push(segment));
      }
    }
    return segments;
  };
  return walk(root, new THREE.Matrix4());
};

/** the faces of one group that are seen, as triangles placed by `matrix`; `painted`: the material of those without */
const trianglesOf = (
  entities: Entities,
  matrix: THREE.Matrix4,
  hiddenTags: Set<string>,
  colorOf: (material: string) => string | undefined,
  painted?: string,
) => {
  const triangles: DxfTriangle[] = [];
  const isMirrored = matrix.determinant() < 0;
  const place = (id: number) => entities.positionOf(id).clone().applyMatrix4(matrix).multiplyScalar(MM).toArray();
  const isInside = (from: number, to: number) => {
    const edge = entities.edgeBetween(from, to);
    return !edge || !!edge.soft || !!edge.hidden;
  };
  for (const face of entities.faces.values()) {
    if (face.hidden || (face.tag && hiddenTags.has(face.tag))) {
      continue;
    }
    const material = face.material ?? painted;
    const look = { layer: layerName(face.tag), color: material && colorOf(material) };
    const ids = [...face.outer, ...face.holes.flat()];
    const picked = entities.faceTriangles(face).map((corner) => ids[corner]);
    for (let at = 0; at < picked.length; at += 3) {
      const [one, two, three] = picked.slice(at, at + 3);
      const [a, b, c] = isMirrored ? [one, three, two] : [one, two, three];
      triangles.push({ corners: [place(a), place(b), place(c)], hidden: [isInside(a, b), isInside(b, c), isInside(c, a)], ...look });
    }
  }
  return triangles;
};

/** where an insert has to put a block for `matrix` – null when it slants the block, which an insert cannot say */
export const insertPlace = (matrix: THREE.Matrix4): Pick<DxfInsert, 'at' | 'scale' | 'rotation' | 'up'> | null => {
  const axes = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()] as const;
  matrix.extractBasis(...axes);
  const [x, y, z] = axes;
  const scale: Point3 = [x.length(), y.length(), z.length()];
  axes.forEach((axis) => axis.normalize());
  if (Math.min(...scale) < 1e-9 || Math.max(Math.abs(x.dot(y)), Math.abs(y.dot(z)), Math.abs(z.dot(x))) > 1e-6) {
    return null;
  }
  if (matrix.determinant() < 0) {
    scale[0] *= -1;
    x.negate();
  }
  const up = z.toArray().map(exact) as Point3;
  const [across, along] = planeAxes(up).map((axis) => new THREE.Vector3(...axis));
  return {
    at: new THREE.Vector3().setFromMatrixPosition(matrix).multiplyScalar(MM).toArray(),
    scale: scale.map(exact) as Point3,
    rotation: exact((Math.atan2(x.dot(along), x.dot(across)) * 180) / Math.PI),
    up,
  };
};

/**
 * A model as it is seen, with its faces: what lies loose in it, and each group and component as a block that is placed
 * where they are. `colorOf` tells a material's colour.
 */
export const modelBlocks = (root: Entities, hiddenTags: Set<string>, colorOf: (material: string) => string | undefined) => {
  const blocks: (DxfContent & { name: string })[] = [];
  /** the name of each block made – null for one with nothing in it */
  const made = new Map<string, string | null>();
  const taken = new Set<string>();
  const contentOf = (entities: Entities, matrix: THREE.Matrix4, painted?: string): Required<DxfContent> => {
    const inserts: DxfInsert[] = [];
    for (const { hidden, tag, definition, matrix: own, material, name } of entities.instances.values()) {
      if (hidden || (tag && hiddenTags.has(tag))) {
        continue;
      }
      const whole = matrix.clone().multiply(own);
      const place = insertPlace(whole);
      // a slanted one gets a block of its own that holds it as it lies
      const block = blockOf(definition, place ? new THREE.Matrix4() : whole, material ?? painted, name);
      if (block) {
        inserts.push({ block, layer: layerName(tag), ...(place ?? { at: [0, 0, 0], scale: [1, 1, 1], rotation: 0 }) });
      }
    }
    return {
      segments: segmentsOf(entities, matrix, hiddenTags, undefined, true),
      triangles: trianglesOf(entities, matrix, hiddenTags, colorOf, painted),
      inserts,
    };
  };
  const blockOf = (definition: Definition, matrix: THREE.Matrix4, painted: string | undefined, title: string) => {
    const key = [definition.id, painted, ...matrix.elements].join();
    let block = made.get(key);
    if (block === undefined) {
      const content = contentOf(definition.entities, matrix, painted);
      block = null;
      if (content.segments.length || content.triangles.length || content.inserts.length) {
        const wanted = layerName(definition.isComponent ? definition.name : title || definition.name);
        const base = wanted === '0' ? 'Block' : wanted; // i18n-ignore – name in the file
        block = base;
        // CAD programs do not tell capitals from small letters
        for (let count = 2; taken.has(block.toLowerCase()); count++) {
          block = `${base} ${count}`;
        }
        taken.add(block.toLowerCase());
        blocks.push({ name: block, ...content });
      }
      made.set(key, block);
    }
    return block;
  };
  return { drawing: contentOf(root, new THREE.Matrix4()), blocks };
};
