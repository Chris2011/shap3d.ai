import * as THREE from 'three';
import { copyInstanceDetails, isProcedureInput, paintFace, type Entities, type EntityRef, type Instance } from '../core/model';
import {
  createEdgeProcedure,
  createShellProcedure,
  createSolidProcedure,
  createSourcesProcedure,
  rebuildProcedure,
  type ProcedureSolidOp,
} from '../core/procedures';
import { edgeSpecOf, type EdgeTreatment } from '../core/roundEdges';
import { openFaceSpecOf } from '../core/shellProcedure';
import { createSketchProcedure } from '../core/sketchProcedure';
import {
  arcCentresOf,
  isArc,
  sketchAgain,
  tangentConstraint,
  withConstraint,
  withLength,
  withoutConstraint,
  type Point2,
  type Sketch,
  type SketchConstraint,
} from '../core/sketch';
import { mirrorPlaneAt, type MirrorAxis } from '../core/mirrorProcedure';
import type { PatternParams } from '../core/patternProcedure';
import { isSolid } from '../core/solids';
import { DEFAULT_HOLE, holeSpec, type HoleSpec } from '../core/holes';
import { addHoles } from '../engine/commands/holes';
import { checkEntities, checkWalls } from '../engine/commands/printCheck';
import { printable } from '../core/printCheck';
import { VARIABLE_PATTERN } from '../core/variables';
import { expressionKey } from '../core/variableProcedures';
import { t } from '../i18n';
import { toVec, axis, type Pt } from './points';
import type { ScriptBase } from './scriptApi/scriptBase';

/** Handle to a face created by a script. */
export class FaceHandle {
  constructor(
    private api: ScriptBase,
    public ents: Entities,
    public id: number,
  ) {}
  get exists() {
    return this.ents.faces.has(this.id);
  }
  get area() {
    const face = this.ents.faces.get(this.id);
    return face ? this.ents.faceArea(face) : 0;
  }
  get normal() {
    const face = this.ents.faces.get(this.id);
    return face ? this.ents.faceNormal(face).toArray() : [0, 0, 0];
  }
  /** Push/Pull along the face normal. Returns the new top face. */
  pushpull(distance: number | string): FaceHandle | null {
    const dist = this.api.length(distance);
    const face = this.ents.faces.get(this.id);
    if (!face) {
      throw new Error(t('script.errors.faceGone'));
    }
    // positive values always extrude "up/out" for faces lying on the ground (normal pointing down)
    const normal = this.ents.faceNormal(face);
    const sign = normal.z < -0.999 ? -1 : 1;
    const top = this.ents.pushPull(this.id, sign * dist);
    return top != null ? new FaceHandle(this.api, this.ents, top) : null;
  }
  /** Extrude by `d` towards a direction ('x' | 'y' | 'z' | '-x' ... or a vector), regardless of face orientation. */
  extrude(distance: number | string, dir: string | Pt = 'z'): FaceHandle | null {
    const face = this.ents.faces.get(this.id);
    if (!face) {
      throw new Error(t('script.errors.faceGone'));
    }
    let want: THREE.Vector3;
    if (typeof dir === 'string') {
      const neg = dir.startsWith('-');
      want = axis(dir.replace('-', ''));
      if (neg) {
        want.negate();
      }
    } else {
      want = toVec(dir);
    }
    const sign = this.ents.faceNormal(face).dot(want) >= 0 ? 1 : -1;
    const top = this.ents.pushPull(this.id, sign * this.api.length(distance));
    return top != null ? new FaceHandle(this.api, this.ents, top) : null;
  }
  material(name: string) {
    const face = this.ents.faces.get(this.id);
    if (face) {
      paintFace(face, this.api.ensureMaterial(name));
    }
    return this;
  }
  backMaterial(name: string) {
    const face = this.ents.faces.get(this.id);
    if (face) {
      face.backMaterial = this.api.ensureMaterial(name);
    }
    return this;
  }
  reverse() {
    const face = this.ents.faces.get(this.id);
    if (face) {
      this.ents.reverseFace(face);
    }
    return this;
  }
  offset(distance: number | string) {
    const face = this.ents.faces.get(this.id);
    if (!face) {
      return this;
    }
    this.api.offsetFace(this.ents, this.id, this.api.length(distance));
    return this;
  }
  /**
   * The face (standing alone, not one of a body) as a dimensioned sketch in its place – its lengths and conditions to
   * change (SketchHandle), pulled up by `height`. Returns the sketch.
   */
  dimension(opts: { height?: number | string } = {}): SketchHandle {
    const model = this.api.editor.model;
    const made = createSketchProcedure(model, this.ents, this.id, model.uniqueDefName(t('names.sketch')));
    if (typeof made === 'string') {
      throw new Error(t(made));
    }
    const sketch = new SketchHandle(this.api, this.ents, made);
    return opts.height === undefined ? sketch : sketch.height(opts.height);
  }
  followMe(path: Pt[], closed = false) {
    this.ents.followMe(
      this.id,
      path.map((point) => toVec(point)),
      closed,
    );
    return this;
  }
  ref(): EntityRef {
    return { kind: 'face', id: this.id };
  }
}

