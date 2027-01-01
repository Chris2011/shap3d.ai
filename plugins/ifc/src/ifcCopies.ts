import type { Matrix4 } from 'three';
import { isSpatial } from './ifcData';
import type { ProductNode } from './ifcRead';
import { THREE } from './runtime';

/** an element that looks like another one of the file, and how it lies to it */
export interface IfcCopy {
  source: ProductNode;
  /** from the source's place in the world to this one's */
  matrix: Matrix4;
}

/** how far two copies may be apart to count as the same (metres; in the axes: of their length) */
const TOLERANCE = 1e-4;

const partMatrices = (node: ProductNode) => node.mesh!.parts.map((part) => new THREE.Matrix4().fromArray(part.matrix));

/**
 * Finds the elements that place the same geometry of the file (`IfcMappedItem`): all their parts are the same and lie
 * to each other alike. Elements with parts of their own (children) and spaces stay single.
 */
export const findCopies = (nodes: ProductNode[]): Map<ProductNode, IfcCopy> => {
  const copies = new Map<ProductNode, IfcCopy>();
  const sources = new Map<string, { node: ProductNode; matrices: Matrix4[]; toFirst: Matrix4 }[]>();
  for (const node of nodes) {
    if (!node.mesh || node.children.length || isSpatial(node.data.class)) {
      continue;
    }
    const matrices = partMatrices(node);
    // the number of faces: the last element before the triangle limit is cut off
    const key = `${node.mesh.faces.length};${node.mesh.parts.map((part) => `${part.geometry}|${part.color}`).join(';')}`;
    const alike = sources.get(key) ?? sources.set(key, []).get(key)!;
    let copy: IfcCopy | undefined;
    for (const source of alike) {
      const matrix = matrices[0].clone().multiply(source.toFirst);
      const fits = matrices.every((own, index) => {
        const expected = matrix.clone().multiply(source.matrices[index]).elements;
        return own.elements.every((value, at) => Math.abs(value - expected[at]) < TOLERANCE);
      });
      if (fits) {
        copy = { source: source.node, matrix };
        break;
      }
    }
    if (copy) {
      copies.set(node, copy);
    } else if (Math.abs(matrices[0].determinant()) > 1e-12) {
      alike.push({ node, matrices, toFirst: matrices[0].clone().invert() });
    }
  }
  return copies;
};
