// Importing a DXF drawing: its lines as edges in a new group at the origin, each layer a tag – one undo step. Closed
// flat outlines become faces (ready to push/pull), as when drawing them. Each block becomes a component, placed where the
// drawing inserts it – change one door and every door changes.
import * as THREE from 'three';
import type { Editor } from '../../../engine/editor';
import type { Definition, Entities } from '../../../core/model';
import { t } from '../../../i18n';
import { parseDxf, planeAxes, type DxfBlock, type DxfInsert, type Point3 } from './dxfParse';

/** above this many segments edges are not joined into faces – finding faces among that many takes long */
const FACE_LIMIT = 5000;
/** blocks inside blocks inside … – deeper than this is a loop in the file */
const MAX_NESTING = 20;

/** a colour for a new tag, from its name – the same layer gets the same colour each time */
const tagColour = (name: string) => {
  let hash = 0;
  for (const character of name) {
    hash = (hash * 31 + character.charCodeAt(0)) | 0;
  }
  return '#' + new THREE.Color().setHSL((Math.abs(hash) % 360) / 360, 0.5, 0.55).getHexString();
};

export const importDxf = async (file: File, editor: Editor) => {
  let drawing;
  try {
    drawing = parseDxf(await file.text());
  } catch {
    throw new Error(t('imports.errors.dxfUnreadable', { name: file.name }));
  }
  if (!drawing.segments.length && !drawing.inserts.length) {
    throw new Error(t('imports.errors.dxfEmpty'));
  }
  // a drawing without a unit is taken as millimetres, as most CAD drawings are
  const scale = drawing.unit ?? 0.001;
  const point = ([x, y, z]: number[]) => new THREE.Vector3(x * scale, y * scale, z * scale);
  const segmentCount = [drawing.segments, ...Object.values(drawing.blocks).map((block) => block.segments)].reduce(
    (sum, segments) => sum + segments.length,
    0,
  );
  const detectFaces = segmentCount <= FACE_LIMIT;
  const layers = new Set<string>();
  /** layer "0" is every drawing's default – no tag for it */
  const tagOf = (layer: string) => {
    if (layer === '0') {
      return undefined;
    }
    layers.add(layer);
    return layer;
  };
  const axesOf = (up: Point3 = [0, 0, 1]) => {
    const [x, y, z] = planeAxes(up).map((axis) => new THREE.Vector3(...axis));
    return [x, y, z] as const;
  };
  /** where an insert puts its block: scaled, turned about z, put into its plane and moved to its point */
  const placement = (insert: DxfInsert, base: number[]) =>
    new THREE.Matrix4().compose(
      point(insert.at).sub(point(base)),
      new THREE.Quaternion()
        .setFromRotationMatrix(new THREE.Matrix4().makeBasis(...axesOf(insert.up)))
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), (insert.rotation * Math.PI) / 180)),
      new THREE.Vector3(...insert.scale),
    );
  /** the blocks made into components, by name */
  const components = new Map<string, Definition>();
  editor.commit('imports.undo.dxf', () => {
    const model = editor.model;
    /** lines and inserts into `entities`, measured from `base` (a block's base point) */
    const fill = (entities: Entities, block: Pick<DxfBlock, 'segments' | 'inserts'>, base: number[], depth: number) => {
      for (const { start, end, layer } of block.segments) {
        const edges = entities.addLine(point(start).sub(point(base)), point(end).sub(point(base)), { detectFaces });
        const tag = tagOf(layer);
        if (tag) {
          edges.forEach((edge) => (edge.tag = tag));
        }
      }
      for (const insert of block.inserts) {
        const component = componentOf(insert.block, depth + 1);
        if (component) {
          entities.addInstance(component, placement(insert, base), component.name).tag = tagOf(insert.layer);
        }
      }
    };
    /** the block as a component, made once – null for a missing one or one nested too deep */
    const componentOf = (name: string, depth: number): Definition | null => {
      const block = drawing.blocks[name];
      if (!block || depth > MAX_NESTING) {
        return null;
      }
      let component = components.get(name);
      if (!component) {
        // the block's own name, as the drawing calls it – numbered only when the model has one of that name
        const taken = [...model.definitions.values()].some((definition) => definition.name === name);
        component = model.newDefinition(taken ? model.uniqueDefName(name) : name, true);
        components.set(name, component);
        fill(component.entities, block, block.base, depth);
      }
      return component;
    };
    const name = model.uniqueDefName(file.name.replace(/\.[^.]+$/, '') || 'DXF'); // i18n-ignore – fallback name
    const definition = model.newDefinition(name, false);
    fill(definition.entities, drawing, [0, 0, 0], 0);
    for (const layer of layers) {
      if (!model.tags.some((tag) => tag.name === layer)) {
        model.tags.push({ name: layer, visible: true, color: tagColour(layer) });
      }
    }
    const instance = editor.entities.addInstance(definition, new THREE.Matrix4(), name);
    editor.select([{ kind: 'instance', id: instance.id }]);
  });
  editor.zoomExtents();
  const skipped = Object.entries(drawing.skipped).map(([type, count]) => `${count} × ${type}`);
  editor.toast(
    t('imports.dxfDone', { name: file.name, count: segmentCount, layers: layers.size }) +
      (components.size ? ` ${t('imports.dxfBlocks', { count: components.size })}` : '') +
      (drawing.unit ? '' : ` ${t('imports.dxfNoUnit')}`) +
      (skipped.length ? ` ${t('imports.errors.skipped', { list: skipped.slice(0, 4).join(', ') })}` : ''),
  );
};
