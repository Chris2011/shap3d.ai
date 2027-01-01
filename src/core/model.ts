import * as THREE from 'three';
import type { V3 } from './geometry';
import {
  LEN_EPS,
  vec3,
  polygonNormal,
  planeBasis,
  to2D,
  signedArea2D,
  pointInPolygon2D,
  triangulate,
  pointOnSegmentInterior,
  segmentSegmentClosest,
  polygonArea,
  isCollinear,
} from './geometry';
import {
  changeCorners,
  CORNER_LISTS,
  CORNER_SIZES,
  cornerMapOf,
  cornersFit,
  hasCornerValues,
  type CornerMap,
  type CornerValues,
} from './faceUv';
import { simpleLoops } from './loops';

let NEXT_ID = 1;
export const newId = () => NEXT_ID++;
export const ensureIdAbove = (usedId: number) => {
  if (usedId >= NEXT_ID) {
    NEXT_ID = usedId + 1;
  }
};

export interface Vertex {
  id: number;
  position: V3;
}
export interface Edge {
  id: number;
  start: number;
  end: number;
  soft?: boolean;
  hidden?: boolean;
  tag?: string;
}
export interface ShapeParams {
  kind: string;
  args: unknown[];
  opts: Record<string, unknown>;
}
export interface Face {
  id: number;
  outer: number[];
  holes: number[][];
  material?: string;
  backMaterial?: string;
  tag?: string;
  hidden?: boolean;
  /**
   * texture coordinates per corner, u and v after another, in the order of `[...outer, ...holes.flat()]` – a picture
   * laid on as a file brought it (glTF, OBJ, FBX, a plugin's mesh); missing: laid on flat (planar, SketchUp-like)
   */
  uv?: number[];
  /** a second set in the same order, for the pictures its material names in `uv2Maps` */
  uv2?: number[];
  /**
   * colours per corner in the same order: red, green and blue after another, linear, 0 … 1 – shown in place of the plain
   * colour ("#rrggbb") the face has as its material, which is their mean; over a picture laid on by `uv` they tint it
   */
  colors?: number[];
}
/** the colours at the corners of a face that shows them: another material hides them */
export const shownColors = (face: Face) => (face.material?.startsWith('#') ? face.colors : undefined);
/** the colours that tint a face's picture, if its material has one – a picture laid on anew (without `uv`) is not tinted */
export const pictureTint = (face: Face) => (face.uv && face.material && !face.material.startsWith('#') ? face.colors : undefined);
/** Paints a face's front; texture coordinates and corner colours belong to the look they came with and go with it. */
export const paintFace = (face: Face, material: string | undefined) => {
  if (face.material !== material) {
    face.uv = undefined;
    face.uv2 = undefined;
    face.colors = undefined;
  }
  face.material = material;
};

/** what a copy of a face takes over besides its outline */
const copiedLook = ({ material, backMaterial, tag, uv, uv2, colors }: Face) => ({ material, backMaterial, tag, uv, uv2, colors });

export interface Instance {
  id: number;
  definition: Definition;
  matrix: THREE.Matrix4;
  name: string;
  material?: string;
  tag?: string;
  hidden?: boolean;
  locked?: boolean;
  /** a hole: shown see-through, and a group made of it and closed bodies takes it away from them (see makeGroup) */
  hole?: boolean;
  /**
   * data plugins keep on this one instance, by plugin id (e.g. the properties of a game object) – plain JSON, saved
   * with the model, kept while the plugin is off and copied with the instance
   */
  pluginData?: Record<string, unknown>;
  /** its part in the procedure of the definition it lies in (see core/procedures.ts) */
  procedureRole?: ProcedureRole;
}

/** what an instance is in a procedure: one of its inputs, or a copy it made */
export type ProcedureRole = 'target' | 'tool' | 'profile' | 'path' | 'source' | 'result';

/** an instance a procedure is made from – not part of what the group looks like */
export const isProcedureInput = (instance: Instance) => !!instance.procedureRole && instance.procedureRole !== 'result';

/** how a procedural group was made; its result is built again from its inputs (see core/procedures.ts) */
export interface ProcedureData {
  kind: 'solid' | 'followme' | 'copyalong' | 'edges' | 'mirror' | 'pattern' | 'shell' | 'sketch';
  params: Record<string, string | number | boolean>;
  /** of the inputs when the result was last built */
  hash?: number;
  /** the key of the message why the last build failed */
  error?: string;
  /** rolled back (the History panel): the group shows its inputs instead of its result, as while it is open */
  suppressed?: boolean;
}

/** a procedure made from groups inside it – a sketch is made from its parameters alone, open it shows its result */
export const hasInputs = (procedure: ProcedureData) => procedure.kind !== 'sketch';

/** what a copy of an instance takes over from it besides its definition and place */
export const copyInstanceDetails = (source: Instance, copy: Instance) => {
  copy.material = source.material;
  copy.tag = source.tag;
  if (source.hole) {
    copy.hole = true;
  }
  if (source.procedureRole) {
    copy.procedureRole = source.procedureRole;
    copy.hidden = source.hidden;
  }
  if (source.pluginData) {
    copy.pluginData = JSON.parse(JSON.stringify(source.pluginData));
  }
  return copy;
};

export class Definition {
  id = newId();
  /** SketchUp "always face camera": the instance turns around its Z axis towards the viewer. */
  faceMe = false;
  /**
   * data plugins keep on a group/component, by plugin id (e.g. the terrain's height grid so it can be
   * sculpted again). Plain JSON; it is saved with the model and kept even while the plugin is off.
   */
  pluginData?: Record<string, unknown>;
  /** how a parametric shape was made (su/s3d API call) – lets it be rebuilt with more or fewer segments */
  shape?: ShapeParams;
  /** made by a procedure: its inputs are children of this definition, its geometry is the result */
  procedure?: ProcedureData;
  /** points that other things dock to when moved, in the definition's coordinates */
  snaps?: [number, number, number][];
  /** what the component is, as the Components panel shows it */
  description?: string;
  /** the user's own key/value data, e.g. a part number */
  attributes?: Record<string, string>;
  constructor(
    public name: string,
    public isComponent: boolean,
    public entities = new Entities(),
  ) {}
}

/** two ids below this fit into one exact number */
const ID_ROOM = 2 ** 26;
/** the key of an edge: a number, faster to look up than a text – that only where an id is too large for it */
const ekey = (vertexA: number, vertexB: number): number | string => {
  const [low, high] = vertexA < vertexB ? [vertexA, vertexB] : [vertexB, vertexA];
  return high < ID_ROOM ? low * ID_ROOM + high : `${low}_${high}`;
};
const PLANE_TOL = 1e-5;
/** soft edges up to this angle (50°, so a tube of eight sides is round) join faces into one round surface; sharper soft edges only hide their line */
export const SMOOTH_MIN_COS = Math.cos((50 * Math.PI) / 180);
/**
 * Points of a finished mesh are meant to be where they are: only the same point twice is one. With the tolerance of
 * drawing (0.1 mm), small parts lose points that lie closer, and triangles fold over.
 */
export const MESH_POINT_TOLERANCE = 1e-7;

export type EntityRef = { kind: 'edge' | 'face' | 'instance'; id: number };

/** what `smoothNormal` works out once: each face's normal and area, and the faces at each soft edge of a corner */
export interface SmoothKnown {
  looks: Map<number, { normal: V3; area: number }>;
  joined: Map<number, Face[][]>;
}
export const smoothKnown = (): SmoothKnown => ({ looks: new Map(), joined: new Map() });

/** A collection of raw geometry (SketchUp "Entities"): vertices, edges, faces and instances. */
export class Entities {
  vertices = new Map<number, Vertex>();
  edges = new Map<number, Edge>();
  faces = new Map<number, Face>();
  instances = new Map<number, Instance>();
  private keyIndex = new Map<number | string, number>();
  private vEdges = new Map<number, Set<number>>();
  private eFaces = new Map<number, Set<number>>();

  // ---------- basic queries ----------
  positionOf(vertexId: number): V3 {
    return this.vertices.get(vertexId)!.position;
  }
  edgeBetween(vertexA: number, vertexB: number): Edge | undefined {
    const id = this.keyIndex.get(ekey(vertexA, vertexB));
    return id != null ? this.edges.get(id) : undefined;
  }
  edgesOfVertex(vertexId: number): Edge[] {
    return [...(this.vEdges.get(vertexId) ?? [])].map((id) => this.edges.get(id)!).filter(Boolean);
  }
  facesOfEdge(edgeId: number): Face[] {
    return [...(this.eFaces.get(edgeId) ?? [])].map((id) => this.faces.get(id)!).filter(Boolean);
  }
  facesOfVertex(vertexId: number): Face[] {
    const found = new Set<Face>();
    for (const edge of this.edgesOfVertex(vertexId)) {
      for (const face of this.facesOfEdge(edge.id)) {
        found.add(face);
      }
    }
    return [...found];
  }
  loops(face: Face): number[][] {
    return [face.outer, ...face.holes];
  }
  loopEdges(loop: number[]): Edge[] {
    const edges: Edge[] = [];
    for (let i = 0; i < loop.length; i++) {
      const edge = this.edgeBetween(loop[i], loop[(i + 1) % loop.length]);
      if (edge) {
        edges.push(edge);
      }
    }
    return edges;
  }
  faceEdges(face: Face): Edge[] {
    return this.loops(face).flatMap((loop) => this.loopEdges(loop));
  }
  facePoints(face: Face): V3[] {
    return face.outer.map((vertex) => this.positionOf(vertex));
  }
  faceNormal(face: Face): V3 {
    return polygonNormal(this.facePoints(face));
  }
  /** `faceNormal` that works each face out once – only while the faces do not change */
  private knownNormals() {
    const known = new Map<number, V3>();
    return (face: Face) => {
      let normal = known.get(face.id);
      if (!normal) {
        known.set(face.id, (normal = this.faceNormal(face)));
      }
      return normal;
    };
  }
  faceVertices(face: Face): number[] {
    return this.loops(face).flat();
  }
  faceArea(face: Face): number {
    return (
      polygonArea(this.facePoints(face)) -
      face.holes.reduce((sum, hole) => sum + polygonArea(hole.map((vertex) => this.positionOf(vertex))), 0)
    );
  }
  faceCenter(face: Face): V3 {
    const tri = this.faceTriangles(face);
    if (tri.length) {
      const centroid = vec3();
      const pts = [...face.outer, ...face.holes.flat()].map((vertex) => this.positionOf(vertex));
      let best = -1;
      for (let i = 0; i < tri.length; i += 3) {
        const cornerA = pts[tri[i]],
          cornerB = pts[tri[i + 1]],
          cornerC = pts[tri[i + 2]];
        const triArea = cornerB.clone().sub(cornerA).cross(cornerC.clone().sub(cornerA)).length();
        if (triArea > best) {
          best = triArea;
          centroid
            .copy(cornerA)
            .add(cornerB)
            .add(cornerC)
            .multiplyScalar(1 / 3);
        }
      }
      return centroid;
    }
    return this.facePoints(face)[0].clone();
  }
  /** the face's triangles over all its corners – closed against its neighbours, for booleans and exports */
  faceTriangles(face: Face): number[] {
    return triangulate(
      face.outer.map((vertex) => this.positionOf(vertex)),
      face.holes.map((hole) => hole.map((vertex) => this.positionOf(vertex))),
      this.faceNormal(face),
    );
  }
  /** the fewest triangles for showing the face: corners on a straight side left out (indices as in `faceTriangles`) */
  displayTriangles(face: Face): number[] {
    return triangulate(
      face.outer.map((vertex) => this.positionOf(vertex)),
      face.holes.map((hole) => hole.map((vertex) => this.positionOf(vertex))),
      this.faceNormal(face),
      true,
    );
  }
  edgeLength(edge: Edge) {
    return this.positionOf(edge.start).distanceTo(this.positionOf(edge.end));
  }
  isEmpty() {
    return this.edges.size === 0 && this.instances.size === 0;
  }

