import * as THREE from 'three';
import type { Definition, Entities } from '../../core/model';
import { AXIS_VECTORS, toVec, type Pt } from '../points';
import { GroupHandle } from '../handles';
import { ScriptBase } from './scriptBase';

/**
 * Groups and components: build into a new definition – and clear the model.
 */
export class ScriptGroups extends ScriptBase {
  /** Create a group; geometry created inside `fn` goes into the group. */
  group(name: string, build: (s3d: this) => void): GroupHandle {
    const model = this.editor.model;
    const def = model.newDefinition(name, false);
    const parent = this.ents;
    const inst = parent.addInstance(def, new THREE.Matrix4(), name);
    this.stack.push(def.entities);
    try {
      build(this);
    } finally {
      this.stack.pop();
    }
    return new GroupHandle(this, parent, inst);
  }
  /** Create a component definition (reusable); returns a function to place instances. */
  component(
    name: string,
    build: (s3d: this) => void,
  ): { def: Definition; place: (position?: Pt, rotDeg?: number, scale?: number) => GroupHandle } {
    const def = this.editor.model.newDefinition(name, true);
    this.stack.push(def.entities);
    try {
      build(this);
    } finally {
      this.stack.pop();
    }
    const place = (position?: Pt, rotDeg = 0, scale = 1) => {
      const point = toVec(position);
      const matrix = new THREE.Matrix4().compose(
        point,
        new THREE.Quaternion().setFromAxisAngle(AXIS_VECTORS.z, (rotDeg * Math.PI) / 180),
        new THREE.Vector3(scale, scale, scale),
      );
      return new GroupHandle(this, this.ents, this.ents.addInstance(def, matrix, ''));
    };
    return { def, place };
  }
  /** The groups and components already in the model, in every depth – only those of that name (theirs or their definition's) with `name`. */
  groups(name?: string): GroupHandle[] {
    const found: GroupHandle[] = [];
    const seen = new Set<Definition>();
    const walk = (entities: Entities) => {
      for (const instance of entities.instances.values()) {
        if (name === undefined || instance.name === name || instance.definition.name === name) {
          found.push(new GroupHandle(this, entities, instance));
        }
        // a component placed twice is looked into once
        if (!seen.has(instance.definition)) {
          seen.add(instance.definition);
          walk(instance.definition.entities);
        }
      }
    };
    walk(this.editor.model.root);
    return found;
  }
  // ---------------- geometry ----------------
  clear() {
    const entities = this.ents;
    for (const id of [...entities.instances.keys()]) {
      entities.instances.delete(id);
    }
    for (const id of [...entities.faces.keys()]) {
      entities.removeFace(id);
    }
    for (const editor of [...entities.edges.values()]) {
      entities.eraseEdge(editor.id, false);
    }
    entities.removeOrphanVertices();
    if (this.stack.length === 1 && !this.editor.activePath.length) {
      this.editor.model.guides = [];
      this.editor.model.dimensions = [];
      this.editor.model.labels = [];
      this.editor.model.sections = [];
      this.cleared = new Set(this.editor.model.definitions.keys());
    }
  }
  private cleared?: Set<number>;
  /**
   * at the script's end, inside its undo step: deleted groups leave the model, and the components from before a `clear`
   * that are not placed again. Not at once – the script may still copy what it has a handle of
   */
  tidy() {
    this.editor.model.purge(true, this.cleared);
  }
}
