// Writing the model as an ASCII DXF drawing (R12, which every CAD program reads): each visible edge a LINE in model
// coordinates, in millimetres, on the layer of its tag. Read back by dxfParse – checked in scripts/checks/dxf.check.mts.
// shortcut: groups and components come out flattened (no BLOCK/INSERT) and faces are left out, so a CAD program sees
// the drawing's lines only – write blocks and 3DFACEs when drawings need them.
import * as THREE from 'three';
import type { Entities } from '../../../core/model';
import type { DxfSegment } from './dxfParse';

/** millimetres per metre – CAD drawings are in mm */
const MM = 1000;

/** a layer name CAD programs accept: none of <>/\":;?*|=` and not empty; untagged lines go on layer 0 */
export const layerName = (tag: string | undefined) =>
  !tag || tag === 'Untagged' ? '0' : tag.replace(/[<>/\\":;?*|=`]/g, '_').trim() || '0';

const number = (value: number) => String(Math.round(value * 1e6) / 1e6);

/** the DXF text of these segments (in drawing units, mm) */
export const dxfText = (segments: DxfSegment[]) => {
  const pairs: (string | number)[] = [0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC'];
  pairs.push(0, 'SECTION', 2, 'ENTITIES');
  for (const { start, end, layer } of segments) {
    pairs.push(0, 'LINE', 8, layer, 10, number(start[0]), 20, number(start[1]), 30, number(start[2]));
    pairs.push(11, number(end[0]), 21, number(end[1]), 31, number(end[2]));
  }
  pairs.push(0, 'ENDSEC', 0, 'EOF');
  return pairs.join('\n') + '\n';
};

/**
 * The lines of a model as they are seen: hidden and soft edges, hidden groups and edges on hidden tags stay out; an edge
 * without a tag takes the tag of the group it is in.
 */
export const modelSegments = (root: Entities, hiddenTags: Set<string>) => {
  const segments: DxfSegment[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const walk = (entities: Entities, matrix: THREE.Matrix4, inherited: string | undefined) => {
    for (const edge of entities.edges.values()) {
      const tag = edge.tag ?? inherited;
      if (edge.hidden || edge.soft || (tag && hiddenTags.has(tag))) {
        continue;
      }
      a.copy(entities.positionOf(edge.start)).applyMatrix4(matrix).multiplyScalar(MM);
      b.copy(entities.positionOf(edge.end)).applyMatrix4(matrix).multiplyScalar(MM);
      segments.push({ start: a.toArray(), end: b.toArray(), layer: layerName(tag) });
    }
    for (const instance of entities.instances.values()) {
      if (instance.hidden || (instance.tag && hiddenTags.has(instance.tag))) {
        continue;
      }
      walk(instance.definition.entities, matrix.clone().multiply(instance.matrix), instance.tag ?? inherited);
    }
  };
  walk(root, new THREE.Matrix4(), undefined);
  return segments;
};