  pointInFace(face: Face, point: V3, strict = true): boolean {
    const normal = this.faceNormal(face);
    if (normal.lengthSq() < 0.5) {
      return false;
    }
    const anchor = this.positionOf(face.outer[0]);
    if (Math.abs(point.clone().sub(anchor).dot(normal)) > PLANE_TOL * 10) {
      return false;
    }
    const { basisU, basisV } = planeBasis(normal);
    const point2D = to2D([point], anchor, basisU, basisV)[0];
    if (!pointInPolygon2D(point2D, to2D(this.facePoints(face), anchor, basisU, basisV))) {
      return false;
    }
    for (const hole of face.holes) {
      if (
        pointInPolygon2D(
          point2D,
          to2D(
            hole.map((x) => this.positionOf(x)),
            anchor,
            basisU,
            basisV,
          ),
        )
      ) {
        return false;
      }
    }
    if (strict) {
      // reject points on the boundary
      for (const edge of this.faceEdges(face)) {
        if (pointOnSegmentInterior(point, this.positionOf(edge.start), this.positionOf(edge.end), 1e-7)) {
          return false;
        }
      }
    }
    return true;
  }

  // ---------- raw creation ----------
  private vhash: Map<string, number[]> | null = null;
  private static CELL = 0.01;
  private cellKey(x: number, y: number, z: number) {
    return `${x},${y},${z}`;
  }
  private hashInsert(id: number, point: V3) {
    if (!this.vhash) {
      return;
    }
    const cell = Entities.CELL;
    const key = this.cellKey(Math.floor(point.x / cell), Math.floor(point.y / cell), Math.floor(point.z / cell));
    const bucket = this.vhash.get(key);
    if (bucket) {
      bucket.push(id);
    } else {
      this.vhash.set(key, [id]);
    }
  }
  /** Must be called after vertex positions were mutated directly. */
  invalidateHash() {
    this.vhash = null;
  }
  findVertex(point: V3, tol = LEN_EPS): number | undefined {
    if (!this.vhash) {
      this.vhash = new Map();
      for (const vertex of this.vertices.values()) {
        this.hashInsert(vertex.id, vertex.position);
      }
    }
    const cell = Entities.CELL;
    const cellX = Math.floor(point.x / cell),
      cellY = Math.floor(point.y / cell),
      cellZ = Math.floor(point.z / cell);
    let best: number | undefined,
      bestDistSq = tol * tol;
    // a neighbouring cell only where the tolerance reaches into it: in big meshes nearly all points need just their own
    const from = (value: number, at: number) => (value - tol < at * cell ? -1 : 0);
    const to = (value: number, at: number) => (value + tol >= (at + 1) * cell ? 1 : 0);
    const [toX, toY, toZ] = [to(point.x, cellX), to(point.y, cellY), to(point.z, cellZ)];
    const [fromY, fromZ] = [from(point.y, cellY), from(point.z, cellZ)];
    for (let offsetX = from(point.x, cellX); offsetX <= toX; offsetX++) {
      for (let offsetY = fromY; offsetY <= toY; offsetY++) {
        for (let offsetZ = fromZ; offsetZ <= toZ; offsetZ++) {
          const bucket = this.vhash.get(this.cellKey(cellX + offsetX, cellY + offsetY, cellZ + offsetZ));
          if (!bucket) {
            continue;
          }
          for (const id of bucket) {
            const vertex = this.vertices.get(id);
            if (!vertex) {
              continue;
            }
            const distSq = vertex.position.distanceToSquared(point);
            if (distSq < bestDistSq) {
              bestDistSq = distSq;
              best = id;
            }
          }
        }
      }
    }
    return best;
  }
  addVertex(point: V3, tolerance = LEN_EPS): number {
    const found = this.findVertex(point, tolerance);
    if (found != null) {
      return found;
    }
    const id = newId();
    this.vertices.set(id, { id, position: point.clone() });
    this.hashInsert(id, point);
    return id;
  }
  rawVertex(point: V3, id = newId()): number {
    this.vertices.set(id, { id, position: point.clone() });
    this.hashInsert(id, point);
    return id;
  }

  createEdgeRaw(vertexA: number, vertexB: number, props: Partial<Edge> = {}, id = newId()): Edge {
    const existing = this.edgeBetween(vertexA, vertexB);
    if (existing) {
      return existing;
    }
    const edge: Edge = { ...props, id, start: vertexA, end: vertexB };
    this.edges.set(id, edge);
    this.keyIndex.set(ekey(vertexA, vertexB), id);
    if (!this.vEdges.has(vertexA)) {
      this.vEdges.set(vertexA, new Set());
    }
    if (!this.vEdges.has(vertexB)) {
      this.vEdges.set(vertexB, new Set());
    }
    this.vEdges.get(vertexA)!.add(id);
    this.vEdges.get(vertexB)!.add(id);
    return edge;
  }

  private cleanLoop(loop: number[]): number[] {
    const cleaned: number[] = [];
    for (const vertex of loop) {
      if (cleaned[cleaned.length - 1] !== vertex) {
        cleaned.push(vertex);
      }
    }
    while (cleaned.length > 1 && cleaned[0] === cleaned[cleaned.length - 1]) {
      cleaned.pop();
    }
    // drop spikes (a → b → a) left behind when welding folds part of an outline onto itself
    for (let i = 0; cleaned.length > 2 && i < cleaned.length;) {
      const count = cleaned.length,
        previous = cleaned[(i - 1 + count) % count],
        next = cleaned[(i + 1) % count];
      if (previous !== next) {
        i++;
        continue;
      }
      const removeAt = [i, (i + 1) % count].sort((left, right) => right - left);
      for (const index of removeAt) {
        cleaned.splice(index, 1);
      }
      i = Math.max(0, i - 2);
    }
    return cleaned;
  }
  faceKey(outer: number[]) {
    return [...outer].sort((left, right) => left - right).join(',');
  }
  private fkIndex = new Map<string, number>();
  private faceKeys = new Map<number, string>();
  private indexFace(face: Face) {
    const old = this.faceKeys.get(face.id);
    if (old && this.fkIndex.get(old) === face.id) {
      this.fkIndex.delete(old);
    }
    const key = this.faceKey(face.outer);
    this.faceKeys.set(face.id, key);
    this.fkIndex.set(key, face.id);
  }
  private unindexFace(id: number) {
    const old = this.faceKeys.get(id);
    if (old && this.fkIndex.get(old) === id) {
      this.fkIndex.delete(old);
    }
    this.faceKeys.delete(id);
  }
  findFaceByOuter(outer: number[]): Face | undefined {
    const id = this.fkIndex.get(this.faceKey(outer));
    if (id == null) {
      return undefined;
    }
    const face = this.faces.get(id);
    if (face && face.outer.length === outer.length && this.faceKey(face.outer) === this.faceKey(outer)) {
      return face;
    }
    return undefined;
  }

  createFaceRaw(outer: number[], holes: number[][] = [], props: Partial<Face> = {}, id = newId()): Face | null {
    const corners = outer.length + holes.reduce((sum, hole) => sum + hole.length, 0);
    outer = this.cleanLoop(outer);
    holes = holes.map((hole) => this.cleanLoop(hole)).filter((hole) => hole.length >= 3);
    // texture coordinates and colours belong to the corners as given – a loop cleaned of a corner drops them (laid on flat then)
    if (hasCornerValues(props)) {
      const whole = outer.length + holes.reduce((sum, hole) => sum + hole.length, 0) === corners;
      props = { ...props, ...changeCorners(props, (values, size) => (whole && values.length === corners * size ? values : undefined)) };
    }
    if (outer.length < 3) {
      return null;
    }
    if (polygonArea(outer.map((vertex) => this.positionOf(vertex))) < 1e-14) {
      return null;
    }
    const existing = this.findFaceByOuter(outer);
    if (existing) {
      return existing;
    }
    const face: Face = { ...props, id, outer, holes };
    this.faces.set(id, face);
    this.indexFace(face);
    for (const loop of this.loops(face)) {
      for (let i = 0; i < loop.length; i++) {
        const edge = this.createEdgeRaw(loop[i], loop[(i + 1) % loop.length]);
        if (!this.eFaces.has(edge.id)) {
          this.eFaces.set(edge.id, new Set());
        }
        this.eFaces.get(edge.id)!.add(id);
      }
    }
    return face;
  }

  removeFace(faceId: number) {
    const face = this.faces.get(faceId);
    if (!face) {
      return;
    }
    for (const edge of this.faceEdges(face)) {
      this.eFaces.get(edge.id)?.delete(faceId);
    }
    this.faces.delete(faceId);
    this.unindexFace(faceId);
  }

  private removeEdgeRaw(edgeId: number) {
    const edge = this.edges.get(edgeId);
    if (!edge) {
      return;
    }
    for (const face of this.facesOfEdge(edgeId)) {
      this.removeFace(face.id);
    }
    this.edges.delete(edgeId);
    this.keyIndex.delete(ekey(edge.start, edge.end));
    this.eFaces.delete(edgeId);
    this.vEdges.get(edge.start)?.delete(edgeId);
    this.vEdges.get(edge.end)?.delete(edgeId);
  }
  removeOrphanVertices(vertexIds?: Iterable<number>) {
    const list = vertexIds ? [...vertexIds] : [...this.vertices.keys()];
    for (const vertex of list) {
      if (!this.vEdges.get(vertex)?.size) {
        this.vertices.delete(vertex);
        this.vEdges.delete(vertex);
      }
    }
  }

  /** how the picture and the colours a face brought along lie in its plane; none without them, or when they are bent */
  private cornerMaps(face: Face) {
    const maps: { [list in keyof CornerValues]?: CornerMap | null } = {};
    for (const list of CORNER_LISTS) {
      const values = face[list];
      if (values) {
        maps[list] = cornerMapOf(this.cornersOf(face), values, CORNER_SIZES[list]);
      }
    }
    return maps;
  }
  private cornersOf(face: Pick<Face, 'outer' | 'holes'>) {
    return [...face.outer, ...face.holes.flat()].map((vertex) => this.positionOf(vertex));
  }
  /** the texture coordinates and colours of a new outline in the plane of `maps` */
  private valuesOn({ uv, uv2, colors }: ReturnType<Entities['cornerMaps']>, outer: number[], holes: number[][]): CornerValues {
    const corners = uv || uv2 || colors ? this.cornersOf({ outer, holes }) : [];
    return {
      uv: uv ? corners.flatMap(uv) : undefined,
      uv2: uv2 ? corners.flatMap(uv2) : undefined,
      // an outline reaching beyond the face they are from would leave what a colour can be
      colors: colors ? corners.flatMap(colors).map((part) => Math.min(1, Math.max(0, part))) : undefined,
    };
  }
  /** do the picture and the colours of a face lie as `maps` say? */
  private follows(maps: ReturnType<Entities['cornerMaps']>, face: Face) {
    return CORNER_LISTS.every((list) => {
      const [values, map] = [face[list], maps[list]];
      return !values || (!!map && cornersFit(map, this.cornersOf(face), values, CORNER_SIZES[list]));
    });
  }
  /** do the picture and the colours run on from one face to the other (or has neither any of its own)? */
  private samePicture(faceA: Face, faceB: Face) {
    if (CORNER_LISTS.some((list) => !faceA[list] !== !faceB[list])) {
      return false;
    }
    if (!hasCornerValues(faceA)) {
      return true;
    }
    const [large, small] = this.faceArea(faceA) >= this.faceArea(faceB) ? [faceA, faceB] : [faceB, faceA];
    return this.follows(this.cornerMaps(large), small);
  }

