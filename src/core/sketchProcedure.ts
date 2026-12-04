// A dimensioned sketch as a procedure: its outline, conditions and lengths are its parameters (core/sketch.ts), its
// result the face they make – pulled up by `height` when that is not 0. It has no inputs: changing a length builds it
// again. The sketch lies in the group's x/y plane; the group's place puts it where the face was.
import * as THREE from 'three';
import { Entities, type Definition, type Instance } from './model';
import { sketchOfOutline, type Sketch } from './sketch';

export interface SketchParams {
  sketch: Sketch;
  /** how far the face is pulled up along the group's z (m); 0 = flat */
  height: number;
  material?: string;
  /** being drawn anew in its open group: built flat, so its lines can be drawn and taken away */
  editing: boolean;
}

export const sketchParamsOf = (definition: Definition): SketchParams => {
  const params = definition.procedure!.params;
  return {
    sketch: JSON.parse(String(params.sketch)) as Sketch,
    height: Number(params.height ?? 0),
    material: params.material === undefined ? undefined : String(params.material),
    editing: !!params.editing,
  };
};

export const buildSketch = (definition: Definition, fresh: { entities: Entities }): string | null => {
  const { sketch, height, material, editing } = sketchParamsOf(definition);
  const entities = new Entities();
  const at = ([x, y]: [number, number]) => new THREE.Vector3(x, y, 0);
  for (const [a, b] of sketch.lines) {
    entities.addLine(at(sketch.points[a]), at(sketch.points[b]), { detectFaces: true });
  }
  // a loop drawn inside the face fills itself in: those fillings are the holes, they go
  const key = ([x, y]: number[]) => `${x.toFixed(6)},${y.toFixed(6)}`;
  const holes = (sketch.holes ?? []).map((loop) => new Set(loop.map((point) => key(sketch.points[point]))));
  for (const face of [...entities.faces.values()]) {
    const corners = face.outer.map((vertex) => key(entities.positionOf(vertex).toArray()));
    if (holes.some((hole) => hole.size === corners.length && corners.every((corner) => hole.has(corner)))) {
      entities.removeFace(face.id);
    }
  }
  if (!entities.faces.size) {
    return 'procedures.errors.empty';
  }
  for (const face of entities.faces.values()) {
    face.material = material;
  }
  if (Math.abs(height) > 1e-9 && !editing) {
    for (const face of [...entities.faces.values()]) {
      // up along the group's z, whichever way the face was made
      entities.pushPull(face.id, entities.faceNormal(face).z >= 0 ? height : -height);
    }
  }
  fresh.entities = entities;
  return null;
};

/**
 * Where a flat face lies and its outline in its own plane: x along the model's red axis on a level face (else level
 * across the face), z out of the face – up for a face on the ground, so a positive height pulls it up.
 */
export const facePlane = (entities: Entities, faceId: number) => {
  const face = entities.faces.get(faceId)!;
  const normal = entities.faceNormal(face).clone();
  if (normal.z < -0.999) {
    normal.negate();
  }
  const across = Math.abs(normal.z) > 0.999 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1).cross(normal).normalize();
  const up = normal.clone().cross(across);
  const origin = entities.positionOf(face.outer[0]).clone();
  const matrix = new THREE.Matrix4().makeBasis(across, up, normal).setPosition(origin);
  const toPlane = matrix.clone().invert();
  const inPlane = (loop: number[]) =>
    loop.map((vertex) => {
      const point = entities.positionOf(vertex).clone().applyMatrix4(toPlane);
      return [point.x, point.y] as [number, number];
    });
  return { matrix, outline: inPlane(face.outer), holes: face.holes.map(inPlane) };
};

/** why the face cannot become a sketch – its edges, holes included, must border nothing else – (the key of the message), null when it can */
export const sketchProblem = (entities: Entities, faceId: number) => {
  const face = entities.faces.get(faceId);
  if (!face) {
    return 'toast.sketchSelectFace';
  }
  return entities.faceEdges(face).some((edge) => entities.facesOfEdge(edge.id).length > 1) ? 'toast.sketchAlone' : null;
};

/**
 * The face (see sketchProblem) becomes a sketch procedure in its place: a group with the face, its lengths to change.
 * Returns the group, or the key of the message why it cannot.
 */
export const createSketchProcedure = (
  model: { newDefinition(name: string, isComponent: boolean): Definition },
  entities: Entities,
  faceId: number,
  name: string,
): Instance | string => {
  const problem = sketchProblem(entities, faceId);
  if (problem) {
    return problem;
  }
  const face = entities.faces.get(faceId)!;
  const edges = entities.faceEdges(face);
  const { matrix, outline, holes } = facePlane(entities, faceId);
  const definition = model.newDefinition(name, false);
  definition.procedure = {
    kind: 'sketch',
    params: { sketch: JSON.stringify(sketchOfOutline(outline, holes)), height: 0, ...(face.material ? { material: face.material } : {}) },
  };
  const fresh = { entities: new Entities() };
  const error = buildSketch(definition, fresh);
  if (error) {
    return error;
  }
  definition.entities = fresh.entities;
  entities.removeFace(faceId);
  for (const edge of edges) {
    entities.eraseEdge(edge.id, false);
  }
  return entities.addInstance(definition, matrix, '');
};
