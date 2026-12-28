// Lines of an imported file (outlines, axes, drawings), which become edges without faces.
import * as THREE from 'three';
import { LEN_EPS } from '../core/geometry';
import type { Entities } from '../core/model';

/** more would only slow the view down */
const MAX_LINES = 100_000;

/** draws the lines into `entities`, in the model's coordinates; returns how many edges are new and how many did not fit */
export const drawLines = (entities: Entities, lines: THREE.Line[], conv: THREE.Matrix4) => {
  const before = entities.edges.size;
  let left = 0;
  for (const line of lines) {
    const position = line.geometry.getAttribute('position');
    if (!position) {
      continue;
    }
    const index = line.geometry.getIndex();
    const count = index ? index.count : position.count;
    const matrix = conv.clone().multiply(line.matrixWorld);
    const pointAt = (at: number) => new THREE.Vector3().fromBufferAttribute(position, index ? index.getX(at) : at).applyMatrix4(matrix);
    const pairs = (line as THREE.LineSegments).isLineSegments;
    const ends = (line as THREE.LineLoop).isLineLoop ? count : count - 1;
    for (let at = 0; at < ends; at += pairs ? 2 : 1) {
      if (entities.edges.size - before >= MAX_LINES) {
        left++;
        continue;
      }
      const start = pointAt(at);
      const end = pointAt((at + 1) % count);
      if (start.distanceTo(end) > LEN_EPS) {
        // one that runs along a face's edge is that edge
        const [from, to] = [entities.addVertex(start), entities.addVertex(end)];
        if (from !== to) {
          entities.createEdgeRaw(from, to);
        }
      }
    }
  }
  return { drawn: entities.edges.size - before, left };
};

/**
 * An OBJ text with its lines (`l`) in objects of their own at the end, two points each: three.js drops the faces of an
 * object that has lines, and joins the points of a longer line wrongly.
 */
export const partLines = (text: string) => {
  if (!/^\s*l\s/m.test(text)) {
    return text;
  }
  const lines = new Map<string, string[]>();
  let name = '';
  let points = 0;
  const kept = text
    .replace(/\\\r?\n/g, ' ')
    .split('\n')
    .filter((row) => {
      const [word, ...values] = row.trim().split(/\s+/);
      if (word === 'v') {
        points++;
      } else if (word === 'o' || word === 'g') {
        name = row.trim().slice(1).trim();
      } else if (word === 'l') {
        const own = lines.get(name) ?? lines.set(name, []).get(name)!;
        // counted from the start, or back from the last point read so far
        const numbers = values.map((value) => parseInt(value, 10)).map((number) => (number < 0 ? points + 1 + number : number));
        for (let at = 1; at < numbers.length; at++) {
          own.push(`l ${numbers[at - 1]} ${numbers[at]}`);
        }
        return false;
      }
      return true;
    });
  return [...kept, ...[...lines].flatMap(([title, rows]) => [`o ${title}`, ...rows])].join('\n');
};

/** puts the lines `partLines` took out back to the faces of their object */
export const joinLines = (scene: THREE.Object3D) => {
  const meshes = new Map(scene.children.filter((child) => (child as THREE.Mesh).isMesh).map((mesh) => [mesh.name, mesh]));
  for (const line of scene.children.filter((child) => (child as THREE.Line).isLine)) {
    const mesh = meshes.get(line.name);
    if (mesh) {
      line.name = '';
      mesh.add(line);
    }
  }
  return scene;
};
