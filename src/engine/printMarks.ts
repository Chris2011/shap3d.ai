// The findings of the 3D printing check in colour on the body itself, until the check is out of date.
// Checked in scripts/checks/printCheck.check.mts.
import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { Entities } from '../core/model';
import type { Editor } from './editor';

export const MARK_COLORS = {
  openEdges: '#ec4899',
  crowdedEdges: '#06b6d4',
  flippedFaces: '#9333ea',
  overhangFaces: '#f59e0b',
  thinFaces: '#dc2626',
};
export interface PrintFindings {
  openEdges: [number, number][];
  crowdedEdges: [number, number][];
  flippedFaces: number[];
  overhangFaces: number[];
  thinFaces: number[];
}

/** a face's triangles as they lie at `world`, nine numbers each; `turned`: walked the other way round */
export const worldTriangles = (entities: Entities, faceId: number, world: THREE.Matrix4, turned = false): number[] => {
  const face = entities.faces.get(faceId);
  if (!face) {
    return [];
  }
  const corners = [...face.outer, ...face.holes.flat()].map((id) => entities.positionOf(id).clone().applyMatrix4(world).toArray());
  const order = turned ? [0, 2, 1] : [0, 1, 2];
  const indices = entities.faceTriangles(face);
  const triangles: number[] = [];
  for (let at = 0; at < indices.length; at += 3) {
    order.forEach((corner) => triangles.push(...corners[indices[at + corner]]));
  }
  return triangles;
};

/** faces and edges in the colour of their finding; a face with several takes the last of overhang, turned round, thin */
export const buildMarks = (entities: Entities, world: THREE.Matrix4, findings: PrintFindings): THREE.Group => {
  const group = new THREE.Group();
  const colorOf = new Map<number, string>();
  for (const key of ['overhangFaces', 'flippedFaces', 'thinFaces'] as const) {
    findings[key].forEach((id) => colorOf.set(id, MARK_COLORS[key]));
  }
  if (colorOf.size) {
    const positions: number[] = [];
    const colors: number[] = [];
    for (const [id, color] of colorOf) {
      const triangles = worldTriangles(entities, id, world);
      const rgb = new THREE.Color(color).toArray();
      for (let at = 0; at < triangles.length; at += 3) {
        positions.push(triangles[at], triangles[at + 1], triangles[at + 2]);
        colors.push(...rgb);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.MeshBasicMaterial({
      vertexColors: true,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.75,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -4,
    });
    group.add(new THREE.Mesh(geometry, material));
  }
  for (const key of ['openEdges', 'crowdedEdges'] as const) {
    if (findings[key].length) {
      const points = findings[key].flat().flatMap((id) => entities.positionOf(id).clone().applyMatrix4(world).toArray());
      const geometry = new LineSegmentsGeometry().setPositions(points);
      // seen through the body: a gap on its far side counts as well
      group.add(new LineSegments2(geometry, new LineMaterial({ color: MARK_COLORS[key], linewidth: 4, depthTest: false })));
    }
  }
  group.traverse((object) => (object.renderOrder = 10));
  return group;
};

/** shows the marks in the view; returns what takes them away again */
export const showMarks = (editor: Pick<Editor, 'viewer' | 'redraw'>, marks: THREE.Group) => {
  editor.viewer.scene.add(marks);
  editor.redraw();
  return () => {
    editor.viewer.scene.remove(marks);
    marks.traverse((object) => {
      const { geometry, material } = object as THREE.Mesh;
      geometry?.dispose();
      (material as THREE.Material | undefined)?.dispose();
    });
    editor.redraw();
  };
};