/** a hole's sizes in a script (lengths as numbers in metres or texts with a unit) */
export interface HoleSizes {
  diameter?: number | string;
  depth?: number | string | null | 'through';
  countersink?: number | string;
  counterbore?: [number | string, number | string];
  thread?: string;
}

/** Handle to a group/component instance. */
export class GroupHandle {
  constructor(
    protected api: ScriptBase,
    public parent: Entities,
    public inst: Instance,
  ) {}
  get name() {
    return this.inst.name || this.inst.definition.name;
  }
  get entities() {
    return this.inst.definition.entities;
  }
  move(vector: Pt) {
    const delta = toVec(vector);
    this.inst.matrix.premultiply(new THREE.Matrix4().makeTranslation(delta.x, delta.y, delta.z));
    return this;
  }
  moveTo(point: Pt) {
    const target = toVec(point);
    const elements = this.inst.matrix.elements;
    elements[12] = target.x;
    elements[13] = target.y;
    elements[14] = target.z;
    return this;
  }
  rotate(deg: number, axisSpec: string | Pt = 'z', center?: Pt) {
    const pivot = center ? toVec(center) : new THREE.Vector3().setFromMatrixPosition(this.inst.matrix);
    const matrix = new THREE.Matrix4()
      .makeTranslation(pivot.x, pivot.y, pivot.z)
      .multiply(new THREE.Matrix4().makeRotationAxis(axis(axisSpec), (deg * Math.PI) / 180))
      .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    this.inst.matrix.premultiply(matrix);
    return this;
  }
  scale(factor: number | Pt, center?: Pt) {
    const scaleVec = typeof factor === 'number' ? new THREE.Vector3(factor, factor, factor) : toVec(factor);
    const pivot = center ? toVec(center) : new THREE.Vector3().setFromMatrixPosition(this.inst.matrix);
    const matrix = new THREE.Matrix4()
      .makeTranslation(pivot.x, pivot.y, pivot.z)
      .multiply(new THREE.Matrix4().makeScale(scaleVec.x, scaleVec.y, scaleVec.z))
      .multiply(new THREE.Matrix4().makeTranslation(-pivot.x, -pivot.y, -pivot.z));
    this.inst.matrix.premultiply(matrix);
    return this;
  }
  material(name: string) {
    this.inst.material = this.api.ensureMaterial(name);
    return this;
  }
  tag(name: string) {
    this.inst.tag = this.api.ensureTag(name);
    return this;
  }
  hide() {
    this.inst.hidden = true;
    return this;
  }
  /** its attributes (from a file's node, or set in Entity Info) as a plain object */
  attributes(): Record<string, string> {
    return { ...this.inst.definition.attributes };
  }
  /** one attribute: read it, or set it (null or '' removes it) – returns the value, or the group when set */
  attribute(key: string, value?: string | number | boolean | null) {
    if (value === undefined) {
      return this.inst.definition.attributes?.[key];
    }
    const attributes = { ...this.inst.definition.attributes };
    if (value === null || value === '') {
      delete attributes[key];
    } else {
      attributes[key] = String(value);
    }
    this.inst.definition.attributes = Object.keys(attributes).length ? attributes : undefined;
    return this;
  }
  copy(offset?: Pt): GroupHandle {
    const def = this.inst.definition.isComponent ? this.inst.definition : this.api.editor.model.cloneDefinition(this.inst.definition);
    const instance = copyInstanceDetails(this.inst, this.parent.addInstance(def, this.inst.matrix.clone(), this.inst.name));
    const handle = new GroupHandle(this.api, this.parent, instance);
    if (offset) {
      handle.move(offset);
    }
    return handle;
  }
  explode() {
    const refs = this.parent.merge(this.inst.definition.entities, this.inst.matrix, this.api.editor.model, this.inst.material);
    this.parent.instances.delete(this.inst.id);
    return refs.length;
  }
  ref(): EntityRef {
    return { kind: 'instance', id: this.inst.id };
  }
  /** this body with the others cut out of it – kept as a procedure (Entity Info changes it), the others go inside */
  subtract(...others: GroupHandle[]) {
    return this.solid('subtract', others);
  }
  /** this body and the others as one */
  union(...others: GroupHandle[]) {
    return this.solid('union', others);
  }
  /** what this body and the others have in common */
  intersect(...others: GroupHandle[]) {
    return this.solid('intersect', others);
  }
  /** the outside of this body and the others together – what lies inside goes */
  outerShell(...others: GroupHandle[]) {
    return this.solid('outershell', others);
  }
  /**
   * A hole drilled at `at` (a point on one of the group's faces) – as the hole tool does: typed like there ('8 20',
   * 'M6 through', '8 t s12', '5 30 b10x6') or as sizes ({ diameter, depth: number | 'through', countersink, counterbore:
   * [diameter, depth], thread: 'M6' }). Straight into the face unless `axis` (out of the body) says otherwise. The group
   * becomes a subtract procedure (its holes changeable in Entity Info); returns it.
   */
  hole(at: Pt, sizes: string | HoleSizes = '8 20', opts: { axis?: string | Pt } = {}): GroupHandle {
    const procedure = this.inst.definition.procedure;
    if (procedure && !(procedure.kind === 'solid' && procedure.params.operation === 'subtract')) {
      throw new Error(t('holes.errors.noBody'));
    }
    if (!procedure && !isSolid(this.inst.definition.entities)) {
      throw new Error(t('toast.notASolid', { name: this.name }));
    }
    const spec = typeof sizes === 'string' ? holeSpec(sizes, DEFAULT_HOLE, (text) => this.lengthOrNull(text)) : this.holeSizes(sizes);
    if (!spec) {
      throw new Error(t('script.errors.holeSizes', { sizes: String(sizes) }));
    }
    const toLocal = this.inst.matrix.clone().invert();
    const origin = toVec(at).applyMatrix4(toLocal);
    const entities = this.inst.definition.entities;
    const face = [...entities.faces.values()].find((candidate) => entities.pointInFace(candidate, origin, false));
    if (!opts.axis && !face) {
      throw new Error(t('script.errors.holeNoFace'));
    }
    const direction = opts.axis ? axis(opts.axis).transformDirection(toLocal) : entities.faceNormal(face!);
    return new GroupHandle(this.api, this.parent, addHoles(this.api.editor, this.parent, this.inst, [{ origin, axis: direction, spec }]));
  }
  private lengthOrNull(text: string) {
    try {
      return this.api.length(text);
    } catch {
      return null;
    }
  }
  private holeSizes(sizes: HoleSizes): HoleSpec {
    const [boreDiameter, boreDepth] = sizes.counterbore ?? [0, 0];
    const head = sizes.countersink ? 'countersink' : sizes.counterbore ? 'counterbore' : 'none';
    const spec: HoleSpec = {
      ...DEFAULT_HOLE,
      ...(sizes.diameter !== undefined ? { diameter: this.api.length(sizes.diameter) } : {}),
      depth: sizes.depth === 'through' || sizes.depth === null ? null : this.api.length(sizes.depth ?? DEFAULT_HOLE.depth!),
      head,
      headDiameter:
        head === 'countersink' ? this.api.length(sizes.countersink!) : head === 'counterbore' ? this.api.length(boreDiameter) : 0,
      headDepth: head === 'counterbore' ? this.api.length(boreDepth) : 0,
    };
    if (!sizes.thread) {
      return spec;
    }
    // a thread sets its tap drill as the diameter
    const threaded = holeSpec(sizes.thread, spec, () => null);
    if (!threaded) {
      throw new Error(t('script.errors.holeSizes', { sizes: sizes.thread }));
    }
    return { ...threaded, head: spec.head, headDiameter: spec.headDiameter, headDepth: spec.headDepth };
  }
  /**
   * This group and its mirror image as one procedure (it follows when the group changes): across `axis` (x/y/z or
   * red/green/blue), the plane at `at` along it – by default touching the group's far side. Returns the procedure.
   */
  mirror(opts: { axis?: string; at?: number | string } = {}): GroupHandle {
    const mirrorAxis = this.axisName(opts.axis);
    return this.sourcesProcedure('mirror', {
      axis: mirrorAxis,
      ...(opts.at === undefined ? { at: mirrorPlaneAt([this.inst], mirrorAxis) } : this.typed('at', opts.at)),
    });
  }
  /**
   * Copies of this group as one procedure: `count` in a row along `axis`, `spacing` apart (by default just touching) –
   * or, with `angle` or `center`, round the axis through `center`, spread over `angle` degrees (360: all round).
   * Returns the procedure; count, spacing and angle stay changeable in Entity Info.
   */
  pattern(opts: { count?: number; axis?: string; spacing?: number | string; angle?: number; center?: Pt } = {}): GroupHandle {
    const circular = opts.angle !== undefined || opts.center !== undefined;
    const centre = toVec(opts.center);
    return this.sourcesProcedure('pattern', {
      mode: circular ? 'circular' : 'linear',
      axis: this.axisName(opts.axis ?? (circular ? 'z' : 'x')),
      ...(opts.count !== undefined ? { count: Math.max(1, Math.round(opts.count)) } : {}),
      ...(opts.spacing !== undefined ? this.typed('spacing', opts.spacing) : {}),
      ...(circular ? { angle: opts.angle ?? 360, center: `${centre.x};${centre.y};${centre.z}` } : {}),
    } satisfies Partial<PatternParams>);
  }
  /**
   * This body checked for 3D printing, as in Entity Info: `overhang` in degrees from the vertical, `wall` the thinnest
   * wall allowed. Returns how many edges and faces are wrong, and the `thinnest` wall (null: none found).
   */
  printCheck(opts: { overhang?: number; wall?: number | string } = {}) {
    const check = checkEntities(this.inst.definition.entities, this.inst.matrix, opts.overhang);
    if (!check) {
      throw new Error(t('printCheck.noFaces'));
    }
    const walls = checkWalls(this.inst.definition.entities, this.inst.matrix, check.flippedFaces, this.api.length(opts.wall ?? 0.0008));
    return {
      printable: printable(check) && !walls.thinFaces.length,
      openEdges: check.openEdges.length,
      crowdedEdges: check.crowdedEdges.length,
      flippedFaces: check.flippedFaces.length,
      overhangFaces: check.overhangFaces.length,
      thinFaces: walls.thinFaces.length,
      thinnest: walls.thinnest,
    };
  }
  /**
   * This body made hollow, its walls `thickness` thick – the faces facing `open` ('z' up, '-x' …, or a vector) left
   * open. Kept as a procedure (thickness changeable in Entity Info); returns it.
   */
  shell(thickness: number | string, opts: { open?: string | Pt | (string | Pt)[] } = {}): GroupHandle {
    const entities = this.plainBody();
    // one direction ('z', [0, 0, 1]) or a list of them
    const list =
      Array.isArray(opts.open) && typeof opts.open[0] !== 'number'
        ? (opts.open as (string | Pt)[])
        : opts.open
          ? [opts.open as string | Pt]
          : [];
    const facing = list.map((direction) => this.localDirection(direction));
    const open = [...entities.faces.values()]
      .filter((face) => facing.some((direction) => entities.faceNormal(face).dot(direction) > 0.999))
      .map((face) => openFaceSpecOf(entities, face.id)!);
    const typed = this.typed('thickness', thickness);
    return this.procedure(() => {
      const made = createShellProcedure(this.api.editor.model, this.parent, this.inst, Number(typed.thickness), open);
      Object.assign(made.definition.procedure!.params, typed);
      return made;
    });
  }
  /**
   * The body's outer edges rounded by `radius` – all of them, or those running `along` an axis and/or bordering the
   * face facing `on` ('z' up, '-x' …). Kept as a procedure (radius changeable in Entity Info); returns it.
   */
  roundEdges(radius: number | string, opts: { along?: string | Pt; on?: string | Pt } = {}): GroupHandle {
    return this.treatEdges('round', radius, opts);
  }
  /** as roundEdges, the edges chamfered `size` wide */
  chamferEdges(size: number | string, opts: { along?: string | Pt; on?: string | Pt } = {}): GroupHandle {
    return this.treatEdges('chamfer', size, opts);
  }
  private treatEdges(treatment: EdgeTreatment, size: number | string, opts: { along?: string | Pt; on?: string | Pt }) {
    const entities = this.plainBody();
    const along = opts.along === undefined ? null : this.localDirection(opts.along);
    const on = opts.on === undefined ? null : this.localDirection(opts.on);
    const specs = [...entities.edges.values()]
      .filter((edge) => {
        const start = entities.positionOf(edge.start),
          end = entities.positionOf(edge.end);
        return (
          (!along || Math.abs(end.clone().sub(start).normalize().dot(along)) > 0.999) &&
          (!on || entities.facesOfEdge(edge.id).some((face) => entities.faceNormal(face).dot(on) > 0.999))
        );
      })
      .map((edge) => edgeSpecOf(entities, edge.id))
      .filter((spec) => spec !== null);
    if (!specs.length) {
      throw new Error(t('toast.noOuterEdges'));
    }
    const typed = this.typed('size', size);
    return this.procedure(() => {
      const made = createEdgeProcedure(this.api.editor.model, this.parent, this.inst, treatment, Number(typed.size), specs);
      Object.assign(made.definition.procedure!.params, typed);
      return made;
    });
  }
  /** the group's entities when it is a closed body and no procedure or part of one – as the menu asks */
  private plainBody() {
    if (this.inst.definition.procedure || isProcedureInput(this.inst)) {
      throw new Error(t('toast.edgesNotInProcedure'));
    }
    const entities = this.inst.definition.entities;
    if (!entities.faces.size || !isSolid(entities)) {
      throw new Error(t('toast.notASolid', { name: this.name }));
    }
    return entities;
  }
  /** a direction ('z', '-x', 'red' or a vector) in the group's coordinates */
  private localDirection(spec: string | Pt) {
    const negative = typeof spec === 'string' && spec.startsWith('-');
    const direction = axis(typeof spec === 'string' ? spec.replace('-', '') : spec);
    return (negative ? direction.negate() : direction).transformDirection(this.inst.matrix.clone().invert());
  }
  /** a length for a procedure's parameter – typed with variables ('#wand / 2'), its text is kept too, so it follows them */
  protected typed(key: string, value: number | string): Record<string, string | number> {
    const length = this.api.length(value);
    return typeof value === 'string' && VARIABLE_PATTERN.test(value) ? { [key]: length, [expressionKey(key)]: value } : { [key]: length };
  }
  private procedure(make: () => Instance): GroupHandle {
    try {
      return new GroupHandle(this.api, this.parent, make());
    } catch (error) {
      // the procedure says why with a message key
      throw new Error(t((error as Error).message));
    }
  }
  private axisName(name = 'x'): MirrorAxis {
    const found = ({ x: 'x', y: 'y', z: 'z', red: 'x', green: 'y', blue: 'z' } as const)[name.toLowerCase() as 'x'];
    if (!found) {
      throw new Error(t('script.errors.axisName', { axis: name }));
    }
    return found;
  }
  private sourcesProcedure(kind: 'mirror' | 'pattern', params: Record<string, string | number>): GroupHandle {
    const model = this.api.editor.model;
    try {
      const made = createSourcesProcedure(model, this.parent, [this.inst], model.uniqueDefName(t(`procedures.names.${kind}`)), kind);
      Object.assign(made.definition.procedure!.params, params);
      const error = rebuildProcedure(made.definition, model);
      if (error) {
        throw new Error(error);
      }
      return new GroupHandle(this.api, this.parent, made);
    } catch (error) {
      // the procedure says why with a message key
      throw new Error(t((error as Error).message));
    }
  }
  private solid(operation: ProcedureSolidOp, others: GroupHandle[]): GroupHandle {
    if (!others.length || others.some((other) => !(other instanceof GroupHandle) || other.parent !== this.parent)) {
      throw new Error(t('script.errors.solidInputs'));
    }
    const bad = [this, ...others].find((handle) => !isSolid(handle.inst.definition.entities));
    if (bad) {
      throw new Error(t('toast.notASolid', { name: bad.name }));
    }
    try {
      const made = createSolidProcedure(
        this.api.editor.model,
        this.parent,
        operation,
        this.inst,
        others.map((other) => other.inst),
      );
      return new GroupHandle(this.api, this.parent, made);
    } catch (error) {
      // the procedure says why with a message key
      throw new Error(t((error as Error).message));
    }
  }
}

