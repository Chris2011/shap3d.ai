// Shell as a procedure (like Onshape's): a closed body made hollow with walls of a set thickness; chosen faces stay open.
// The inside is the body with every face moved in (shellOffset.ts); manifold-3d takes it away, and for an open face
// also the piece of wall right above the inside's face, so the walls keep their full height.
import * as THREE from 'three';
import { Entities, type Definition, type Face } from './model';
import { manifoldBoolean } from './manifold';
import { offsetCorners, type PlaneFace, type Vec } from './shellOffset';
import { isSolid } from './solids';

/** an open face: a point on it and its outward normal, in the coordinates of the body */
export interface OpenFaceSpec {
  point: Vec;
  normal: Vec;
}

export const openFaceSpecOf = (entities: Entities, faceId: number): OpenFaceSpec | null => {
  const face = entities.faces.get(faceId);
  return face ? { point: entities.faceCenter(face).toArray() as Vec, normal: entities.faceNormal(face).toArray() as Vec } : null;
};

/** the face a spec points at: facing the same way, the point on it */
const faceOf = (entities: Entities, spec: OpenFaceSpec) => {
  const normal = new THREE.Vector3(...spec.normal);
  const point = new THREE.Vector3(...spec.point);
  return [...entities.faces.values()].find(
    (face) => entities.faceNormal(face).dot(normal) > 0.999 && entities.pointInFace(face, point, false),
  );
};

/** the inside: every face of the body moved in by `thickness` – as faces, and each face's moved outline */
const insideOf = (body: Entities, thickness: number) => {
  const ids = [...body.vertices.keys()];
  const index = new Map(ids.map((id, at) => [id, at]));
  const faces = [...body.faces.values()];
  const planeFaces: PlaneFace[] = faces.map((face) => ({
    normal: body.faceNormal(face).toArray() as Vec,
    corners: body.faceVertices(face).map((id) => index.get(id)!),
  }));
  const moved = offsetCorners(
    ids.map((id) => body.positionOf(id).toArray() as Vec),
    planeFaces,
    thickness,
  ).map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const inside = new Entities();
  const vertexOf = ids.map((_, at) => inside.rawVertex(moved[at]));
  const outlineOf = new Map<Face, THREE.Vector3[]>();
  for (const face of faces) {
    const loop = (corners: number[]) => corners.map((id) => vertexOf[index.get(id)!]);
    inside.createFaceRaw(loop(face.outer), face.holes.map(loop), { material: face.material, backMaterial: face.backMaterial });
    outlineOf.set(
      face,
      face.outer.map((id) => moved[index.get(id)!]),
    );
  }
  return { inside, outlineOf };
};

/** a prism over an outline (counter-clockwise round `normal`) from `below` under it to `above` over it, facing out */
const prism = (outline: THREE.Vector3[], normal: THREE.Vector3, below: number, above: number) => {
  const entities = new Entities();
  const bottom = outline.map((point) => entities.rawVertex(point.clone().addScaledVector(normal, -below)));
  const top = outline.map((point) => entities.rawVertex(point.clone().addScaledVector(normal, above)));
  entities.createFaceRaw(top);
  entities.createFaceRaw([...bottom].reverse());
  outline.forEach((_, at) => {
    const next = (at + 1) % outline.length;
    entities.createFaceRaw([bottom[at], bottom[next], top[next], top[at]]);
  });
  return entities;
};

/** the result: the body without its inside and – for each open face – without the wall over the inside's face */
export const buildShell = (definition: Definition, fresh: { entities: Entities }): string | null => {
  const target = [...definition.entities.instances.values()].find((instance) => instance.procedureRole === 'target');
  if (!target) {
    return 'procedures.errors.missingInput';
  }
  const body = target.definition.entities;
  if (!body.faces.size || !isSolid(body)) {
    return 'procedures.errors.notSolid';
  }
  const thickness = Number(definition.procedure!.params.thickness);
  if (!(thickness > 0)) {
    return 'procedures.errors.empty';
  }
  const { inside, outlineOf } = insideOf(body, thickness);
  const margin = Math.max(1e-4, thickness * 0.1);
  const openings = (JSON.parse(String(definition.procedure!.params.open ?? '[]')) as OpenFaceSpec[]).map((spec) => {
    const face = faceOf(body, spec);
    const outline = face && outlineOf.get(face);
    return outline ? prism(outline, body.faceNormal(face), margin, thickness + margin) : null;
  });
  if (openings.some((opening) => !opening)) {
    return 'procedures.errors.missingInput';
  }
  const result = manifoldBoolean('subtract', { entities: body, nested: false, matrix: target.matrix }, [
    { entities: inside, matrix: target.matrix },
    ...openings.map((opening) => ({ entities: opening!, matrix: target.matrix })),
  ]);
  if (!result || !result.faces.size) {
    return 'procedures.errors.shellFailed';
  }
  fresh.entities = result;
  return null;
};
