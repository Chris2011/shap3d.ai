// Writing the model as an ASCII DXF drawing (R12, which every CAD program reads): each visible edge a LINE in model
// coordinates, in millimetres, on the layer of its tag, or its faces as 3DFACEs with the lines that belong to none. Read back by dxfParse – checked in scripts/checks/dxf.check.mts.
// shortcut: groups and components come out flattened (no BLOCK/INSERT) and colours are the nearest of the 255 that
// R12 knows – write blocks and true colours (AutoCAD 2004) when drawings need them.
import * as THREE from 'three';
import type { Entities } from '../../../core/model';
import { paletteColor, type DxfSegment, type Point3 } from './dxfParse.ts';

/** millimetres per metre – CAD drawings are in mm */
const MM = 1000;

/** a layer name CAD programs accept: none of <>/\":;?*|=` and not empty; untagged lines go on layer 0 */
export const layerName = (tag: string | undefined) =>
  !tag || tag === 'Untagged' ? '0' : tag.replace(/[<>/\\":;?*|=`]/g, '_').trim() || '0';

const number = (value: number) => String(Math.round(value * 1e6) / 1e6);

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

/** the DXF text of these segments and triangles (in drawing units, mm) */
export const dxfText = (segments: DxfSegment[], triangles: DxfTriangle[] = []) => {
  const pairs: (string | number)[] = [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC'];
  pairs.push(0, 'SECTION', 2, 'ENTITIES');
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
  pairs.push(0, 'ENDSEC', 0, 'EOF');
  return pairs.join('\n') + '\n';
};

/** visits what is seen of a model group by group, with the group's place, tag and colour – hidden ones stay out */
const visit = (
  root: Entities,
  hiddenTags: Set<string>,
  each: (entities: Entities, matrix: THREE.Matrix4, tag?: string, material?: string) => void,
) => {
  const walk = (entities: Entities, matrix: THREE.Matrix4, tag?: string, material?: string) => {
    each(entities, matrix, tag, material);
    for (const instance of entities.instances.values()) {
      if (!instance.hidden && !(instance.tag && hiddenTags.has(instance.tag))) {
        walk(instance.definition.entities, matrix.clone().multiply(instance.matrix), instance.tag ?? tag, instance.material ?? material);
      }
    }
  };
  walk(root, new THREE.Matrix4());
};

/**
 * The lines of a model as they are seen: hidden and soft edges, hidden groups and edges on hidden tags stay out; an edge
 * without a tag takes the tag of the group it is in. `onlyLoose`: those of no face.
 */
export const modelSegments = (root: Entities, hiddenTags: Set<string>, onlyLoose = false) => {
  const segments: DxfSegment[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  visit(root, hiddenTags, (entities, matrix, inherited) => {
    for (const edge of entities.edges.values()) {
      const tag = edge.tag ?? inherited;
      if (edge.hidden || edge.soft || (tag && hiddenTags.has(tag)) || (onlyLoose && entities.facesOfEdge(edge.id).length)) {
        continue;
      }
      a.copy(entities.positionOf(edge.start)).applyMatrix4(matrix).multiplyScalar(MM);
      b.copy(entities.positionOf(edge.end)).applyMatrix4(matrix).multiplyScalar(MM);
      segments.push({ start: a.toArray(), end: b.toArray(), layer: layerName(tag) });
    }
  });
  return segments;
};

/** The faces of a model as they are seen, as triangles; `colorOf` tells a material's colour. */
export const modelTriangles = (root: Entities, hiddenTags: Set<string>, colorOf: (material: string) => string | undefined) => {
  const triangles: DxfTriangle[] = [];
  visit(root, hiddenTags, (entities, matrix, inherited, painted) => {
    const isMirrored = matrix.determinant() < 0;
    for (const face of entities.faces.values()) {
      const tag = face.tag ?? inherited;
      if (face.hidden || (tag && hiddenTags.has(tag))) {
        continue;
      }
      const material = face.material ?? painted;
      const look = { layer: layerName(tag), color: material && colorOf(material) };
      const ids = [...face.outer, ...face.holes.flat()];
      const picked = entities.faceTriangles(face).map((corner) => ids[corner]);
      for (let at = 0; at < picked.length; at += 3) {
        const [one, two, three] = picked.slice(at, at + 3);
        const turned = isMirrored ? [one, three, two] : [one, two, three];
        const place = (id: number) => entities.positionOf(id).clone().applyMatrix4(matrix).multiplyScalar(MM).toArray();
        const isInside = (from: number, to: number) => {
          const edge = entities.edgeBetween(from, to);
          return !edge || !!edge.soft || !!edge.hidden;
        };
        triangles.push({
          corners: [place(turned[0]), place(turned[1]), place(turned[2])],
          hidden: [isInside(turned[0], turned[1]), isInside(turned[1], turned[2]), isInside(turned[2], turned[0])],
          ...look,
        });
      }
    }
  });
  return triangles;
};