/**
 * A dimensioned sketch made by a script (face.dimension()): its sides numbered from 1 as in the view, its conditions
 * as Entity Info lists them (their index for set and remove). Each change solves the sketch again; returns the sketch.
 */
export class SketchHandle extends GroupHandle {
  private get sketch() {
    return JSON.parse(String(this.inst.definition.procedure!.params.sketch)) as Sketch;
  }
  /** each side's length, side 1 first */
  get sides() {
    const { points, lines } = this.sketch;
    return lines.map(([a, b]) => Math.hypot(points[b][0] - points[a][0], points[b][1] - points[a][1]));
  }
  get constraints(): SketchConstraint[] {
    return this.sketch.constraints;
  }
  /** side `side` `value` long – its length kept from now on */
  length(side: number, value: number | string) {
    const sketch = this.sketch;
    const line = this.line(sketch, side);
    const index = sketch.constraints.findIndex((constraint) => constraint.kind === 'length' && constraint.line === line);
    if (index >= 0) {
      return this.set(index, value);
    }
    const added = this.checked(withConstraint(sketch, { kind: 'length', line, value: this.sides[line] }));
    return this.solved(withLength(added, added.constraints.length - 1, this.api.length(value)));
  }
  /**
   * A condition's value changed: a length, a hole's distance, a circle's diameter or an arc's radius (index from
   * `constraints`).
   */
  set(index: number, value: number | string) {
    const sketch = this.sketch;
    const constraint = sketch.constraints[index];
    if (!constraint || !('value' in constraint)) {
      throw new Error(t('script.errors.sketchValue', { index }));
    }
    const length = this.api.length(value);
    // a distance keeps its direction; a circle is held by its radius
    const signed = constraint.kind === 'circle' && !isArc(sketch, constraint) ? length / 2 : constraint.value < 0 ? -length : length;
    return this.solved(withLength(sketch, index, signed));
  }
  /**
   * A condition on sides: 'horizontal' or 'vertical' (one side), 'parallel', 'perpendicular' or 'equal' (two),
   * 'tangent' (a side and the arc's number, from 1).
   */
  constrain(kind: 'horizontal' | 'vertical' | 'parallel' | 'perpendicular' | 'equal' | 'tangent', first: number, second?: number) {
    const sketch = this.sketch;
    const line = this.line(sketch, first);
    let constraint: SketchConstraint | null;
    if (kind === 'horizontal' || kind === 'vertical') {
      constraint = { kind, line };
    } else if (kind === 'tangent') {
      const centre = arcCentresOf(sketch)[(second ?? 1) - 1];
      constraint = centre === undefined ? null : tangentConstraint(sketch, line, centre);
    } else if (kind === 'parallel' || kind === 'perpendicular' || kind === 'equal') {
      constraint = { kind, lines: [line, this.line(sketch, second ?? NaN)] };
    } else {
      throw new Error(t('script.errors.sketchKind', { kind }));
    }
    if (!constraint) {
      throw new Error(t('procedures.errors.sketchConflict'));
    }
    return this.save(this.checked(withConstraint(sketch, constraint)));
  }
  /** a condition taken away (index from `constraints`) – nothing moves, the sketch is only freer */
  remove(index: number) {
    return this.save(withoutConstraint(this.sketch, index));
  }
  /** pulled up `value` along the sketch's z (0: flat) */
  height(value: number | string) {
    const params = this.inst.definition.procedure!.params;
    delete params[expressionKey('height')];
    Object.assign(params, this.typed('height', value));
    return this.rebuilt();
  }
  /** drawn anew: a new outline (and holes) in the sketch's own x/y – the conditions that still fit stay */
  reshape(outline: Point2[], holes: Point2[][] = []) {
    return this.save(sketchAgain(this.sketch, outline, holes));
  }
  private line(sketch: Sketch, side: number) {
    if (!Number.isInteger(side) || side < 1 || side > sketch.lines.length) {
      throw new Error(t('script.errors.sketchSide', { side, count: sketch.lines.length }));
    }
    return side - 1;
  }
  private checked(result: Sketch | 'redundant' | 'conflict') {
    if (typeof result === 'string') {
      throw new Error(t(result === 'redundant' ? 'procedures.errors.sketchRedundant' : 'procedures.errors.sketchConflict'));
    }
    return result;
  }
  private solved(sketch: Sketch | null) {
    if (!sketch) {
      throw new Error(t('procedures.errors.sketchImpossible'));
    }
    return this.save(sketch);
  }
  private save(sketch: Sketch) {
    this.inst.definition.procedure!.params.sketch = JSON.stringify(sketch);
    return this.rebuilt();
  }
  private rebuilt() {
    const error = rebuildProcedure(this.inst.definition, this.api.editor.model);
    if (error) {
      throw new Error(t(error));
    }
    return this;
  }
}