  reverseFace(face: Face) {
    if (hasCornerValues(face)) {
      // the texture coordinates and colours turn with their corners, loop by loop
      const order: number[] = [];
      for (const loop of [face.outer, ...face.holes]) {
        const last = order.length + loop.length - 1;
        order.push(...loop.map((_, corner) => last - corner));
      }
      const turn = (values: number[], size: number) => order.flatMap((corner) => values.slice(corner * size, (corner + 1) * size));
      Object.assign(face, changeCorners(face, turn));
    }
    face.outer.reverse();
    face.holes.forEach((hole) => hole.reverse());
  }

  // ---------- topology edits ----------
  splitEdge(edgeId: number, vertexId: number): [Edge, Edge] | null {
    const targetEdge = this.edges.get(edgeId);
    if (!targetEdge || targetEdge.start === vertexId || targetEdge.end === vertexId) {
      return null;
    }
    const faces = this.facesOfEdge(edgeId);
    const props = { soft: targetEdge.soft, hidden: targetEdge.hidden, tag: targetEdge.tag };
    const [from, to] = [this.positionOf(targetEdge.start), this.positionOf(targetEdge.end)];
    const share = this.positionOf(vertexId).distanceTo(from) / (from.distanceTo(to) || 1);
    for (const face of faces) {
      let first = 0;
      for (const loop of this.loops(face)) {
        for (let i = 0; i < loop.length; i++) {
          const next = (i + 1) % loop.length;
          const x = loop[i],
            y = loop[next];
          if ((x === targetEdge.start && y === targetEdge.end) || (x === targetEdge.end && y === targetEdge.start)) {
            if (hasCornerValues(face)) {
              const at = x === targetEdge.start ? share : 1 - share;
              const [left, right] = [first + i, first + next];
              // a new array: copies of a face share theirs
              const insert = (values: number[], size: number) => [
                ...values.slice(0, (left + 1) * size),
                ...values.slice(left * size, (left + 1) * size).map((value, k) => value + (values[right * size + k] - value) * at),
                ...values.slice((left + 1) * size),
              ];
              Object.assign(face, changeCorners(face, insert));
            }
            loop.splice(i + 1, 0, vertexId);
            break;
          }
        }
        first += loop.length;
      }
    }
    // detach faces from old edge before removing it
    this.eFaces.set(edgeId, new Set());
    this.removeEdgeRaw(edgeId);
    const firstEdge = this.createEdgeRaw(targetEdge.start, vertexId, props),
      secondEdge = this.createEdgeRaw(vertexId, targetEdge.end, props);
    for (const face of faces) {
      for (const edge of [firstEdge, secondEdge]) {
        if (!this.eFaces.has(edge.id)) {
          this.eFaces.set(edge.id, new Set());
        }
        this.eFaces.get(edge.id)!.add(face.id);
      }
    }
    for (const face of faces) {
      this.indexFace(face);
    }
    return [firstEdge, secondEdge];
  }

  /** Inserts a vertex at p, splitting any edge it lies on. */
  addPointOnEdges(position: V3): number {
    const vertexId = this.addVertex(position);
    const point = this.positionOf(vertexId);
    for (const edge of [...this.edges.values()]) {
      if (edge.start === vertexId || edge.end === vertexId) {
        continue;
      }
      if (pointOnSegmentInterior(point, this.positionOf(edge.start), this.positionOf(edge.end))) {
        this.splitEdge(edge.id, vertexId);
        break;
      }
    }
    return vertexId;
  }

  /**
   * SketchUp-like line insertion: merges vertices, splits crossed edges, and
   * automatically creates or splits faces when closed planar loops appear.
   */
  addLine(start: V3, end: V3, opts: { detectFaces?: boolean } = {}): Edge[] {
    if (start.distanceTo(end) < LEN_EPS) {
      return [];
    }
    const startVertex = this.addPointOnEdges(start),
      endVertex = this.addPointOnEdges(end);
    if (startVertex === endVertex) {
      return [];
    }
    const startPos = this.positionOf(startVertex).clone(),
      endPos = this.positionOf(endVertex).clone();
    const pts: { param: number; vertexId: number }[] = [
      { param: 0, vertexId: startVertex },
      { param: 1, vertexId: endVertex },
    ];
    const dir = endPos.clone().sub(startPos);
    const len2 = dir.lengthSq();
    // existing vertices on the segment
    for (const vertex of this.vertices.values()) {
      if (vertex.id === startVertex || vertex.id === endVertex) {
        continue;
      }
      if (pointOnSegmentInterior(vertex.position, startPos, endPos)) {
        pts.push({ param: vertex.position.clone().sub(startPos).dot(dir) / len2, vertexId: vertex.id });
      }
    }
    // crossing edges
    for (const edge of [...this.edges.values()]) {
      if (!this.edges.has(edge.id)) {
        continue;
      }
      const edgeStart = this.positionOf(edge.start),
        edgeEnd = this.positionOf(edge.end);
      if (edge.start === startVertex || edge.end === startVertex || edge.start === endVertex || edge.end === endVertex) {
        continue;
      }
      const closest = segmentSegmentClosest(startPos, endPos, edgeStart, edgeEnd);
      if (closest.c1.distanceTo(closest.c2) > LEN_EPS) {
        continue;
      }
      if (closest.s <= 1e-7 || closest.s >= 1 - 1e-7 || closest.t <= 1e-7 || closest.t >= 1 - 1e-7) {
        continue;
      }
      // parallel overlapping edges are handled by vertex insertion
      if (dir.clone().normalize().cross(edgeEnd.clone().sub(edgeStart).normalize()).length() < 1e-6) {
        continue;
      }
      const vertexId = this.addVertex(closest.c1);
      this.splitEdge(edge.id, vertexId);
      pts.push({ param: closest.s, vertexId: vertexId });
    }
    pts.sort((x, y) => x.param - y.param);
    const created: Edge[] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const vertexA = pts[i].vertexId,
        vertexB = pts[i + 1].vertexId;
      if (vertexA === vertexB) {
        continue;
      }
      if (this.edgeBetween(vertexA, vertexB)) {
        continue;
      }
      created.push(this.createEdgeRaw(vertexA, vertexB));
    }
    if (opts.detectFaces !== false) {
      for (const edge of created) {
        if (this.edges.has(edge.id)) {
          this.detectFaces(edge.id);
        }
      }
    }
    return created;
  }

  /** Adds a closed polyline (e.g. rectangle, circle). */
  addLoop(points: V3[]): Edge[] {
    const out: Edge[] = [];
    for (let i = 0; i < points.length; i++) {
      out.push(...this.addLine(points[i], points[(i + 1) % points.length]));
    }
    return out;
  }

  edgesInPlane(planePoint: V3, planeNormal: V3): Edge[] {
    return [...this.edges.values()].filter(
      (edge) =>
        Math.abs(this.positionOf(edge.start).clone().sub(planePoint).dot(planeNormal)) < PLANE_TOL &&
        Math.abs(this.positionOf(edge.end).clone().sub(planePoint).dot(planeNormal)) < PLANE_TOL,
    );
  }
  facesInPlane(planePoint: V3, planeNormal: V3): Face[] {
    return [...this.faces.values()].filter((face) => {
      const faceNormal = this.faceNormal(face);
      return (
        Math.abs(Math.abs(faceNormal.dot(planeNormal)) - 1) < 1e-6 &&
        Math.abs(this.positionOf(face.outer[0]).clone().sub(planePoint).dot(planeNormal)) < PLANE_TOL
      );
    });
  }

  /** Planar half-edge traversal → CCW cycles (faces) and CW cycles (component boundaries). */
  extractCycles(edgeIds: Iterable<number>, normal: V3, origin: V3, splitPinched = false) {
    const adj = new Map<number, Set<number>>();
    for (const id of edgeIds) {
      const edge = this.edges.get(id);
      if (!edge) {
        continue;
      }
      if (!adj.has(edge.start)) {
        adj.set(edge.start, new Set());
      }
      if (!adj.has(edge.end)) {
        adj.set(edge.end, new Set());
      }
      adj.get(edge.start)!.add(edge.end);
      adj.get(edge.end)!.add(edge.start);
    }
    // prune dangling
    let changed = true;
    while (changed) {
      changed = false;
      for (const [vertex, neighbours] of adj) {
        if (neighbours.size < 2) {
          for (const neighbour of neighbours) {
            adj.get(neighbour)?.delete(vertex);
          }
          adj.delete(vertex);
          changed = true;
        }
      }
    }
    const { basisU, basisV } = planeBasis(normal);
    const planar = new Map<number, THREE.Vector2>();
    for (const k of adj.keys()) {
      const offset = this.positionOf(k).clone().sub(origin);
      planar.set(k, new THREE.Vector2(offset.dot(basisU), offset.dot(basisV)));
    }
    const sorted = new Map<number, number[]>();
    for (const [k, neighbours] of adj) {
      const centre = planar.get(k)!;
      sorted.set(
        k,
        [...neighbours].sort((x, y) => {
          const pointA = planar.get(x)!,
            pointB = planar.get(y)!;
          return Math.atan2(pointA.y - centre.y, pointA.x - centre.x) - Math.atan2(pointB.y - centre.y, pointB.x - centre.x);
        }),
      );
    }
    const visited = new Set<string>();
    const pos: number[][] = [],
      neg: number[][] = [];
    for (const [startVertex, neighbours] of sorted) {
      for (const targetVertex of neighbours) {
        if (visited.has(startVertex + '>' + targetVertex)) {
          continue;
        }
        const cyc: number[] = [];
        let cur = startVertex,
          nxt = targetVertex,
          guard = 0;
        while (guard++ < 100000) {
          visited.add(cur + '>' + nxt);
          cyc.push(cur);
          const list = sorted.get(nxt)!;
          const i = list.indexOf(cur);
          const nextVertex = list[(i - 1 + list.length) % list.length];
          cur = nxt;
          nxt = nextVertex;
          if (cur === startVertex && nxt === targetVertex) {
            break;
          }
        }
        // non-simple (bridges) – skipped; or, asked for, cut where it touches itself into simple loops (an outline
        // pinched at a corner, like a figure's arm touching its side)
        const loops = new Set(cyc).size === cyc.length ? [cyc] : splitPinched ? simpleLoops(cyc) : [];
        for (const loop of loops) {
          const area = signedArea2D(loop.map((k) => planar.get(k)!));
          if (Math.abs(area) < 1e-12) {
            continue;
          }
          (area > 0 ? pos : neg).push(loop);
        }
      }
    }
    // assign holes
    const holesOf = new Map<number, number[][]>();
    const poly = (cycle: number[]) => cycle.map((k) => planar.get(k)!);
    for (const hole of neg) {
      const holeSet = new Set(hole);
      let best = -1,
        bestA = Infinity;
      pos.forEach((cycle, i) => {
        if (cycle.some((k) => holeSet.has(k))) {
          return;
        }
        if (!pointInPolygon2D(planar.get(hole[0])!, poly(cycle))) {
          return;
        }
        const area = signedArea2D(poly(cycle));
        if (area < bestA) {
          bestA = area;
          best = i;
        }
      });
      if (best >= 0) {
        if (!holesOf.has(best)) {
          holesOf.set(best, []);
        }
        holesOf.get(best)!.push(hole);
      }
    }
    return pos.map((cycle, i) => ({ outer: cycle, holes: holesOf.get(i) ?? [] }));
  }

  private samplePoint(outer: number[], holes: number[][]): V3 | null {
    const pts = [...outer, ...holes.flat()].map((vertex) => this.positionOf(vertex));
    const tri = triangulate(
      outer.map((vertex) => this.positionOf(vertex)),
      holes.map((hole) => hole.map((vertex) => this.positionOf(vertex))),
    );
    let best: V3 | null = null,
      bestA = -1;
    for (let i = 0; i < tri.length; i += 3) {
      const cornerA = pts[tri[i]],
        cornerB = pts[tri[i + 1]],
        cornerC = pts[tri[i + 2]];
      const triArea = cornerB.clone().sub(cornerA).cross(cornerC.clone().sub(cornerA)).length();
      if (triArea > bestA) {
        bestA = triArea;
        best = cornerA
          .clone()
          .add(cornerB)
          .add(cornerC)
          .multiplyScalar(1 / 3);
      }
    }
    return best;
  }

  /** Called for every newly created edge. */
  detectFaces(edgeId: number) {
    const splitEdge = this.edges.get(edgeId);
    if (!splitEdge) {
      return;
    }
    const start = this.positionOf(splitEdge.start),
      end = this.positionOf(splitEdge.end),
      middle = start.clone().add(end).multiplyScalar(0.5);
    // Case A: the edge lies inside an existing face → split / punch that face
    for (const face of [...this.faces.values()]) {
      if (!this.faces.has(face.id)) {
        continue;
      }
      const normal = this.faceNormal(face),
        anchor = this.positionOf(face.outer[0]);
      if (Math.abs(start.clone().sub(anchor).dot(normal)) > PLANE_TOL || Math.abs(end.clone().sub(anchor).dot(normal)) > PLANE_TOL) {
        continue;
      }
      if (!this.pointInFace(face, middle)) {
        continue;
      }
      this.resplitFace(face);
      return;
    }
    // Case B: new faces in planes spanned by this edge and its neighbours
    const dir = end.clone().sub(start).normalize();
    const planes: V3[] = [];
    for (const vertexId of [splitEdge.start, splitEdge.end]) {
      for (const edge of this.edgesOfVertex(vertexId)) {
        if (edge.id === edgeId) {
          continue;
        }
        const otherDir = this.positionOf(edge.end).clone().sub(this.positionOf(edge.start)).normalize();
        const normal = dir.clone().cross(otherDir);
        if (normal.length() < 1e-6) {
          continue;
        }
        normal.normalize();
        const big =
          Math.abs(normal.x) > Math.abs(normal.y)
            ? Math.abs(normal.x) > Math.abs(normal.z)
              ? normal.x
              : normal.z
            : Math.abs(normal.y) > Math.abs(normal.z)
              ? normal.y
              : normal.z;
        if (big < 0) {
          normal.negate();
        }
        if (!planes.some((plane) => plane.distanceTo(normal) < 1e-6)) {
          planes.push(normal);
        }
      }
    }
    for (const normal of planes) {
      if (!this.edges.has(edgeId)) {
        return;
      }
      const edges = this.edgesInPlane(start, normal);
      // only keep the connected component of e plus everything else (needed for holes)
      const regions = this.extractCycles(
        edges.map((x) => x.id),
        normal,
        start,
      );
      const existing = this.facesInPlane(start, normal);
      for (const region of regions) {
        const count = region.outer.length;
        let has = false;
        for (let i = 0; i < count; i++) {
          const x = region.outer[i],
            y = region.outer[(i + 1) % count];
          if ((x === splitEdge.start && y === splitEdge.end) || (x === splitEdge.end && y === splitEdge.start)) {
            has = true;
            break;
          }
        }
        if (!has) {
          continue;
        }
        if (this.findFaceByOuter(region.outer)) {
          continue;
        }
        const sample = this.samplePoint(region.outer, region.holes);
        if (!sample) {
          continue;
        }
        if (existing.some((existingFace) => this.faces.has(existingFace.id) && this.pointInFace(existingFace, sample, false))) {
          continue;
        }
        const face = this.createFaceRaw(region.outer, region.holes);
        if (face) {
          this.orientNewFace(face);
        }
      }
    }
  }

  /** Make a new face consistent with its neighbours (or point down on the ground plane, like SketchUp). */
  orientNewFace(newFace: Face) {
    for (const loop of [newFace.outer]) {
      for (let i = 0; i < loop.length; i++) {
        const vertexA = loop[i],
          vertexB = loop[(i + 1) % loop.length];
        const edge = this.edgeBetween(vertexA, vertexB);
        if (!edge) {
          continue;
        }
        for (const face of this.facesOfEdge(edge.id)) {
          if (face.id === newFace.id) {
            continue;
          }
          for (const gl of this.loops(face)) {
            for (let j = 0; j < gl.length; j++) {
              if (gl[j] === vertexA && gl[(j + 1) % gl.length] === vertexB) {
                this.reverseFace(newFace);
                return;
              }
              if (gl[j] === vertexB && gl[(j + 1) % gl.length] === vertexA) {
                return;
              }
            }
          }
        }
      }
    }
    const normal = this.faceNormal(newFace);
    const onGround = Math.abs(this.positionOf(newFace.outer[0]).z) < PLANE_TOL;
    if (Math.abs(normal.z) > 0.999) {
      if (onGround ? normal.z > 0 : normal.z < 0) {
        this.reverseFace(newFace);
      }
    }
  }

  /** Rebuild a face after edges were drawn inside it. */
  resplitFace(face: Face) {
    const normal = this.faceNormal(face),
      anchor = this.positionOf(face.outer[0]).clone();
    const own = new Set(this.faceEdges(face).map((edge) => edge.id));
    const inner = this.edgesInPlane(anchor, normal).filter(
      (edge) =>
        !own.has(edge.id) && this.pointInFace(face, this.positionOf(edge.start).clone().add(this.positionOf(edge.end)).multiplyScalar(0.5)),
    );
    const snapshot = { outer: [...face.outer], holes: face.holes.map((hole) => [...hole]) };
    const inside = (point: V3) => this.pointInLoops(snapshot.outer, snapshot.holes, normal, point);
    const regions = this.extractCycles([...own, ...inner.map((edge) => edge.id)], normal, anchor);
    const props = { material: face.material, backMaterial: face.backMaterial, tag: face.tag };
    const picture = this.cornerMaps(face);
    const valid = regions.filter((region) => {
      const sample = this.samplePoint(region.outer, region.holes);
      return sample && inside(sample);
    });
    if (valid.length <= 1 && valid[0] && valid[0].outer.length === face.outer.length && valid[0].holes.length === face.holes.length) {
      return;
    }
    this.removeFace(face.id);
    for (const region of valid) {
      this.createFaceRaw(region.outer, region.holes, { ...props, ...this.valuesOn(picture, region.outer, region.holes) });
    }
  }

  pointInLoops(outer: number[], holes: number[][], normal: V3, point: V3): boolean {
    const anchor = this.positionOf(outer[0]);
    const { basisU, basisV } = planeBasis(normal);
    const point2D = to2D([point], anchor, basisU, basisV)[0];
    if (
      !pointInPolygon2D(
        point2D,
        to2D(
          outer.map((x) => this.positionOf(x)),
          anchor,
          basisU,
          basisV,
        ),
      )
    ) {
      return false;
    }
    for (const hole of holes) {
      if (
        pointInPolygon2D(
          point2D,
          to2D(
            hole.map((x) => this.positionOf(x)),
            anchor,
            basisU,
            basisV,
          ),
        )
      ) {
        return false;
      }
    }
    return true;
  }

  private coplanarSame(face: Face, other: Face) {
    const normalA = this.faceNormal(face),
      normalB = this.faceNormal(other);
    return (
      normalA.dot(normalB) > 1 - 1e-6 &&
      Math.abs(this.positionOf(other.outer[0]).clone().sub(this.positionOf(face.outer[0])).dot(normalA)) < PLANE_TOL
    );
  }

  /** Erase an edge. Two coplanar faces separated by it are merged (SketchUp "healing"). */
  eraseEdge(edgeId: number, heal = true) {
    const edge = this.edges.get(edgeId);
    if (!edge) {
      return;
    }
    const faces = this.facesOfEdge(edgeId);
    if (heal && faces.length === 2 && this.coplanarSame(faces[0], faces[1]) && faces[0].material === faces[1].material) {
      const [faceA, faceB] = faces;
      const normal = this.faceNormal(faceA),
        anchor = this.positionOf(faceA.outer[0]).clone();
      const shapeA = { outer: [...faceA.outer], holes: faceA.holes.map((hole) => [...hole]) },
        shapeB = { outer: [...faceB.outer], holes: faceB.holes.map((hole) => [...hole]) };
      const edgeIds = new Set([...this.faceEdges(faceA), ...this.faceEdges(faceB)].map((x) => x.id));
      // two faces can touch along several edges (the last slice of a ring): all of them go, or a ring is no ring with a hole
      const idsOfB = new Set(this.faceEdges(faceB).map((x) => x.id));
      const shared = this.faceEdges(faceA).filter((x) => idsOfB.has(x.id));
      for (const { id } of shared) {
        edgeIds.delete(id);
      }
      const props = { material: faceA.material, backMaterial: faceA.backMaterial, tag: faceA.tag };
      const area = this.faceArea(faceA) + this.faceArea(faceB);
      // the larger face says how the picture goes on
      const picture = this.cornerMaps(this.faceArea(faceA) >= this.faceArea(faceB) ? faceA : faceB);
      const keep1 = { ...faceA, outer: [...faceA.outer], holes: faceA.holes.map((hole) => [...hole]) },
        keep2 = { ...faceB, outer: [...faceB.outer], holes: faceB.holes.map((hole) => [...hole]) };
      const removed = shared.map((x) => ({ id: x.id, start: x.start, end: x.end, props: { soft: x.soft, hidden: x.hidden, tag: x.tag } }));
      for (const { id } of removed) {
        this.removeEdgeRaw(id);
      }
      const regions = this.extractCycles(edgeIds, normal, anchor);
      const made: Face[] = [];
      for (const region of regions) {
        const sample = this.samplePoint(region.outer, region.holes);
        if (!sample) {
          continue;
        }
        if (
          this.pointInLoops(shapeA.outer, shapeA.holes, normal, sample) ||
          this.pointInLoops(shapeB.outer, shapeB.holes, normal, sample)
        ) {
          const face = this.createFaceRaw(region.outer, region.holes, {
            ...props,
            ...this.valuesOn(picture, region.outer, region.holes),
          });
          if (face) {
            made.push(face);
          }
        }
      }
      const got = made.reduce((sum, face) => sum + this.faceArea(face), 0);
      if (Math.abs(got - area) > Math.max(1e-9, area * 1e-6)) {
        // merge would lose area (non-simple outline) – keep the two faces as they were
        for (const face of made) {
          this.removeFace(face.id);
        }
        for (const { id, start, end, props: edgeProps } of removed) {
          this.createEdgeRaw(start, end, edgeProps, id);
        }
        this.createFaceRaw(keep1.outer, keep1.holes, { ...copiedLook(keep1), hidden: keep1.hidden }, keep1.id);
        this.createFaceRaw(keep2.outer, keep2.holes, { ...copiedLook(keep2), hidden: keep2.hidden }, keep2.id);
        return;
      }
      // an edge with the merged face on both sides belongs to no outline: left alone it stays as a stray line
      for (const id of edgeIds) {
        if (this.edges.has(id) && !this.facesOfEdge(id).length) {
          this.eraseEdge(id, false);
        }
      }
      const ends = removed.flatMap(({ start, end }) => [start, end]);
      this.healCollinear(ends);
      this.removeOrphanVertices(ends);
    } else {
      this.removeEdgeRaw(edgeId);
    }
    this.removeOrphanVertices([edge.start, edge.end]);
  }

  /** Remove vertices that only join two collinear edges with identical faces. */
  healCollinear(vertexIds: Iterable<number>) {
    for (const vertexId of vertexIds) {
      if (!this.vertices.has(vertexId)) {
        continue;
      }
      const edges = this.edgesOfVertex(vertexId);
      if (edges.length !== 2) {
        continue;
      }
      const vertexA = edges[0].start === vertexId ? edges[0].end : edges[0].start,
        vertexB = edges[1].start === vertexId ? edges[1].end : edges[1].start;
      if (!isCollinear(this.positionOf(vertexA), this.positionOf(vertexId), this.positionOf(vertexB))) {
        continue;
      }
      const facesA = new Set(this.facesOfEdge(edges[0].id).map((face) => face.id)),
        facesB = this.facesOfEdge(edges[1].id).map((face) => face.id);
      if (facesB.length === 0 || facesA.size !== facesB.length || !facesB.every((x) => facesA.has(x))) {
        continue;
      }
      if (this.edgeBetween(vertexA, vertexB)) {
        continue;
      }
      const faces = this.facesOfEdge(edges[0].id);
      // a face that passes the vertex twice (a pinched outline, e.g. where boolean cuts meet at a corner) or uses it
      // without these edges would keep a corner that no longer exists
      if (
        this.facesOfVertex(vertexId).length !== faces.length ||
        faces.some(
          (face) =>
            this.loops(face)
              .flat()
              .filter((vertex) => vertex === vertexId).length !== 1,
        )
      ) {
        continue;
      }
      const props = { soft: edges[0].soft, hidden: edges[0].hidden, tag: edges[0].tag };
      for (const face of faces) {
        for (const edge of this.faceEdges(face)) {
          this.eFaces.get(edge.id)?.delete(face.id);
        }
      }
      for (const face of faces) {
        let first = 0;
        for (const loop of this.loops(face)) {
          const i = loop.indexOf(vertexId);
          if (i >= 0) {
            loop.splice(i, 1);
            const corner = first + i;
            Object.assign(
              face,
              changeCorners(face, (values, size) => values.filter((_, at) => Math.floor(at / size) !== corner)),
            );
          }
          first += loop.length;
        }
      }
      this.eFaces.set(edges[0].id, new Set());
      this.eFaces.set(edges[1].id, new Set());
      this.removeEdgeRaw(edges[0].id);
      this.removeEdgeRaw(edges[1].id);
      this.createEdgeRaw(vertexA, vertexB, props);
      for (const face of faces) {
        for (const edge of this.faceEdges(face)) {
          if (!this.eFaces.has(edge.id)) {
            this.eFaces.set(edge.id, new Set());
          }
          this.eFaces.get(edge.id)!.add(face.id);
        }
      }
      for (const face of faces) {
        this.indexFace(face);
      }
      this.vertices.delete(vertexId);
      this.vEdges.delete(vertexId);
    }
  }

  /** Merge coplanar faces across the given edges. */
  mergeCoplanar(edgeIds: Iterable<number>) {
    for (const id of [...edgeIds]) {
      const edge = this.edges.get(id);
      if (!edge) {
        continue;
      }
      const faces = this.facesOfEdge(id);
      if (
        faces.length === 2 &&
        this.coplanarSame(faces[0], faces[1]) &&
        faces[0].material === faces[1].material &&
        this.samePicture(faces[0], faces[1])
      ) {
        this.eraseEdge(id, true);
      }
    }
  }

  /**
   * Merges a whole mesh at once: triangles in one plane are grouped, and each group's outline is found once. Merging
   * edge by edge (`mergeCoplanar`) goes over the growing outline each time – minutes for a detailed part. A group whose
   * outline is not simple (it touches itself in a point) stays as it is. Faces with texture coordinates or corner colours only join with
   * `pictures`, where those run on: plugins count on the corners they gave.
   */
  mergeMeshFaces({ pictures = false } = {}) {
    const leader = new Map<number, number>();
    const leaderOf = (id: number): number => {
      let root = id;
      while (leader.has(root)) {
        root = leader.get(root)!;
      }
      // all on the way point straight to it: chains across a flat area would grow as long as it is
      for (let at = id; at !== root;) {
        const next = leader.get(at)!;
        leader.set(at, root);
        at = next;
      }
      return root;
    };
    const normalOf = this.knownNormals();
    for (const edge of this.edges.values()) {
      const faces = this.facesOfEdge(edge.id);
      if (
        faces.length === 2 &&
        faces[0].material === faces[1].material &&
        faces[0].backMaterial === faces[1].backMaterial &&
        // opposite normals too: slivers folded over by rounding in the file would pinch the outline
        Math.abs(normalOf(faces[0]).dot(normalOf(faces[1]))) > 1 - 1e-6 &&
        Math.abs(this.positionOf(faces[1].outer[0]).clone().sub(this.positionOf(faces[0].outer[0])).dot(normalOf(faces[0]))) < PLANE_TOL &&
        (pictures || !faces.some(hasCornerValues)) &&
        this.samePicture(faces[0], faces[1])
      ) {
        const [first, second] = [leaderOf(faces[0].id), leaderOf(faces[1].id)];
        if (first !== second) {
          leader.set(first, second);
        }
      }
    }
    const groups = new Map<number, Face[]>();
    for (const face of this.faces.values()) {
      const root = leaderOf(face.id);
      const group = groups.get(root);
      if (group) {
        group.push(face);
      } else {
        groups.set(root, [face]);
      }
    }
    for (const group of groups.values()) {
      if (group.length < 2) {
        continue;
      }
      const inGroup = new Map<number, number>();
      for (const face of group) {
        for (const { id } of this.faceEdges(face)) {
          inGroup.set(id, (inGroup.get(id) ?? 0) + 1);
        }
      }
      const outline = [...inGroup].filter(([, count]) => count === 1).map(([id]) => id);
      const first = group.reduce((largest, face) => (this.faceArea(face) > this.faceArea(largest) ? face : largest));
      // small steps of the picture from face to face may add up: then they stay apart
      const picture = this.cornerMaps(first);
      if (!group.every((face) => this.follows(picture, face))) {
        continue;
      }
      const normal = this.faceNormal(first);
      const cycles = this.extractCycles(outline, normal, this.positionOf(first.outer[0]).clone(), true);
      // a hole also comes back as a region of its own (its inside)
      const holeVertices = new Set(cycles.flatMap(({ holes }) => holes.flat()));
      const regions = cycles.filter(({ outer }) => !holeVertices.has(outer[0]));
      const areaOf = (loop: number[]) => polygonArea(loop.map((vertex) => this.positionOf(vertex)));
      const wanted = group.reduce((sum, face) => sum + Math.sign(this.faceNormal(face).dot(normal)) * this.faceArea(face), 0);
      const found = regions.reduce(
        (sum, { outer, holes }) => sum + areaOf(outer) - holes.reduce((inner, hole) => inner + areaOf(hole), 0),
        0,
      );
      // float rounding of many small triangles adds up to about 1e-5 – a wrong outline is off by far more
      if (Math.abs(found - wanted) > Math.max(1e-12, wanted * 1e-4)) {
        continue;
      }
      const props = { material: first.material, backMaterial: first.backMaterial, tag: first.tag };
      const vertices = new Set(group.flatMap((face) => [...face.outer, ...face.holes.flat()]));
      for (const face of group) {
        this.removeFace(face.id);
      }
      for (const [id, count] of inGroup) {
        if (count > 1) {
          this.removeEdgeRaw(id);
        }
      }
      for (const { outer, holes } of regions) {
        this.createFaceRaw(outer, holes, { ...props, ...this.valuesOn(picture, outer, holes) });
      }
      this.removeOrphanVertices(vertices);
    }
  }

  /**
   * The faces that look like one with this one: joined over soft edges that turn by less than `minCos`. A curved
   * surface cannot be one flat face, but it can be picked and painted as one.
   */
  smoothSurface(start: Face, minCos: number) {
    const surface = new Set([start]);
    for (const face of surface) {
      const normal = this.faceNormal(face);
      for (const edge of this.faceEdges(face)) {
        if (edge.soft) {
          for (const other of this.facesOfEdge(edge.id)) {
            if (!surface.has(other) && this.faceNormal(other).dot(normal) > minCos) {
              surface.add(other);
            }
          }
        }
      }
    }
    return [...surface];
  }

  /**
   * How a face looks lit at one of its corners: averaged with the faces around that corner that are joined by soft
   * edges, so a curve made of flat strips looks round. Faces turned by more than `minCos` keep their own corner,
   * and big faces count for more, so a flat side stays flat. `known` keeps what the corners of one build share.
   */
  smoothNormal(face: Face, vertexId: number, minCos: number, known: SmoothKnown) {
    const lookOf = (of: Face) => {
      let look = known.looks.get(of.id);
      if (!look) {
        look = { normal: this.faceNormal(of), area: this.faceArea(of) };
        known.looks.set(of.id, look);
      }
      return look;
    };
    const own = lookOf(face).normal;
    const sum = own.clone().multiplyScalar(lookOf(face).area);
    const seen = new Set([face.id]);
    const pending = [face];
    let joined = known.joined.get(vertexId);
    if (!joined) {
      joined = this.edgesOfVertex(vertexId).flatMap((edge) => (edge.soft ? [this.facesOfEdge(edge.id)] : []));
      known.joined.set(vertexId, joined);
    }
    while (pending.length) {
      const current = pending.pop()!;
      for (const faces of joined) {
        if (!faces.includes(current)) {
          continue;
        }
        for (const other of faces) {
          if (seen.has(other.id)) {
            continue;
          }
          const { normal, area } = lookOf(other);
          if (normal.dot(own) > minCos) {
            seen.add(other.id);
            sum.addScaledVector(normal, area);
            pending.push(other);
          }
        }
      }
    }
    return sum.normalize();
  }

  /** Merge vertex src into dst (topology repair after moves). */
  mergeVertexInto(src: number, dst: number) {
    if (src === dst || !this.vertices.has(src) || !this.vertices.has(dst)) {
      return;
    }
    const faces = this.facesOfVertex(src).map((face) => ({ ...face, outer: [...face.outer], holes: face.holes.map((hole) => [...hole]) }));
    const edges = this.edgesOfVertex(src).map((edge) => ({ ...edge }));
    for (const face of faces) {
      this.removeFace(face.id);
    }
    for (const edge of edges) {
      this.removeEdgeRaw(edge.id);
    }
    for (const edge of edges) {
      const other = edge.start === src ? edge.end : edge.start;
      if (other !== dst) {
        this.createEdgeRaw(dst, other, { soft: edge.soft, hidden: edge.hidden, tag: edge.tag });
      }
    }
    this.vertices.delete(src);
    this.vEdges.delete(src);
    for (const face of faces) {
      const rep = (loop: number[]) => this.cleanLoop(loop.map((vertex) => (vertex === src ? dst : vertex)));
      const outer = rep(face.outer);
      const holes = face.holes.map(rep).filter((hole) => hole.length >= 3);
      if (new Set(outer).size !== outer.length) {
        continue;
      }
      // each corner keeps its place in the picture and its colour
      const places = new Map([...face.outer, ...face.holes.flat()].map((vertex, corner) => [vertex === src ? dst : vertex, corner]));
      const kept = [...outer, ...holes.flat()].map((vertex) => places.get(vertex)!);
      const values = changeCorners(face, (list, size) => kept.flatMap((corner) => list.slice(corner * size, (corner + 1) * size)));
      this.createFaceRaw(outer, holes, { ...copiedLook(face), ...values }, face.id);
    }
  }

  /** After moving vertices: weld coincident vertices, drop degenerate faces, merge coplanar. */
  weld(vertexIds: Iterable<number>) {
    const touched = new Set<number>();
    this.invalidateHash();
    for (const vertexId of [...vertexIds]) {
      if (!this.vertices.has(vertexId)) {
        continue;
      }
      const point = this.positionOf(vertexId);
      let target: number | undefined;
      {
        const cell = Entities.CELL;
        if (!this.vhash) {
          this.vhash = new Map();
          for (const x of this.vertices.values()) {
            this.hashInsert(x.id, x.position);
          }
        }
        const cellX = Math.floor(point.x / cell),
          cellY = Math.floor(point.y / cell),
          cellZ = Math.floor(point.z / cell);
        for (let offsetX = -1; offsetX <= 1 && target == null; offsetX++) {
          for (let offsetY = -1; offsetY <= 1 && target == null; offsetY++) {
            for (let offsetZ = -1; offsetZ <= 1 && target == null; offsetZ++) {
              for (const id of this.vhash.get(this.cellKey(cellX + offsetX, cellY + offsetY, cellZ + offsetZ)) ?? []) {
                if (id === vertexId) {
                  continue;
                }
                const vertex = this.vertices.get(id);
                if (vertex && vertex.position.distanceToSquared(point) < LEN_EPS * LEN_EPS) {
                  target = id;
                  break;
                }
              }
            }
          }
        }
      }
      if (target != null) {
        this.mergeVertexInto(vertexId, target);
        touched.add(target);
      }
    }
    for (const face of [...this.faces.values()]) {
      if (this.faceArea(face) < 1e-10) {
        this.removeFace(face.id);
      }
    }
    const edgeIds = new Set<number>();
    for (const vertex of touched) {
      for (const edge of this.edgesOfVertex(vertex)) {
        edgeIds.add(edge.id);
      }
    }
    this.mergeCoplanar(edgeIds);
    this.removeLooseInnerEdges(edgeIds);
    this.healCollinear(touched);
  }

  /** Remove edges without faces that lie flat inside a face (left-overs of merges). */
  removeLooseInnerEdges(edgeIds: Iterable<number>) {
    for (const id of [...edgeIds]) {
      const edge = this.edges.get(id);
      if (!edge || this.facesOfEdge(id).length) {
        continue;
      }
      const middle = this.positionOf(edge.start).clone().add(this.positionOf(edge.end)).multiplyScalar(0.5);
      for (const face of this.faces.values()) {
        if (this.pointInFace(face, middle)) {
          this.eraseEdge(id, false);
          break;
        }
      }
    }
  }

  moveVertices(vertexIds: Iterable<number>, matrix: THREE.Matrix4) {
    for (const vertex of vertexIds) {
      this.vertices.get(vertex)?.position.applyMatrix4(matrix);
    }
    this.invalidateHash();
  }

  /**
   * SketchUp Push/Pull. Returns the moved/created face id.
   * `keepFace` (Ctrl in SketchUp) leaves the original face in place and always builds new geometry.
   * Faces that end up lying on an opposite face of existing geometry cancel each other out, so pushing a
   * face onto the parallel back side cuts a hole and pushing part of a face back removes that volume.
   */
  pushPull(faceId: number, distance: number, opts: { keepFace?: boolean } = {}): number | null {
    const sourceFace = this.faces.get(faceId);
    if (!sourceFace || Math.abs(distance) < LEN_EPS) {
      return faceId;
    }
    const normal = this.faceNormal(sourceFace);
    const loops = this.loops(sourceFace);
    const edges = this.faceEdges(sourceFace);
    const others = edges.map((edge) => this.facesOfEdge(edge.id).filter((face) => face.id !== faceId));
    // stretch: all adjacent faces are perpendicular → just translate the face
    const stretch = !opts.keepFace && others.every((faces) => faces.length === 1 && Math.abs(this.faceNormal(faces[0]).dot(normal)) < 1e-6);
    if (stretch) {
      const vertexIds = new Set(this.faceVertices(sourceFace));
      const matrix = new THREE.Matrix4().makeTranslation(normal.x * distance, normal.y * distance, normal.z * distance);
      this.moveVertices(vertexIds, matrix);
      this.splitEdgesAtVertices(vertexIds);
      this.weld(vertexIds);
      if (!this.faces.has(faceId)) {
        return null;
      }
      // stretched onto the opposite side of the solid (e.g. a recess pushed on to the back face) → hole
      const moved = this.faces.get(faceId)!;
      const rim = this.faceEdges(moved).map((edge) => edge.id);
      const touched = this.cancelCoincidentFaces([moved]);
      this.eraseOrphanEdges(rim, touched);
      this.healCollinear(touched);
      return this.faces.has(faceId) ? faceId : null;
    }
    // the original face disappears when material lies behind it: every edge touches a coplanar neighbour
    // (face drawn on a larger face) or a face on its back side (part of a solid) – in both directions,
    // pulled out the volume grows from it, pushed in its place becomes empty
    const anchor = this.positionOf(sourceFace.outer[0]).clone();
    const embedded =
      !opts.keepFace &&
      others.every((faces) =>
        faces.some((face) => {
          const otherNormal = this.faceNormal(face);
          const coplanar =
            Math.abs(Math.abs(otherNormal.dot(normal)) - 1) < 1e-6 &&
            Math.abs(this.positionOf(face.outer[0]).clone().sub(anchor).dot(normal)) < PLANE_TOL;
          return coplanar || this.faceCenter(face).sub(anchor).dot(normal) < -1e-6;
        }),
      );
    const props = { material: sourceFace.material, backMaterial: sourceFace.backMaterial, tag: sourceFace.tag };
    const map = new Map<number, number>();
    // new corners weld onto existing vertices and split the edges they land on (pushing onto other geometry)
    for (const vertex of new Set(loops.flat())) {
      map.set(vertex, this.addVertex(this.positionOf(vertex).clone().addScaledVector(normal, distance)));
    }
    this.splitEdgesAtVertices(new Set(map.values()));
    const reverseSides = !embedded && !opts.keepFace && distance < 0;
    const created: Face[] = [];
    const orphanCandidates = new Set(edges.map((edge) => edge.id));
    for (const loop of this.loops(sourceFace)) {
      for (let i = 0; i < loop.length; i++) {
        const vertexA = loop[i],
          vertexB = loop[(i + 1) % loop.length];
        const quad = [vertexA, vertexB, map.get(vertexB)!, map.get(vertexA)!];
        if (reverseSides) {
          quad.reverse();
        }
        const face = this.addPushPullFace(quad, [], { material: props.material }, orphanCandidates);
        if (face) {
          created.push(face);
        }
      }
    }
    const sourceOuter = sourceFace.outer.filter((vertex) => map.has(vertex)),
      sourceHoles = sourceFace.holes.map((hole) => hole.filter((vertex) => map.has(vertex)));
    const top = this.addPushPullFace(
      sourceOuter.map((vertex) => map.get(vertex)!),
      sourceHoles.map((hole) => hole.map((vertex) => map.get(vertex)!)),
      { ...props, uv: sourceFace.uv, uv2: sourceFace.uv2, colors: sourceFace.colors },
      orphanCandidates,
    );
    if (top) {
      created.push(top);
    }
    if (embedded) {
      this.removeFace(faceId);
    } else if (!opts.keepFace) {
      if (distance > 0) {
        this.reverseFace(sourceFace);
      } else if (top) {
        this.reverseFace(top);
      }
    }
    // vertical edges of curved profiles (circles, arcs) become soft like in SketchUp
    const sideEdges: number[] = [];
    for (const vertex of map.keys()) {
      const edge = this.edgeBetween(vertex, map.get(vertex)!);
      if (edge) {
        sideEdges.push(edge.id);
      }
    }
    this.autoSoften(sideEdges);
    const touched = this.cancelCoincidentFaces(created);
    // edges left without any face (e.g. the rim of a face that was pushed back flush) go away
    this.eraseOrphanEdges(orphanCandidates, touched);
    const mergeEdges = new Set(edges.map((edge) => edge.id));
    for (const face of created) {
      if (this.faces.has(face.id)) {
        for (const edge of this.faceEdges(face)) {
          mergeEdges.add(edge.id);
        }
      }
    }
    this.mergeCoplanar([...mergeEdges].filter((id) => this.edges.has(id)));
    this.healCollinear(touched);
    return top && this.faces.has(top.id) ? top.id : null;
  }

  /** Erase those of the given edges that no longer border any face; their remaining ends are added to `touched`. */
  private eraseOrphanEdges(edgeIds: Iterable<number>, touched: Set<number>) {
    for (const id of edgeIds) {
      const edge = this.edges.get(id);
      if (!edge || this.facesOfEdge(id).length) {
        continue;
      }
      touched.add(edge.start);
      touched.add(edge.end);
      this.eraseEdge(id, false);
    }
    for (const vertex of [...touched]) {
      if (!this.vertices.has(vertex)) {
        touched.delete(vertex);
      }
    }
  }

  /** Split every edge on which one of the given vertices lies (between its ends). */
  private splitEdgesAtVertices(vertexIds: Set<number>) {
    if (!vertexIds.size) {
      return;
    }
    const box = new THREE.Box3();
    for (const vertex of vertexIds) {
      box.expandByPoint(this.positionOf(vertex));
    }
    box.expandByScalar(LEN_EPS);
    const edgeBox = new THREE.Box3();
    for (const edge of [...this.edges.values()]) {
      if (!this.edges.has(edge.id)) {
        continue;
      }
      edgeBox.makeEmpty().expandByPoint(this.positionOf(edge.start)).expandByPoint(this.positionOf(edge.end));
      if (!edgeBox.intersectsBox(box)) {
        continue;
      }
      let current: Edge | undefined = edge;
      const pending = [current];
      while ((current = pending.pop())) {
        if (!this.edges.has(current.id)) {
          continue;
        }
        const start = this.positionOf(current.start),
          end = this.positionOf(current.end);
        for (const vertex of vertexIds) {
          if (vertex === current.start || vertex === current.end) {
            continue;
          }
          if (!pointOnSegmentInterior(this.positionOf(vertex), start, end)) {
            continue;
          }
          const halves = this.splitEdge(current.id, vertex);
          if (halves) {
            pending.push(...halves);
          }
          break;
        }
      }
    }
  }

  /**
   * Face creation for push/pull: a face with the same corners as an existing one but opposite orientation
   * means both lie back to back – neither is kept (the volume between them is gone).
   */
  private addPushPullFace(outer: number[], holes: number[][], props: Partial<Face>, orphanCandidates: Set<number>): Face | null {
    const cleaned = this.cleanLoop(outer);
    if (cleaned.length < 3 || new Set(cleaned).size !== cleaned.length) {
      return null;
    }
    const existing = this.findFaceByOuter(cleaned);
    if (existing) {
      if (this.faceNormal(existing).dot(polygonNormal(cleaned.map((vertex) => this.positionOf(vertex)))) < 0) {
        for (const edge of this.faceEdges(existing)) {
          orphanCandidates.add(edge.id);
        }
        this.removeFace(existing.id);
      }
      return null;
    }
    return this.createFaceRaw(cleaned, holes, props);
  }

  /**
   * Faces made by push/pull that lie on an existing face of opposite orientation cancel out where they
   * overlap: the overlapping part disappears from both, the rest of each face stays. Returns touched vertices.
   */
  private cancelCoincidentFaces(created: Face[]): Set<number> {
    const touched = new Set<number>();
    const createdIds = new Set(created.map((face) => face.id));
    const area = new THREE.Box3();
    for (const face of created) {
      for (const vertex of this.faceVertices(face)) {
        area.expandByPoint(this.positionOf(vertex));
      }
    }
    area.expandByScalar(LEN_EPS);
    const faceBox = (face: Face) => {
      const box = new THREE.Box3();
      for (const vertex of face.outer) {
        box.expandByPoint(this.positionOf(vertex));
      }
      return box.expandByScalar(LEN_EPS);
    };
    const candidates = [...this.faces.values()].filter((face) => !createdIds.has(face.id) && faceBox(face).intersectsBox(area));
    for (const face of created) {
      if (!this.faces.has(face.id)) {
        continue;
      }
      const normal = this.faceNormal(face),
        anchor = this.positionOf(face.outer[0]);
      const ownBox = faceBox(face);
      for (const other of candidates) {
        if (!this.faces.has(face.id)) {
          break;
        }
        if (!this.faces.has(other.id) || !faceBox(other).intersectsBox(ownBox)) {
          continue;
        }
        const otherNormal = this.faceNormal(other);
        if (otherNormal.dot(normal) > -1 + 1e-6) {
          continue;
        }
        if (Math.abs(this.positionOf(other.outer[0]).clone().sub(anchor).dot(normal)) > PLANE_TOL) {
          continue;
        }
        this.subtractOverlap(face, other, touched);
      }
    }
    return touched;
  }

  /** Remove the region two coplanar, oppositely oriented faces share; returns false when they do not overlap. */
  private subtractOverlap(created: Face, existing: Face, touched: Set<number>): boolean {
    const normal = this.faceNormal(existing),
      anchor = this.positionOf(existing.outer[0]).clone();
    // make the outlines meet at shared points: corners on the other outline and crossing edges
    this.splitEdgesAtVertices(new Set([...this.faceVertices(created), ...this.faceVertices(existing)]));
    if (!this.faces.has(created.id) || !this.faces.has(existing.id)) {
      return false;
    }
    for (const edgeA of this.faceEdges(created)) {
      for (const edgeB of this.faceEdges(existing)) {
        if (!this.edges.has(edgeA.id) || !this.edges.has(edgeB.id)) {
          continue;
        }
        const startA = this.positionOf(edgeA.start),
          endA = this.positionOf(edgeA.end),
          startB = this.positionOf(edgeB.start),
          endB = this.positionOf(edgeB.end);
        const closest = segmentSegmentClosest(startA, endA, startB, endB);
        if (
          closest.c1.distanceTo(closest.c2) > LEN_EPS ||
          closest.s <= 1e-7 ||
          closest.s >= 1 - 1e-7 ||
          closest.t <= 1e-7 ||
          closest.t >= 1 - 1e-7
        ) {
          continue;
        }
        if (endA.clone().sub(startA).normalize().cross(endB.clone().sub(startB).normalize()).length() < 1e-6) {
          continue;
        }
        const crossing = this.addVertex(closest.c1);
        this.splitEdgesAtVertices(new Set([crossing]));
      }
    }
    const shapeA = { outer: [...created.outer], holes: created.holes.map((hole) => [...hole]) };
    const shapeB = { outer: [...existing.outer], holes: existing.holes.map((hole) => [...hole]) };
    const edgeIds = new Set([...this.faceEdges(created), ...this.faceEdges(existing)].map((edge) => edge.id));
    const regions = this.extractCycles(edgeIds, normal, anchor).map((region) => {
      const sample = this.samplePoint(region.outer, region.holes);
      return {
        ...region,
        inCreated: !!sample && this.pointInLoops(shapeA.outer, shapeA.holes, normal, sample),
        inExisting: !!sample && this.pointInLoops(shapeB.outer, shapeB.holes, normal, sample),
      };
    });
    if (!regions.some((region) => region.inCreated && region.inExisting)) {
      return false;
    }
    const propsA = { material: created.material, backMaterial: created.backMaterial, tag: created.tag };
    const propsB = { material: existing.material, backMaterial: existing.backMaterial, tag: existing.tag, hidden: existing.hidden };
    const picture = this.cornerMaps(existing);
    this.removeFace(created.id);
    this.removeFace(existing.id);
    for (const region of regions) {
      if (region.inCreated === region.inExisting) {
        continue;
      }
      const face = this.createFaceRaw(
        region.outer,
        region.holes,
        region.inExisting ? { ...propsB, ...this.valuesOn(picture, region.outer, region.holes) } : propsA,
      );
      // regions follow the existing face's normal; the created face pointed the other way
      if (face && region.inCreated) {
        this.reverseFace(face);
      }
    }
    this.eraseOrphanEdges(edgeIds, touched);
    return true;
  }

  /** Split edges at vertices lying on them (T-junctions), making meshes watertight. */
  repairTJunctions() {
    let changed = true,
      guard = 0;
    while (changed && guard++ < 20) {
      changed = false;
      for (const edge of [...this.edges.values()]) {
        if (!this.edges.has(edge.id)) {
          continue;
        }
        const start = this.positionOf(edge.start),
          end = this.positionOf(edge.end);
        const box = new THREE.Box3().setFromPoints([start, end]).expandByScalar(LEN_EPS);
        for (const vertex of this.vertices.values()) {
          if (vertex.id === edge.start || vertex.id === edge.end || !box.containsPoint(vertex.position)) {
            continue;
          }
          if (pointOnSegmentInterior(vertex.position, start, end)) {
            this.splitEdge(edge.id, vertex.id);
            changed = true;
            break;
          }
        }
      }
    }
  }

  /** Soften edges between faces that meet at a shallow angle (default 20°). */
  autoSoften(edgeIds: Iterable<number>, maxDeg = 20) {
    const cosLimit = Math.cos((maxDeg * Math.PI) / 180);
    const normalOf = this.knownNormals();
    for (const id of edgeIds) {
      const edge = this.edges.get(id);
      if (!edge) {
        continue;
      }
      const faces = this.facesOfEdge(id);
      if (faces.length !== 2) {
        continue;
      }
      const cosAngle = normalOf(faces[0]).dot(normalOf(faces[1]));
      if (cosAngle > cosLimit && cosAngle < 1 - 1e-6) {
        edge.soft = true;
      }
    }
  }

  /**
   * For meshes from elsewhere (imports, OpenSCAD, solid tools): edges between faces in one plane that
   * could not be merged (the outline would not be simple) are no lines of the shape – they are hidden
   * like soft ones. A change of material stays visible. Not for drawn models: a line on a face is meant.
   */
  softenFlatEdges(edgeIds: Iterable<number>) {
    const normalOf = this.knownNormals();
    for (const id of edgeIds) {
      const edge = this.edges.get(id);
      const faces = edge ? this.facesOfEdge(id) : [];
      if (
        edge &&
        faces.length === 2 &&
        faces[0].material === faces[1].material &&
        // opposite normals: a sliver folded back onto its neighbour by rounding in the file
        Math.abs(normalOf(faces[0]).dot(normalOf(faces[1]))) >= 1 - 1e-6
      ) {
        edge.soft = true;
      }
    }
  }

  /** Follow Me: sweep a face along a path (polyline in local coordinates). */
  followMe(faceId: number, path: V3[], closed: boolean): boolean {
    const profileFace = this.faces.get(faceId);
    if (!profileFace || path.length < 2) {
      return false;
    }
    const pathLength = path.length;
    const segs = closed ? pathLength : pathLength - 1;
    const dirs: V3[] = [];
    for (let i = 0; i < segs; i++) {
      dirs.push(path[(i + 1) % pathLength].clone().sub(path[i]).normalize());
    }
    const miter = (j: number): V3 => {
      if (!closed && j === 0) {
        return dirs[0].clone();
      }
      if (!closed && j === pathLength - 1) {
        return dirs[segs - 1].clone();
      }
      const incoming = dirs[(j - 1 + segs) % segs],
        outgoing = dirs[j % segs];
      const bisector = incoming.clone().add(outgoing);
      return bisector.lengthSq() < 1e-10 ? outgoing.clone() : bisector.normalize();
    };
    const project = (x: V3, direction: V3, planePoint: V3, planeNormal: V3) => {
      const den = direction.dot(planeNormal);
      if (Math.abs(den) < 1e-9) {
        return x.clone();
      }
      return x.clone().addScaledVector(direction, planePoint.clone().sub(x).dot(planeNormal) / den);
    };
    const loops = this.loops(profileFace).map((loop) => loop.map((vertex) => this.positionOf(vertex).clone()));
    // orient profile so its normal points backwards along the path start
    const profN = this.faceNormal(profileFace);
    const rings: V3[][][] = [];
    let first = loops;
    if (closed) {
      first = loops.map((loop) => loop.map((point) => project(point, dirs[0], path[0], miter(0))));
    }
    rings.push(first);
    const count = closed ? pathLength : pathLength - 1;
    for (let j = 1; j <= count; j++) {
      const idx = j % pathLength;
      const direction = dirs[j - 1];
      if (closed && j === pathLength) {
        rings.push(rings[0]);
        break;
      }
      rings.push(rings[j - 1].map((loop) => loop.map((point) => project(point, direction, path[idx], miter(idx)))));
    }
    const vertexId = rings.map((ring) => ring.map((loop) => loop.map((point) => this.addVertex(point))));
    if (closed) {
      vertexId[vertexId.length - 1] = vertexId[0];
    }
    const newFaces: Face[] = [];
    const flip = profN.dot(dirs[0]) > 0; // profile normal should point against the sweep direction
    for (let j = 0; j < vertexId.length - 1; j++) {
      for (let loopIndex = 0; loopIndex < vertexId[j].length; loopIndex++) {
        const loopA = vertexId[j][loopIndex],
          loopB = vertexId[j + 1][loopIndex];
        const loopLength = loopA.length;
        for (let k = 0; k < loopLength; k++) {
          let quad = [loopA[k], loopA[(k + 1) % loopLength], loopB[(k + 1) % loopLength], loopB[k]];
          if (!flip) {
            quad = quad.reverse();
          }
          const face = this.createFaceRaw(quad, [], { material: profileFace.material });
          if (face) {
            newFaces.push(face);
          }
        }
      }
    }
    if (closed) {
      this.removeFace(faceId);
    } else {
      if (flip) {
        this.reverseFace(profileFace);
      }
      const last = vertexId[vertexId.length - 1];
      const cap = this.createFaceRaw(last[0], last.slice(1), { material: profileFace.material, backMaterial: profileFace.backMaterial });
      if (cap && this.faceNormal(cap).dot(dirs[segs - 1]) < 0) {
        this.reverseFace(cap);
      }
    }
    const edgeIds = new Set<number>();
    for (const face of newFaces) {
      for (const edge of this.faceEdges(face)) {
        edgeIds.add(edge.id);
      }
    }
    this.autoSoften(edgeIds);
    return true;
  }

  /** Offset the outer loop of a face (positive = inward). */
  offsetFace(faceId: number, offsetDistance: number, polyOffset: (pts: V3[], planeNormal: V3, distance: number) => V3[]) {
    const face = this.faces.get(faceId);
    if (!face) {
      return;
    }
    const normal = this.faceNormal(face);
    const pts = this.facePoints(face);
    const off = polyOffset(pts, normal, offsetDistance);
    this.addLoop(off);
  }

  // ---------- entity-level operations ----------
  instanceVertices(): number[] {
    return [];
  }

  collectVertices(refs: EntityRef[]): Set<number> {
    const vertexIds = new Set<number>();
    for (const entityRef of refs) {
      if (entityRef.kind === 'edge') {
        const edge = this.edges.get(entityRef.id);
        if (edge) {
          vertexIds.add(edge.start);
          vertexIds.add(edge.end);
        }
      }
      if (entityRef.kind === 'face') {
        const face = this.faces.get(entityRef.id);
        if (face) {
          this.faceVertices(face).forEach((vertex) => vertexIds.add(vertex));
        }
      }
    }
    return vertexIds;
  }

  transform(refs: EntityRef[], matrix: THREE.Matrix4) {
    const vertexIds = this.collectVertices(refs);
    this.moveVertices(vertexIds, matrix);
    for (const entityRef of refs) {
      if (entityRef.kind === 'instance') {
        const instance = this.instances.get(entityRef.id);
        if (instance) {
          instance.matrix.premultiply(matrix);
        }
      }
    }
    this.weld(vertexIds);
  }

  /** Copy entities with a transform. Returns refs to the copies. */
  copy(refs: EntityRef[], matrix: THREE.Matrix4, defs: DefinitionRegistry): EntityRef[] {
    const out: EntityRef[] = [];
    const faceIds = new Set(refs.filter((entityRef) => entityRef.kind === 'face').map((entityRef) => entityRef.id));
    const edgeIds = new Set(refs.filter((entityRef) => entityRef.kind === 'edge').map((entityRef) => entityRef.id));
    const faces = [...faceIds].map((id) => this.faces.get(id)!).filter(Boolean);
    for (const face of faces) {
      for (const edge of this.faceEdges(face)) {
        edgeIds.add(edge.id);
      }
    }
    const vmap = new Map<number, number>();
    const mapVertex = (vertex: number) => {
      if (!vmap.has(vertex)) {
        vmap.set(vertex, this.rawVertex(this.positionOf(vertex).clone().applyMatrix4(matrix)));
      }
      return vmap.get(vertex)!;
    };
    const edgesData = [...edgeIds]
      .map((id) => this.edges.get(id)!)
      .filter(Boolean)
      .map((edge) => ({ ...edge }));
    const facesData = faces.map((face) => ({ ...face, outer: [...face.outer], holes: face.holes.map((hole) => [...hole]) }));
    const flip = matrix.determinant() < 0;
    for (const edgeData of edgesData) {
      const edge = this.createEdgeRaw(mapVertex(edgeData.start), mapVertex(edgeData.end), {
        soft: edgeData.soft,
        hidden: edgeData.hidden,
        tag: edgeData.tag,
      });
      out.push({ kind: 'edge', id: edge.id });
    }
    for (const faceData of facesData) {
      const face = this.createFaceRaw(
        faceData.outer.map(mapVertex),
        faceData.holes.map((hole) => hole.map(mapVertex)),
        copiedLook(faceData),
      );
      if (face) {
        if (flip) {
          this.reverseFace(face);
        }
        out.push({ kind: 'face', id: face.id });
      }
    }
    for (const entityRef of refs) {
      if (entityRef.kind === 'instance') {
        const sourceInstance = this.instances.get(entityRef.id);
        if (!sourceInstance) {
          continue;
        }
        const def = sourceInstance.definition.isComponent ? sourceInstance.definition : defs.cloneDefinition(sourceInstance.definition);
        const instance = copyInstanceDetails(
          sourceInstance,
          this.addInstance(def, sourceInstance.matrix.clone().premultiply(matrix), sourceInstance.name),
        );
        out.push({ kind: 'instance', id: instance.id });
      }
    }
    return out;
  }

  addInstance(def: Definition, matrix = new THREE.Matrix4(), name = ''): Instance {
    const inst: Instance = { id: newId(), definition: def, matrix, name };
    this.instances.set(inst.id, inst);
    return inst;
  }

  erase(refs: EntityRef[]) {
    for (const entityRef of refs) {
      if (entityRef.kind === 'instance') {
        this.instances.delete(entityRef.id);
      }
    }
    for (const entityRef of refs) {
      if (entityRef.kind === 'edge') {
        this.eraseEdge(entityRef.id, false);
      }
    }
    for (const entityRef of refs) {
      if (entityRef.kind === 'face') {
        this.removeFace(entityRef.id);
      }
    }
    this.removeOrphanVertices();
  }

  /** Moves the referenced raw geometry into a fresh Entities container. */
  extract(refs: EntityRef[]): { entities: Entities; instances: Instance[] } {
    const ent = new Entities();
    const faceIds = new Set(refs.filter((entityRef) => entityRef.kind === 'face').map((entityRef) => entityRef.id));
    const edgeIds = new Set(refs.filter((entityRef) => entityRef.kind === 'edge').map((entityRef) => entityRef.id));
    for (const id of faceIds) {
      const face = this.faces.get(id);
      if (face) {
        this.faceEdges(face).forEach((edge) => edgeIds.add(edge.id));
      }
    }
    const vmap = new Map<number, number>();
    const mapVertex = (vertex: number) => {
      if (!vmap.has(vertex)) {
        vmap.set(vertex, ent.rawVertex(this.positionOf(vertex)));
      }
      return vmap.get(vertex)!;
    };
    for (const id of edgeIds) {
      const edge = this.edges.get(id);
      if (edge) {
        ent.createEdgeRaw(mapVertex(edge.start), mapVertex(edge.end), { soft: edge.soft, hidden: edge.hidden, tag: edge.tag });
      }
    }
    for (const id of faceIds) {
      const face = this.faces.get(id);
      if (face) {
        ent.createFaceRaw(
          face.outer.map(mapVertex),
          face.holes.map((hole) => hole.map(mapVertex)),
          copiedLook(face),
        );
      }
    }
    const insts: Instance[] = [];
    for (const entityRef of refs) {
      if (entityRef.kind === 'instance') {
        const instance = this.instances.get(entityRef.id);
        if (instance) {
          insts.push(instance);
          this.instances.delete(entityRef.id);
        }
      }
    }
    for (const instance of insts) {
      ent.instances.set(instance.id, instance);
    }
    // remove from source: faces, then edges no longer used by any remaining face
    for (const id of faceIds) {
      this.removeFace(id);
    }
    for (const id of edgeIds) {
      if (this.facesOfEdge(id).length === 0) {
        this.eraseEdge(id, false);
      }
    }
    this.removeOrphanVertices();
    return { entities: ent, instances: insts };
  }

  /** Insert all geometry of another Entities container transformed by m. */
  merge(src: Entities, matrix: THREE.Matrix4, defs: DefinitionRegistry, materialOverride?: string, raw = false): EntityRef[] {
    const out: EntityRef[] = [];
    const vmap = new Map<number, number>();
    const mapVertex = (vertex: number) => {
      if (!vmap.has(vertex)) {
        const point = src.positionOf(vertex).clone().applyMatrix4(matrix);
        vmap.set(vertex, raw ? this.rawVertex(point) : this.addVertex(point));
      }
      return vmap.get(vertex)!;
    };
    for (const edge of src.edges.values()) {
      const newEdge = this.createEdgeRaw(mapVertex(edge.start), mapVertex(edge.end), {
        soft: edge.soft,
        hidden: edge.hidden,
        tag: edge.tag,
      });
      out.push({ kind: 'edge', id: newEdge.id });
    }
    const flip = matrix.determinant() < 0;
    for (const sourceFace of src.faces.values()) {
      const face = this.createFaceRaw(
        sourceFace.outer.map(mapVertex),
        sourceFace.holes.map((hole) => hole.map(mapVertex)),
        { ...copiedLook(sourceFace), material: sourceFace.material ?? materialOverride },
      );
      if (face) {
        if (flip) {
          this.reverseFace(face);
        }
        out.push({ kind: 'face', id: face.id });
      }
    }
    for (const childInstance of src.instances.values()) {
      const def = childInstance.definition.isComponent ? childInstance.definition : defs.cloneDefinition(childInstance.definition);
      const instance = copyInstanceDetails(
        childInstance,
        this.addInstance(def, childInstance.matrix.clone().premultiply(matrix), childInstance.name),
      );
      out.push({ kind: 'instance', id: instance.id });
    }
    return out;
  }

  clone(defs: DefinitionRegistry): Entities {
    const entities = new Entities();
    entities.merge(this, new THREE.Matrix4(), defs, undefined, true);
    return entities;
  }

  /** Bounding box in local coordinates (including nested instances). */
  bounds(box = new THREE.Box3(), matrix = new THREE.Matrix4(), hiddenTags?: Set<string>): THREE.Box3 {
    for (const vertex of this.vertices.values()) {
      box.expandByPoint(vertex.position.clone().applyMatrix4(matrix));
    }
    for (const instance of this.instances.values()) {
      if (instance.hidden || (instance.tag && hiddenTags?.has(instance.tag))) {
        continue;
      }
      instance.definition.entities.bounds(box, matrix.clone().multiply(instance.matrix), hiddenTags);
    }
    return box;
  }

  refBounds(refs: EntityRef[]): THREE.Box3 {
    const box = new THREE.Box3();
    for (const vertex of this.collectVertices(refs)) {
      box.expandByPoint(this.positionOf(vertex));
    }
    for (const entityRef of refs) {
      if (entityRef.kind === 'instance') {
        const instance = this.instances.get(entityRef.id);
        if (instance) {
          instance.definition.entities.bounds(box, instance.matrix.clone());
        }
      }
    }
    return box;
  }

  stats() {
    let faces = this.faces.size,
      edges = this.edges.size;
    for (const instance of this.instances.values()) {
      if (isProcedureInput(instance)) {
        continue;
      }
      const childStats = instance.definition.entities.stats();
      faces += childStats.faces;
      edges += childStats.edges;
    }
    return { faces, edges };
  }
}

export interface DefinitionRegistry {
  cloneDefinition(definition: Definition): Definition;
}
